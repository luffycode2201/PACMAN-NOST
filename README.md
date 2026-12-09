# Munch Club — Survival + Crown Clash MVP

Character setup offers circle, square, and triangle shapes, with a live face-photo preview. The choice is saved in this browser, sent to the multiplayer server, and retained across round resets. Shapes are cosmetic and share identical movement and collision rules. The Pac-Man music icon toggles the original soundtrack; a diagonal slash indicates music is off.

Coin trails appear four seconds into live play and then every nine seconds when there is room, with up to seven adjacent pickups per trail. Gold coins are worth three club coins and 30 points; the cyan treasure at the end is worth 12 club coins and 150 points. Trails disappear after 12 seconds. Ordinary gems are more plentiful as well. Collected currency is banked once into this browser's club wallet, independently of points. Pick up eight items with gaps shorter than 2.5 seconds for a 100-point streak bonus. Five collection contracts reward 25 coins, 75 coins, three treasures, an eight-pickup streak, and 150 metres of exploration. Tap ✦ during play to see progress and rewards without permanent instruction cards.

**Production hosting:** the frontend is configured for Vercel; live multiplayer uses a persistent Node service. Follow [DEPLOYMENT.md](DEPLOYMENT.md) to deploy the supplied Render Blueprint, set `GAME_SERVER_URL` in Vercel, and allow the frontend origin. The Vercel build intentionally requires a game-server URL.

The Flow update adds faster acceleration and movement, immediate local input prediction with server reconciliation, enlarged swept pickups, sparse gems, and monolithic rounded obstacles. Version 2 event streams send the map and avatar images only at synchronization points, then compact updates and collected-gem changes. Existing version 1 clients remain supported during deployment.

Use **How to play** before joining for four short beginner lessons about movement, pickups, powers, the crown, lasers, and monsters. Instruction cards stay hidden during play. **Exit game** in the top bar or **Escape** leaves your room and returns to the start screen; other players continue their match. Players can move around the multiplayer lobby while waiting for a rival.

Mobile play uses an edge-to-edge landscape arena, a follow camera in both modes, a compact timer, safe-area padding, and invisible steering: touch anywhere in the arena and drag, then lift to stop. The steering origin follows long drags so you can change direction without returning across the screen. A second finger can use the large Burst and Power buttons. Cancelled touches, lost pointer capture, opening a menu, and leaving the page release steering. Play requests fullscreen and a landscape orientation lock where supported. If the browser rejects the lock, rotate the phone to landscape before joining; rotation resumes the pending join automatically. Rotating back to portrait during a match shows a rotate screen with an Exit button and releases steering. Browsers without fullscreen support retain the full-page arena.

During play, three-second yellow border pulses replace laser text banners. Monster appearances trigger three-second red border pulses and an original synthesized siren; red takes priority over yellow. The raid counter, routine pickup/reward toasts, combat feed, and instruction cards stay off the arena. In-world laser lanes remain visible. Sirens are independent of background music, play only once per raid, and stop on exit or when the page is hidden. Reduced-motion settings use a steady border during the same warning window. Essential connection errors can still display text.

Five-second monster raids begin 12 seconds into a live round, then recur every 18 seconds. Monsters have a 0.7-second appearance warning, chase along walkable routes, and cost one life on contact with brief hit protection. A clean raid earns 125 points. Burst or Titan banishes a monster for 75 points; Ghost avoids targeting. Two new contracts reward two clean raids and two banishments. Multiplayer rules and rewards are identical across devices, and solo runs use the same engine locally.

The original sample-free electronic soundtrack is synthesized with Web Audio: no music downloads or external audio services. It starts after the player's Play tap and stops on exit or when the page is hidden. The Pac-Man music button toggles the soundtrack and saves the preference. See [MUSIC-LICENSE.txt](MUSIC-LICENSE.txt) for the soundtrack's CC0 dedication.

The UI uses system fonts and deferred scripts. Selecting multiplayer warms the server, but joining does not wait for that health probe. Joining tolerates a sleeping service, safely retries with the same request id, and offers progress, retry, and cancellation. The join response includes the playable arena, so opening the game does not depend on a separate event stream. If streaming is blocked or stops sending updates, HTTP snapshots keep the same shared room synchronized, with no overlapping polls. Exit cancels both transports. Unconnected join slots expire after 30 seconds; polling players retain their slots. A Render Free instance may still need about a minute to wake after inactivity; an always-on hosting instance avoids that provider delay.

