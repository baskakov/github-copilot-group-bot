import 'dotenv/config';
import { Telegraf, Context } from 'telegraf';
import { message } from 'telegraf/filters';
import OpenAI from 'openai';
import { delay, repeat } from 'bask-promise';

// ── Environment ────────────────────────────────────────────────────────────────

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

// GitHub Copilot model — defaults to gpt-4o (the default Copilot model)
const COPILOT_MODEL = process.env.COPILOT_MODEL ?? 'gpt-4o';

// Whitelisted group chat IDs — comma-separated list of numeric Telegram chat IDs
// e.g. ALLOWED_GROUP_IDS=-1001234567890,-1009876543210
const ALLOWED_GROUP_IDS: Set<number> = new Set(
  (process.env.ALLOWED_GROUP_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => {
      const parsed = Number(id);
      if (isNaN(parsed)) throw new Error(`Invalid group ID in ALLOWED_GROUP_IDS: "${id}"`);
      return parsed;
    })
);

// Whitelisted user IDs for private/direct messages — comma-separated numeric Telegram user IDs
// e.g. ALLOWED_USER_IDS=123456789,987654321
const ALLOWED_USER_IDS: Set<number> = new Set(
  (process.env.ALLOWED_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => {
      const parsed = Number(id);
      if (isNaN(parsed)) throw new Error(`Invalid user ID in ALLOWED_USER_IDS: "${id}"`);
      return parsed;
    })
);

if (!TELEGRAM_BOT_TOKEN) {
  throw new Error('Missing TELEGRAM_BOT_TOKEN in .env');
}
if (!GITHUB_TOKEN) {
  throw new Error('Missing GITHUB_TOKEN in .env');
}
if (ALLOWED_GROUP_IDS.size === 0) {
  throw new Error('Missing ALLOWED_GROUP_IDS in .env — add at least one whitelisted group chat ID.');
}
if (ALLOWED_USER_IDS.size === 0) {
  throw new Error('Missing ALLOWED_USER_IDS in .env — add at least one whitelisted user ID.');
}

// ── GitHub Copilot client (OpenAI-compatible API) ──────────────────────────────
//
// GitHub Copilot exposes an OpenAI-compatible endpoint at:
//   https://api.githubcopilot.com
// Authentication is done via a GitHub personal access token as the Bearer token.

const copilot = new OpenAI({
  baseURL: 'https://api.githubcopilot.com',
  apiKey: GITHUB_TOKEN,
});

// ── Telegram bot ───────────────────────────────────────────────────────────────

const bot = new Telegraf(TELEGRAM_BOT_TOKEN);

/**
 * Returns true if the error is a 403 Forbidden from the GitHub Copilot API.
 */
function is403(err: unknown): boolean {
  return err instanceof OpenAI.APIError && err.status === 403;
}

/**
 * Ask GitHub Copilot a question and return its answer.
 * On a 403 response, waits 3 seconds and retries once using bask-promise.
 */
async function askCopilot(userMessage: string): Promise<string> {
  const request = () =>
    copilot.chat.completions.create({
      model: COPILOT_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are GitHub Copilot, a helpful AI assistant. ' +
            'Answer questions clearly and concisely. ' +
            'For code questions, include code examples with proper formatting.',
        },
        {
          role: 'user',
          content: userMessage,
        },
      ],
    });

  // Retry once on 403 — wait 3 seconds before the retry using bask-promise
  const response = await repeat(
    request,
    2,
    (err) => {
      if (is403(err)) {
        console.warn('GitHub Copilot API returned 403 — retrying in 3 seconds...');
        return delay(3000);
      }
      // Non-403 errors are not retried — re-throw immediately
      throw err;
    }
  );

  return (
    response.choices[0]?.message?.content?.trim() ??
    'Sorry, I could not generate a response.'
  );
}

/**
 * Send a "typing…" action and then reply with the Copilot answer.
 */
