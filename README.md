# 🎲 ChaeBot

A Discord bot for playing RPGs with friends, featuring dice rolling and utility commands.

## ✨ Features

### 🎲 Dice Rolling
- **Roll**: Roll classic RPG dice (d4, d6, d8, d10, d12, d20, d100)
  - Modifier support: `2d6+3`, `1d20-1`
  - Multiple rolls support: `2d6+3 1d20-1`
  - Direct notation without command: `2d6+3`
- **Cheat**: Roll dice with guaranteed minimum result (75% of maximum)

### 🎮 Game Management
- **Game**: Randomly select a game from your guild's persistent list
- **Game Add**: Add games to your guild's list
- **Game Remove**: Remove games from your guild's list
- **Game List**: View all games in your guild's list

### 🛠️ Utility Commands
- **Commands**: List all available commands with usage examples
- **Lang**: Set the bot language for your server (cs/de/en/es/fr/it/nl/pl/pt/sv)
- **Rand**: Randomly select an item from a list
- **Insult**: Send a random insult to a mentioned user

### 📣 Live Announcements
- Post a message on Discord when Chaellyn or Galatea goes live on Twitch, with a link to watch and a role mention
- One common message when they are live together

### 🌍 Internationalization
- Multilingual support: Czech, German, English, Spanish, French, Italian, Dutch, Polish, Portuguese, Swedish
- Default language: French
- Guild-specific language configuration (each server can set its own language)

## 🚀 Installation

### Prerequisites
- Node.js v26+ (v22.13+ minimum)
- Yarn v4+

### Setup

1. **Clone the project and install dependencies**
```bash
git clone <repository-url>
cd chaebot
yarn install
```

2. **Create .env file**
```bash
cp .env.example .env
```

Configure environment variables:
```env
DISCORD_TOKEN=your_discord_bot_token
PREFIX=!                                    # Optional, defaults to !
```

3. **Start the bot**
```bash
# Development (with hot reload)
yarn dev

# Production
yarn build
yarn start
```

## 🐳 Deployment

The bot runs in a container: the server only needs Docker with the Compose plugin. Discord and Twitch only use outgoing
connections. The page of the boss game is only reachable from the server itself and from the `web` Docker network, where a
reverse proxy finds it at `chaebot:3000`. Create this network once if it does not exist: `docker network create web`.

```bash
# On the server, as root
git clone https://github.com/GaelWLR/chaebot.git /srv/chaebot

# On your computer: send the settings (DISCORD_TOKEN and PREFIX are both required)
scp .env root@SERVER_IP:/srv/chaebot/.env

# On the server
cd /srv/chaebot
chmod 600 .env
docker compose up -d --build
```

- **Update:** `git pull && docker compose up -d --build`
- **Logs:** `docker compose logs -f`
- **Move from the former `rpg-bot` project:** run `docker compose down` in `/srv/rpg-bot` before starting this one. The
  existing `rpg-bot_data` volume is reused.
- **Restore existing data:** `docker compose cp ./data/. bot:/app/data`, then
  `docker compose exec -u root bot chown -R node:node /app/data`

### Boss game

1. Fill in `OVERLAY_TOKEN`, `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` in `.env`. `OVERLAY_PORT` is the port on the
   server: change it if 3000 is taken.
2. Start the bot, then authorize Twitch with one account for everything (`both`), or run it once with `bot` and once with
   `streamer`:

   ```bash
   docker compose exec bot node dist/features/stream-boss/twitch/authorize.js both
   docker compose restart bot
   ```

3. Point a domain to the bot. With Caddy in a container of the `web` network:

   ```caddyfile
   boss.example.com {
   	reverse_proxy chaebot:3000
   }
   ```

4. Add `https://YOUR_DOMAIN/overlay?token=OVERLAY_TOKEN` as a browser source in OBS. Without a domain, open a tunnel with
   `ssh -N -L 3000:127.0.0.1:3000 root@SERVER_IP` and use `http://localhost:3000` instead.

The boss game stays off while `OVERLAY_TOKEN` is empty, even with the Twitch client filled in for the announcements.

### Announcements

The bot checks every minute whether `chaellyn` or `galateafr` is live, and announces it in one Discord channel. A live
counts as a duo when its title tags the other channel, such as `@galateafr`.

1. Fill in `.env` with the Twitch application (`TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, no Twitch authorization
   needed) and the Discord IDs. The client ID and secret are in the Twitch developer console. To get the channel and role
   IDs, enable the developer mode of Discord, then use "Copy ID" on each of them:
   - `ANNOUNCEMENTS_CHANNEL_ID`: channel where the announcements are posted
   - `ANNOUNCEMENTS_CHAELLYN_ROLE_ID`: role mentioned when Chaellyn is live
   - `ANNOUNCEMENTS_GALATEA_ROLE_ID`: role mentioned when Galatea is live
   - `ANNOUNCEMENTS_DUO_ROLE_ID`: role also mentioned when they are live together
2. In the announcement channel, give the bot the permissions to view the channel, send messages and embed links. Also
   give it the "Mention @everyone, @here, and All Roles" permission, or make the three roles mentionable: without either,
   the message is posted but notifies nobody, and nothing is logged.
3. Restart the bot with `docker compose up -d`.

Game lists, languages, fights, announced lives and Twitch tokens are kept in the `rpg-bot_data` volume. Never run two
instances with the same token: both would answer every command, and lives could be announced twice. On a development
computer, leave the `ANNOUNCEMENTS_` variables empty.

## 📖 Usage Examples

> **Note**: Examples below use the default prefix `!`. You can customize this prefix in the `.env` file.

```
# Roll dice
!roll 2d6+3
!roll 1d20
2d6+3           # Direct notation without command or prefix

# Roll with cheat (75% minimum)
!cheat 1d20

# Game management (persistent per guild)
!game_add Darktide
!game_add "Vermintide 2"
!game_list         # View all games in your guild's list
!game              # Randomly select from your guild's games
!game_remove Darktide

# Language configuration (persistent per guild)
!lang cs           # Set server language to Czech
!lang de           # Set server language to German
!lang en           # Set server language to English
!lang es           # Set server language to Spanish
!lang fr           # Set server language to French
!lang it           # Set server language to Italian
!lang nl           # Set server language to Dutch
!lang pl           # Set server language to Polish
!lang pt           # Set server language to Portuguese
!lang sv           # Set server language to Swedish
!lang              # Show current server language

# Random selection
!rand Pizza, Burger, Sushi

# List all commands with examples
!commands

# Random insult
!insult @user
```

## 🛠️ Development

```bash
# Run in development mode
yarn dev

# Compile TypeScript
yarn build

# Check code
yarn lint

# Format code
yarn format
```

## 📚 Tech Stack

- **Discord.js** v14 - Discord framework
- **TypeScript** - Typed language
- **i18next** - Internationalization
- **ES Modules** - Modern module system

## 📝 Architecture

The bot uses a prefix-based command architecture (not slash commands). The code is split by feature:

- `src/core/`: Discord client, languages and shared tools, with the `commands` and `lang` commands
- `src/features/rpg/`: dice rolls
- `src/features/legacy/`: random games, `insult` and `rand`
- `src/features/stream-boss/`: boss game for Twitch, with its overlay
- `src/features/announcements/`: Twitch live announcements on Discord

A feature can use `core`, never another feature.

For more details on the architecture, see [CLAUDE.md](./CLAUDE.md).
