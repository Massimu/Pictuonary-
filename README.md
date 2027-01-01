# نقاشی و حدس

A Persian, right-to-left Pictionary-style party game for 2–8 players. The app is a static, installable web app with a touch drawing canvas, 368 original word prompts in three levels, custom words, categories, timed rounds, team scores and host controls.

## Play

Open the published GitHub Pages site. Choose **یک دستگاه** for pass-and-play or **اتاق آنلاین** to create a room. In local play, pass the device to the artist to reveal the word privately, then hide it and start the timer. In online play, share the invitation link privately. Each guest enters a name and connects. The host starts the game and stays connected. The artist sees the word and draws; other players type guesses. The host can pause, skip or award points for an equivalent answer. Easy, medium and hard score 1, 2 and 3 points respectively.

The browser stores the latest host/local game on the current device. Resume from the home screen after a refresh. A recovered online game resumes as a local game. Browser storage can be cleared by the OS.

## Online rooms and privacy

Live game state uses WebRTC data channels. The invitation contains a random room ID and encryption key in the URL fragment. Signaling messages are encrypted with AES-GCM and relayed via the public ntfy service. Google STUN is used to establish connections. These services receive network metadata. Some restrictive networks block direct WebRTC connections, and the game has no TURN relay. Public ntfy rate limits or outages may interrupt room setup. Anyone with the invite can request to join; share it only with trusted players. The host is authoritative and can inspect the game state. No account or paid API is required by the app.

## Optional GitHub backup

The host can open **پشتیبان**, enter a separate **private** GitHub repository, a fine-grained token restricted to that repository with Contents read/write permission, and a password of at least 12 characters. The browser encrypts snapshots with AES-GCM using a PBKDF2-derived key before writing `pictionary-backup.json`. Credentials are held in memory only. Reconnect after closing or refreshing the page. Changes are coalesced to reduce commits. A conflicting remote change stops writes; restore the latest backup before continuing. Use **بازیابی از GitHub** to restore on another device. Never put tokens or passwords in the public app repository. Losing the encryption password makes the backup unreadable. GitHub API and account limits apply.

## Publish and test

In repository Settings → Pages, select **GitHub Actions** as the source. Push to `main` or run **Test and publish** from Actions. The workflow runs the Node tests and deploys the static files. No build dependencies or server are required.

Run tests locally with `node --test tests/*.test.cjs`. Serve locally with `python3 -m http.server 8000` and open `http://localhost:8000`. WebRTC, Web Crypto and service workers require a secure context on remote devices, so use HTTPS for online play and installation. Offline play works after the first successful load and service-worker installation.
