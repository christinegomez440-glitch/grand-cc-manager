# Grand CC Manager

A fresh, modular starter bot for Discord server management. It is designed to grow gradually: moderation first, then broadcasts, and later a document-grounded Grand Mobile information assistant and game integrations.

## Current features
- Owner-only slash command execution (`OWNER_IDS`).
- `/kick`, `/ban`, `/mute`, `/warn`, `/warnings`, `/ping`, `/broadcast`.
- Configurable link and server-advertising moderation in `rules/moderation.json`.
- Warning records stored as JSON in `data/warnings.json`.
- Optional moderation log channel via `LOG_CHANNEL_ID`.
- Separate `knowledge/game-rules.md` file reserved for official Grand Mobile rules and information.
- No native SQLite dependency.

## Requirements
- Node.js 22 or newer.
- Discord application and bot created in the Discord Developer Portal.
- Bot invited to your server with the required permissions.

## FadeHost setup
1. Upload the contents of this ZIP to a GitHub repository (the files should be at the repository root; do not upload the containing folder as an extra nested folder).
2. In FadeHost, create/use a Discord bot app connected to that repository.
3. Use Start Command: `npm start`.
4. Leave Build Command empty unless FadeHost specifically requires one.
5. Add environment variables from `.env.example` in FadeHost. Do not upload `.env` and never share your token.
6. Set `OWNER_IDS` to your Discord user ID and your trusted friend's Discord user ID, comma-separated.
7. Enable Server Members Intent and Message Content Intent in the Discord Developer Portal.
8. Give the bot the Discord permissions it needs: View Channels, Send Messages, Read Message History, Manage Messages, Kick Members, Ban Members, Moderate Members, and View Audit Log if required. Place the bot's role above members it must moderate.
9. After the first deployment, register slash commands by running `npm run register` in FadeHost's console/task feature if available. If FadeHost has no one-off command runner, temporarily use the Build Command `npm run register`, deploy once, then clear Build Command and redeploy. Do not leave the register command as the Start Command.

## Important command privacy
The code checks every management command against `OWNER_IDS`. Anyone else receives a private denial and cannot execute it.
Commands are registered with default permissions set to 0. In Discord, open **Server Settings → Integrations → Grand CC Manager** and grant command access only to your account and your trusted friend's account, if Discord exposes the per-command permission controls for your server. Keep the runtime `OWNER_IDS` allowlist even after doing this. Slash command names may still be visible depending on Discord's command-permission UI; the runtime allowlist is the security boundary.

## Moderation policy
Edit `rules/moderation.json` to control:
- Whether links are detected, deleted, and warned.
- Whether links are allowed, and which domains are allowed.
- Whether Discord invite links and configured advertising phrases are detected.
- Exempt user IDs, role IDs, and channel IDs.

The default starter policy warns and deletes detected links and server advertising. Review and edit it to match your actual rules before enabling the bot in a live server. Automated text detection can produce false positives; test in a private channel first. The bot does not automatically kick or ban users for warnings. `max_warnings_before_action` is reserved for a future configurable escalation feature and is not currently enforced.

## Future AI assistant
The bot does not currently answer player questions with AI. When you provide the official Grand Mobile rules/FAQ documents, they can be added under `knowledge/` and a future assistant module can be built to answer only from those materials. The future assistant should clearly say when the supplied documents do not contain an answer instead of guessing.

## Persistence note
Warning data is stored in local JSON files. Confirm that your FadeHost app uses persistent storage/volume before relying on warnings long-term. If the host resets the app filesystem on redeploy, move storage to a persistent database in a later phase.

## Security
- Never commit `.env` or expose `DISCORD_TOKEN`.
- Keep the GitHub repository free of secrets.
- Keep `OWNER_IDS` limited to trusted operators.
- Discord role hierarchy and bot permissions still apply; the bot cannot moderate members above its highest role.
