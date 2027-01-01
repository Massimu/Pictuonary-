# نقاشی و حدس

A Persian, right-to-left Pictionary-style party game for 2–8 players. The app is a static, installable web app with a touch drawing canvas, 368 original word prompts in three levels, custom words, categories, timed rounds, team scores and host controls.

## Play

Choose **یک دستگاه** for pass-and-play or **اتاق آنلاین** to create a room. In online play, share the invitation privately. Each player opens it on their own phone and enters a room nickname. The host stays connected. Nicknames and team assignments remain associated with the same browser tab when it reconnects.

### Team rules

Select **تیمی** for team play. Choose two to four teams, with at least two connected players on every team. In the lobby each guest can choose their own team and the host can arrange everyone. Teams alternate drawing turns, with the least-used artist on each team selected first. For four players, choose two teams of two.

During preparation only the artist sees the word. During drawing, only the artist can draw and privately reveal the word. Teammates can guess. Other teams watch the board and countdown, and cannot submit a scoring guess. The first correct teammate scores for their team. The word is revealed to everyone at the end of the round. The host can pause, skip or award a valid teammate for an equivalent answer. Easy, medium and hard score 1, 2 and 3 points. Select **آزاد** to allow all non-artists to guess, including with only two players.

In pass-and-play, hand the device to the named artist to reveal the word, hide it, then hand it to the eligible guessers. Select the player who guessed. The host can adjust teams before starting.

The sound button controls device-local effects. Countdown ticks play from 10 seconds, with a higher pitch near zero. Wrong guesses produce an “اوه اوه اوه!” message and a three-note sound on the guesser's device. Correct answers and turns have distinct sounds. Browsers require a touch or keypress before playing audio.

The latest host/local game is saved on the current device. Reloading the same host tab attempts to reconnect the room using session storage; an active timer is paused on recovery. Guests reopening the same invitation in the same tab reconnect with their saved nickname. Closing tabs or clearing browser storage can lose the session. A saved game can also be resumed locally from the home screen.

## Online rooms and privacy

Live game state uses WebRTC data channels. The invitation contains a random room ID and encryption key in the URL fragment. Signaling messages are encrypted with AES-GCM and relayed via the public ntfy service. Google STUN is used to establish connections. These services receive network metadata. Some restrictive networks block direct WebRTC connections, and the game has no TURN relay. Public ntfy rate limits or outages may interrupt room setup. Anyone with the invite can request to join; share it only with trusted players. The host is authoritative and can inspect the game state. No account or paid API is required by the app.

## Optional GitHub backup

The host can open **پشتیبان**, enter a separate **private** GitHub repository, a fine-grained token restricted to that repository with Contents read/write permission, and a password of at least 12 characters. The browser encrypts snapshots with AES-GCM using a PBKDF2-derived key before writing `pictionary-backup.json`. Credentials are held in memory only. Reconnect after closing or refreshing the page. Changes are coalesced to reduce commits. A conflicting remote change stops writes; restore the latest backup before continuing. Use **بازیابی از GitHub** to restore on another device. Never put tokens or passwords in the public app repository. Losing the encryption password makes the backup unreadable. GitHub API and account limits apply.

## Publish and test

In repository Settings → Pages, select **GitHub Actions** as the source. Push to `main` or run **Test and publish** from Actions. The workflow runs the Node tests and deploys the static files. No build dependencies or server are required.

Run tests locally with `node --test tests/*.test.cjs`. Serve locally with `python3 -m http.server 8000` and open `http://localhost:8000`. WebRTC, Web Crypto and service workers require a secure context on remote devices, so use HTTPS for online play and installation. Offline play works after the first successful load and service-worker installation.
