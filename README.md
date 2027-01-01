# نقاشی و حدس

A Persian online drawing and guessing game for a host and up to 15 guests. The host creates a room, shares its private invitation link, arranges the teams and configures the game in the lobby. Each player joins on their own device with a nickname.

## Rules

- Two or more teams can play, including one-person teams. The host sets the team count and assigns players or balances teams automatically.
- Drawing rotates between teams and then between the least-used members of each team. Only the artist receives the current word before the result.
- Everyone except the artist sees the live board and can submit guesses. Each team scores once per round for its first correct guess. Other members can still guess while the round is open.
- Points are calculated on the host using the remaining time. The formula is 100 plus 900 times the fraction of time remaining, rounded down. Faster guesses score more. If another team solves the word, the artist's team receives the configured bonus once.
- A round ends when every eligible team has solved, time expires or the host ends it. The host can pause, skip and accept equivalent answers manually.
- The host sets rounds, duration, level, category and optional custom words. There are 368 built-in Persian prompts.
- Correct guesses and final winners receive a random playful Persian message and a chime. Speech uses an available Persian browser voice; the browser may use a speech service. If no Persian voice is available, the text and chime still appear. Sound can be muted per device.

## Connectivity

The host must stay online. WebRTC carries the live board and game events. Encrypted signaling uses ntfy and connection discovery uses Google STUN. These services receive network metadata. Some restrictive networks block direct WebRTC connections, and public signaling services can rate-limit or go offline. There is no TURN relay. Invitation links are capabilities and should be shared privately.

A player identity is stored in browser storage for reconnection. Clearing that storage can prevent reclaiming a seat. Host refresh attempts to recover the room in the same tab and pauses an active round. The host is trusted and can inspect the authoritative game state.

## Optional encrypted backup

The host can enable encrypted snapshots in a separate private GitHub repository using a fine-grained token with Contents read/write and a password of at least 12 characters. Credentials remain in page memory. Backups use AES-GCM and PBKDF2. Restore creates a new room invitation. Players must use the same browser identity to reclaim their previous seats. This is optional and is not required for live play. GitHub API and account limits apply.

## Deployment and tests

GitHub Actions runs `node --test tests/*.test.cjs` and deploys to GitHub Pages from `main`. Set Settings → Pages → Source to GitHub Actions. Serve locally using `python3 -m http.server 8000`; use HTTPS for remote browser access. Automated tests cover the game rules, scoring, privacy, encryption and a simulated host UI flow. Real multi-device WebRTC and browser speech behavior still require device testing.