Run with Node.js 22:

```sh
npm start
```

Open http://localhost:3000. Use multiple browser tabs with the same room code to compete. To play across devices, connect to the same Wi-Fi and open `http://<host-computer-LAN-IP>:3000`. The host firewall may need to allow the Node server on the private network.

Choose **Solo Survival** for the 29 × 21, 90-second private arena. Solo starts immediately on the device: no join request, health probe, live stream, or Render server is required. Its engine is the same shared game engine used by the multiplayer server, including hazards, powers, scoring, and round resets. Open `/?mode=solo` to go directly to solo mode. Choose **Crown Clash** for a 55 × 37 multiplayer district (3.34 times the map area), with a following camera and minimap. A Crown Clash lobby waits for two players before starting a 120-second round. Up to six players can compete. Invitations retain their game mode; a shared room cannot mix modes.

## Crown Clash rules

- Capture the gold crown by occupying its ring alone for 1.5 seconds. Multiple contenders stop capture. Carry it to earn 25 points each second; its beacon is visible to everyone.
- Burst into a rival while moving toward them to **ram**: deal one life of damage, steal 25% of their current score (at least 30 if available), and take their crown. Earn an additional 50 points per tag and 150 for eliminating an opponent. One hit per burst, with a 6.5-second recharge.
- Simultaneous head-on charges clash and repel without damage. Titan blocks incoming rams and lets a moving player shove rivals without bursting, subject to a 2.3-second attack cooldown. Knockback respects walls.
- Ghost Mode prevents attacks both ways and forces a crown carrier to drop the crown. Hit players get two seconds of protection and cannot attack during it. Spawn protection lasts 2.5 seconds.
- Living players rank ahead of eliminated players. Within each group, score decides rank, then survival time. All players return for the next round. Late arrivals after 15 seconds spectate until the next round.
- Rival contracts reward two successful tags, 15 seconds of crown possession, and stealing 200 points. Original contracts remain in Solo Survival.

Combat, crown capture, theft, damage, timers, and scoring run on the server. The event feed shows actual room interactions.

The game occupies the full browser viewport. Use the fullscreen button for immersive play. Hold WASD / arrow keys to steer freely in any direction, or drag the mobile joystick. Movement uses continuous velocity, acceleration, normalized diagonal inputs, and circle-to-wall collision with substeps. The server simulates at 60 Hz, with interpolated rendering between 20 Hz snapshots.

Survive 90 seconds with three lives. Laser lanes warn for 2.4 seconds before firing for 2.6 seconds. Waves target player lanes and intensify into crossfire. The final 30 seconds bring faster waves. Space bursts for 0.65 seconds with a 6.5-second recharge. Eliminated players spectate; everyone returns seven seconds after the round ends. Late arrivals after the first 15 seconds spectate until the next round. Survivors rank first, then survival time, then score.

Shared power drops appear every 6.5 seconds (the first appears after 2.5 seconds), with at most two on the map. Each expires after 10 seconds and only one player can claim it. Each player has one inventory slot. Press E to consume the collected power; active powers cannot be stacked. Overdrive increases speed for 5 seconds. Ghost Mode hides the character from rivals and grants laser immunity for 5 seconds. Titan grows the character, grants laser immunity, and increases collection range for 6 seconds. A burst remains available independently of collected powers.

Contracts reward surviving 45 seconds, clearing five laser lanes alive, and activating two collected powers. Each can be completed once per round. Surviving the full round earns a bonus. Coins and profile cosmetics remain saved in this browser. Open the profile button for the locker, contracts, help, and Club Pass preview.

Multiplayer state is authoritative on the included dependency-free Node server, using server-sent events and HTTP input. Solo state runs in the browser without that connection. Up to six players per multiplayer room. Face photos are center-cropped to 128px and rendered as round avatars. Solo photos remain in the browser; multiplayer photos are sent to the game server and other room participants. Missions reward browser-local club coins. Profile and cosmetic inventory use localStorage. Premium Club Pass is a preview only, with no checkout.

Run all checks with `npm test`. Build the Vercel frontend with `npm run build`.

Production follow-up: persistent authenticated profiles, durable match history and leaderboard, moderated uploads, room cleanup, reconnection identity, abuse/rate limits, HTTPS, and payment integration. Current rooms reset on server restart. Google Fonts are optional and fall back to system fonts when offline.
