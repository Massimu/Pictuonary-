# نقاشی و حدس · تلفن نقاشی

A Persian online drawing and guessing game for a host and up to 15 guests. The host creates a room, shares its private invitation link, arranges the teams and configures the game in the lobby. Each player joins on their own device with a nickname.

## Rules

- Two or more teams can play, including one-person teams. The host sets the team count and assigns players or balances teams automatically.
- Drawing rotates between teams and then between the least-used members of each team. Only the artist receives the current word before the result.
- Everyone except the artist sees the live board and can submit guesses. Each team scores once per round for its first correct guess. Other members can still guess while the round is open.
- Points are calculated on the host using the remaining time. The formula is 100 plus 900 times the fraction of time remaining, rounded down. Faster guesses score more. If another team solves the word, the artist's team receives the configured bonus once.
- A round ends when every eligible team has solved, time expires or the host ends it. The host can pause, skip and accept equivalent answers manually.
- The host uses visual team cards and a team counter, then sets rounds, duration, level, category and optional custom words. Classic-style prompts are selected by default. There are 1,344 distinct built-in Persian prompts, including 269 curated classic-style prompts.
- Correct guesses and final winners receive a random playful Persian message and a chime. Speech uses an available Persian browser voice; the browser may use a speech service. If no Persian voice is available, the text and chime still appear. Sound can be muted per device.

## Match length and host controls

The standard game supports any positive safe-integer round count, independently of player count, or open-ended play. The host can finish an open-ended match from the result screen. The word pool cycles after exhaustion, avoiding an immediate repeat where possible. The most recent 200 round replays are retained in long matches.

Both modes offer quick presets and a duration estimate. In telephone mode the host can choose a custom number of stages, including multiple passes through the player list, or end the chain early to reveal the completed work. Very long chains and matches use more browser memory and storage.

## Drawing Telephone

Choose **تلفن نقاشی** on the homepage or open `telephone.html`. The host creates a new room and shares its invitation privately. Two to sixteen people join on their own devices. The host chooses the stage duration and chain length, then starts the game.

Everyone writes an original prompt at the same time. At each subsequent stage, each player receives only the previous entry in a different chain. Players alternate drawing and describing the drawing. The host can pause or end a stage; missing entries are marked and the next player can continue. With two players, the default is three stages so the chain includes a guess.

The host controls the shared animated reveal, with next, previous, autoplay and chain selection. Opening the full album lets everyone browse any chain. The host can save the entire album as a self-contained HTML file, and guests can save individual chains. Drawings and prompts are private to the assigned player until revealed to the room. Keep the host tab open and connected. The host is trusted and holds the authoritative state.

## Results and replay gallery

Completed standard rounds include a compact drawing archive. The results screen shows a ranked podium, score bars, round statistics and a selectable history. Players can replay a drawing in stroke order, scrub the timeline, change playback speed, and save or share a PNG where supported. The archive reflects the final artwork, including undo and clear, and samples very large drawings to keep room traffic and storage bounded. It does not record real-time pauses.

The telephone album includes a story grid, independent playback for each player and an individual drawing player. The host can still control the shared reveal. Completed artwork is held in the host's room state and optional backup. Download images or albums before closing the room if you want to keep them.

## Timeouts and connection recovery

Telephone text and drawings are saved as private drafts during each stage. At the deadline the latest received draft is automatically confirmed, even if the player did not tap Send. Empty drafts remain empty. Standard-game guesses are also checked at timeout, and live strokes are retained. The host allows a four-second delivery window after the displayed countdown. Late correct guesses receive the minimum time-based score.

The room status shows available routes and guest round-trip latency. The sync button requests a fresh state. Repeated state snapshots are coalesced, and unchanged boards use revision checks with periodic full refreshes. The relay monitors verified routes, switches away from a stale route and reconnects with backoff. Short interruptions retain the player's seat. A host automatically pauses active play when the connection is lost or a required player disconnects, and resumes when the required players reconnect. The host may also pause or resume manually. Drafts that never reached the host cannot be recovered if a device remains offline past the delivery window. Keep the host tab open and in the foreground during play.

## Connectivity

Create a new room and share its private invitation link. The creator is the only host. Guests join with a nickname, and the host arranges teams and starts each round. The host must keep the page open and online. Older invitation links do not work with the new relay.

The app connects to several independent public MQTT WebSocket brokers and also supports signed ephemeral Nostr events over secure WebSockets on port 443 as an alternative route. Both transports carry the same encrypted game envelopes. The Nostr route uses a disposable in-memory signing key. The host sends encrypted messages across reachable routes. Guests prefer a route carrying a verified host heartbeat. Private views use separate ECDH-derived keys, and host broadcasts are signed. Brokers can see connection and topic metadata and ciphertext. Invite links contain the room key and public keys, so share them privately. Public brokers have no uptime guarantee and can rate-limit connections. A dedicated broker would be needed for guaranteed service. If no route is reachable, the host keeps the room open while the app retries in the background. Guests can join only once a shared route is available. The status banner indicates when the host is waiting for connectivity. Public relay availability is not guaranteed.

Live drawing events carry board revisions. Guest actions are acknowledged and retried in order, and missing revisions trigger a fresh private snapshot. The room status shows connection and pending synchronization state. Periodic snapshots repair missed events.

A player identity is stored in browser storage for reconnection. Clearing that storage can prevent reclaiming a seat. Host refresh attempts to recover the room in the same tab and pauses an active round. The host is trusted and can inspect the authoritative game state.

The homepage also includes a standalone word picker for in-person games. Select a difficulty and draw a random word. Words do not repeat within that difficulty until its pool is exhausted.

## Connection recovery on phones

Brief total connection loss has a 20-second grace period before the host is asked to pause. Seats are retained for 120 seconds without a heartbeat. A resumed connection reuses the same seat and synchronizes the current state. The host can resume an automatically paused round once the required players reconnect. Refreshing the host restores the tab's checkpoint and pauses an active round until the required connections return.

Guests stay in the room while connection routes retry. The connection control switches to a retry action when offline. Standard-game unacknowledged actions and telephone submissions are kept in the current tab's session storage across refreshes. Drafts that never reached the host may still miss the deadline. Closing the tab or clearing browser storage can remove recovery data. Mobile operating systems can suspend background tabs, so keep the host page in the foreground.

## Optional encrypted backup

The host can enable encrypted snapshots in a separate private GitHub repository using a fine-grained token with Contents read/write and a password of at least 12 characters. Credentials remain in page memory. Backups use AES-GCM and PBKDF2. Restore creates a new room invitation. Players must use the same browser identity to reclaim their previous seats. This is optional and is not required for live play. GitHub API and account limits apply.

## Deployment and tests

GitHub Actions runs `node --test tests/*.test.cjs` and deploys to GitHub Pages from `main`. Set Settings → Pages → Source to GitHub Actions. Serve locally using `python3 -m http.server 8000`; use HTTPS for remote browser access. Automated tests cover the game rules, scoring, privacy, encryption and a simulated host UI flow. Optional live relay checks are available with `node tests/relay-live.cjs` and `node tests/nostr-live.cjs`. The latter forces the alternative transport. To rebuild the bundled signing library, run `npm ci` in `tools/relay-build` and then `npm run build`. Real device behavior and browser speech still require device testing.