async function handleMessage(ctx: Context, text: string): Promise<void> {
  await ctx.sendChatAction('typing');

  try {
    const answer = await askCopilot(text);
    await ctx.reply(answer, {
      reply_parameters: { message_id: (ctx.message as { message_id: number }).message_id },
      parse_mode: 'Markdown',
    });
  } catch (err) {
    if (is403(err)) {
      console.error('GitHub Copilot API returned 403 after retry:', err);
      await ctx.reply('Access to GitHub Copilot was denied (403). Please check that your GitHub token has the Copilot scope and try again later.');
    } else {
      console.error('Copilot API error:', err);
      await ctx.reply('An error occurred while contacting GitHub Copilot. Please try again.');
    }
  }
}

// ── Message handlers ───────────────────────────────────────────────────────────

// Triggered when the bot's membership status changes in a chat (e.g. added to a group)
bot.on('my_chat_member', async (ctx) => {
  const { new_chat_member, chat } = ctx.myChatMember;

  // Only react when the bot is actually added (status becomes member or administrator)
  const isAdded = new_chat_member.status === 'member' || new_chat_member.status === 'administrator';
  const isGroup = chat.type === 'group' || chat.type === 'supergroup';

  if (!isAdded || !isGroup) return;

  if (!ALLOWED_GROUP_IDS.has(chat.id)) {
    console.warn(`Unauthorized group ${chat.id} ("${(chat as { title?: string }).title ?? 'unknown'}") — leaving.`);
    await ctx.reply(`This group is not whitelisted. Group ID: \`${chat.id}\`\nAdd it to ALLOWED_GROUP_IDS in .env to allow this bot here.`);
    await ctx.leaveChat();
    return;
  }

  console.log(`Bot added to whitelisted group ${chat.id} ("${(chat as { title?: string }).title ?? 'unknown'}").`);
  await ctx.reply(
    `Hello everyone! Всем привет! I am BASK GitHub Copilot Bot.\n` +
    `Ask me anything by mentioning me or replying to my messages.\n` +
    `Также можно спрашивать на русском тоже.\n` +
    `AI model: \`${COPILOT_MODEL}\``
  );
});

// Private chat — respond to whitelisted users only
bot.on(message('text'), async (ctx) => {
  const chatType = ctx.chat.type;

  if (chatType === 'private') {
    // Only respond to whitelisted users in private/direct chats
    if (!ALLOWED_USER_IDS.has(ctx.from.id)) {
      console.warn(`Unauthorized user ${ctx.from.id} (@${ctx.from.username ?? 'unknown'}) tried to use the bot directly.`);
      return;
    }
    await handleMessage(ctx, ctx.message.text);
    return;
  }

  // Group / supergroup / channel
  if (chatType === 'group' || chatType === 'supergroup') {
    // Reject groups that are not whitelisted (safety net — primary check is in my_chat_member)
    if (!ALLOWED_GROUP_IDS.has(ctx.chat.id)) {
      console.warn(`Unauthorized group ${ctx.chat.id} ("${(ctx.chat as { title?: string }).title ?? 'unknown'}") — leaving.`);
      await ctx.reply(`This group is not whitelisted. Group ID: \`${ctx.chat.id}\`\nAdd it to ALLOWED_GROUP_IDS in .env to allow this bot here.`);
      await ctx.leaveChat();
      return;
    }

    const text = ctx.message.text;
    const botUsername = ctx.botInfo.username;

    const mentionRegex = new RegExp(`@${botUsername}`, 'i');
    const isMentioned = mentionRegex.test(text);
    const isReplyToBot =
      ctx.message.reply_to_message?.from?.username?.toLowerCase() === botUsername.toLowerCase();

    // In groups: only respond when the bot is mentioned or someone replies to it
    if (isMentioned || isReplyToBot) {
      // Strip the @mention from the message before sending to Copilot
      const cleanText = text.replace(mentionRegex, '').trim();
      await handleMessage(ctx, cleanText || text);
    }
  }
});

// ── Start ──────────────────────────────────────────────────────────────────────

bot.launch({
  allowedUpdates: ['message', 'my_chat_member'],
}).then(() => {
  console.log(`GitHub Copilot bot is running (model: ${COPILOT_MODEL})`);
  console.log('   In groups: mention the bot or reply to its messages.');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

