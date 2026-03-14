# GitHub Copilot Group Bot

A Telegram bot powered by **GitHub Copilot** (via the OpenAI-compatible API). Add it to a whitelisted Telegram group and users can ask it questions — it will reply using the GitHub Copilot AI model.

---

## Features

- Powered by **GitHub Copilot** (`gpt-4o` by default, configurable)
- Works in **Telegram groups** — responds when @mentioned or replied to
- **Group whitelist** — only operates in groups listed in `.env`
- **User whitelist** — only responds to direct messages from allowed users
- Shows a **typing...** indicator while generating a response
- Replies with **Markdown** formatting for code snippets

---

## Requirements

- [Node.js](https://nodejs.org/) v18+
- A **Telegram Bot Token** — create a bot via [@BotFather](https://t.me/BotFather)
- A **GitHub Personal Access Token** with GitHub Copilot access

---

## Setup

### 1. Clone the repository

```bash
git clone https://github.com/your-username/github-copilot-group-bot.git
cd github-copilot-group-bot
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in your values:

```dotenv
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
GITHUB_TOKEN=your-github-personal-access-token
ALLOWED_GROUP_IDS=-1001234567890,-1009876543210
ALLOWED_USER_IDS=123456789,987654321

# Optional — override the default Copilot model
# COPILOT_MODEL=gpt-4o
```

### 4. Configure the Telegram bot for group access

In [@BotFather](https://t.me/BotFather):
1. Send `/setprivacy` → select your bot → choose **Disable**  
   _(This allows the bot to read group messages)_
2. Optionally send `/setjoingroups` → **Enable** to allow adding to groups

### 5. Run the bot

**Development** (runs directly with `tsx`, no build step):
```bash
npm run dev
```

**Production** (compile then run):
```bash
npm run build
npm start
```

**Docker:**

Build the image:
```bash
docker build -t github-copilot-group-bot .
```

Run the container, passing your `.env` file at runtime (secrets are never baked into the image):
```bash
docker run --env-file .env github-copilot-group-bot
```

Or pass variables individually:
```bash
docker run \
  -e TELEGRAM_BOT_TOKEN=your-token \
  -e GITHUB_TOKEN=your-github-token \
  -e ALLOWED_GROUP_IDS=-1001234567890 \
  -e ALLOWED_USER_IDS=123456789 \
  github-copilot-group-bot
```

Or use **Docker Compose** — create a `docker-compose.yml`:
```yaml
services:
  bot:
    build: .
    restart: unless-stopped
    env_file:
      - .env
```

Then run:
```bash
docker compose up -d
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | ✅ | Telegram bot token from @BotFather |
| `GITHUB_TOKEN` | ✅ | GitHub Personal Access Token with Copilot scope |
| `ALLOWED_GROUP_IDS` | ✅ | Comma-separated list of whitelisted Telegram group chat IDs |
| `ALLOWED_USER_IDS` | ✅ | Comma-separated list of whitelisted Telegram user IDs (for direct messages) |
| `COPILOT_MODEL` | ❌ | AI model to use (default: `gpt-4o`) |

---

## How to Find IDs

### Group chat ID
Add [@userinfobot](https://t.me/userinfobot) to your group — it will print the group's chat ID.  
Group IDs are **negative numbers**, e.g. `-1001234567890`.

### User ID
Message [@userinfobot](https://t.me/userinfobot) directly — it will reply with your numeric user ID.

---

## Usage

### In a group
- **Mention the bot:** `@YourBotName what is a binary search tree?`
- **Reply to the bot's message:** just reply to any of its messages

### In a private chat
Message the bot directly — it will only respond if your user ID is in `ALLOWED_USER_IDS`.

---

## CI/CD

Every push to `master` triggers a GitHub Actions workflow that:
1. Builds the Docker image using the multi-stage `Dockerfile`
2. Pushes it to **GitHub Container Registry (GHCR)** with two tags:
   - `latest` — always points to the most recent build
   - `sha-<commit>` — immutable tag for the exact commit

The image is available at:
```
ghcr.io/baskakov/github-copilot-group-bot:latest
```

Pull and run directly from GHCR:
```bash
docker pull ghcr.io/baskakov/github-copilot-group-bot:latest
docker run --env-file .env ghcr.io/baskakov/github-copilot-group-bot:latest
```

No extra secrets need to be configured — the workflow uses the built-in `GITHUB_TOKEN`.

---

## Project Structure

```
github-copilot-group-bot/
├── src/
│   └── index.ts        # Bot entry point
├── .dockerignore
├── .env                # Your local secrets (gitignored)
├── .env.example        # Config template
├── .gitignore
├── Dockerfile
├── package.json
├── tsconfig.json
└── README.md
```

---

## Security

- `.env` is **gitignored** — never commit it
- When added to a non-whitelisted group, the bot **sends the group ID** to the chat (so you can easily copy it into `ALLOWED_GROUP_IDS`) and then **leaves automatically**
- Direct messages from non-whitelisted users are **silently ignored**


