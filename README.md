# Arena Gladiatoria

*Four waves, one champion, and the emperor judges. Gladiator duels in a Roman arena, in your browser, with a crowd that votes for the beasts.*

[Lire en français](README.fr.md)

Play online: <URL to add after deployment>

| | |
|---|---|
| ![Title screen](media/title.jpg) | ![Choosing one of the 5 weapon classes](media/class-selection.jpg) |
| Title screen | Choosing one of the 5 weapon classes |
| ![Solo combat, wave 1](media/combat.jpg) | ![Lion, tiger and elephant in the arena](media/beasts.jpg) |
| Solo combat, wave 1 | Lion, tiger and elephant in the arena |
| ![The crowd, calm](media/crowd-calm.jpg) | ![The crowd, excited](media/crowd-excited.jpg) |
| The crowd, calm | The crowd, excited |
| ![The imperial box](media/imperial-box.jpg) | ![Online lobby with 2 players](media/online-lobby.jpg) |
| The imperial box | Online lobby with 2 players |
| ![A spectator votes for the beast, with the countdown](media/spectator-vote.jpg) | |
| A spectator votes for the beast, with the countdown | |

Screenshots were captured with `tools/capture-media.mjs` from an earlier French-only build: the current menus and lobby differ. The game is now in French and English.

## Features
- Five weapon classes with their own reach, combos, guard and special attack.
- Blocking just before a hit gives a perfect parry; a roll gives brief invulnerability and costs stamina.
- A crowd that reacts to the fight (calm to excited) and an emperor in his box.
- Three beasts the crowd can send in: lion, tiger, elephant.
- All 3D models are built by Blender scripts and all sounds are synthesised by the game's code: no downloaded asset.
- **French and English**: the browser's language by default, with an FR | EN switch in the menu and the lobby.
- **Mobile**: portrait and landscape, on-screen joystick and fight buttons, automatic aim.
- **How to play guide** on first launch of solo and online play: close it with the cross or Esc, tick "Do not show again", reopen it with the "?" button.
- **Private rooms** with a secret code, and **spectator betting with virtual points** (no real value).
- Saved settings (language, volumes, name, performance mode), automatic reconnection online, a performance mode turned on by itself on mobile and weak machines.

## Game modes
- **Solo**: five waves, the last with the Champion of Rome (about 10 to 15 minutes). You pick an upgrade between waves.
- **Online free-for-all**: 2 to 5 gladiators, each for themselves, with **200 health** and fights of **5 minutes at most** (after a short countdown). The last one standing wins; when time runs out, remaining health decides, and equal health is a tie.
- **Public or private rooms**: a public room can be joined from the list or with its 5-letter code. A private room (padlock) needs its secret code to play; anyone can watch it without the code. After 5 wrong codes in a minute you have to wait.
- **Spectators and the vote**: anyone can watch a running fight. A ballot opens every minute (open for 10 seconds by default) and spectators, as well as eliminated gladiators, vote for a **lion**, a **tiger**, an **elephant** or **nothing**. The elephant is offered only when the crowd's cheers have filled the gauge to 60 out of 100. Cheering ("Cheer!") fills that gauge.
- **Spectator betting**: spectators (not the fighters) can bet on a gladiator from the launch until 5 seconds into the fight, one bet per fight. A win pays the stake times the number of fighters. You start with 100 points, get 50 back at zero and cannot exceed 1000. **Virtual points with no real value: no money, nothing to win or exchange.** There is no account, so points are not kept for good.

## The five classes
Numbers are read from `data/config.json`. Speeds and ranges are in game units; damage is per hit.

| Class | Speed | Weapon | Combo damage | Block arc | Special (E) |
|---|---|---|---|---|---|
| Sword and shield | 3.75 | arc 110°, reach 1.9 | 12 · 12 · 22 | 120° | Whirlwind: 35 damage around you, radius 3, cooldown 12 s |
| Spear | 3.75 | thrust, reach 3 | 18 · 28 | 90° | Charge: dash of 4.5, 45 damage, cooldown 11 s |
| Warhammer | 3.4 | arc 100°, reach 2.1 | 24 · 36 (stuns 0.6 s and 1.4 s; the second blow pierces shields) | 100° | Quake: 40 damage, radius 3.4, stun 2 s, cooldown 13 s |
| Greataxe | 3.6 | arc 170°, reach 2.3 | 18 · 28 | 90° | Tornado: two spins of 28 damage, radius 3.2, cooldown 13 s |
| Trident and net | 3.9 | thrust, reach 2.5 | 14 · 14 · 24 | 100° | Net: thrown up to 5, 12 damage, radius 2.2, roots targets 3 s, cooldown 9 s |

Everybody has 100 health in solo and 200 online, and 100 stamina (regenerating 30 per second after 0.6 s). A roll costs 25 stamina (30 for the warhammer).

## Controls
Keys are read by physical position: ZQSD on an AZERTY keyboard and WASD on QWERTY work with no setting.

| Action | Control |
|---|---|
| Move | ZQSD / WASD or arrow keys |
| Aim | Mouse |
| Attack (hold to chain the combo) | Left click |
| Block (just before a hit: perfect parry) | Right click, held |
| Roll | Space |
| Class special attack | E |
| Pause (solo only; online the fight goes on) | Esc or P |
| Mute / unmute | M |
| Confirm, choose a class or upgrade | Enter, 1 to 5 |

On a touch screen: a joystick on the left to move, and **Attack**, **Block** (held), **Dodge** and **Special** buttons on the right. Aiming is automatic.

## Play locally
Node 22.12 or newer is needed.

```
npm ci
npm run launch
```

## Run online locally
```
npm run dev:online
```
Then open `/online.html` in two browser windows (one creates a room, the other joins with the code). For other devices on the same Wi-Fi, phones included: `npm run host:lan`. Production build, one process serving the client and the game server: `npm run build:prod` then `npm start` (port 8080, settings in `server/config.ts`).

## Deploy
Free hosting options, costs measured with a load test, and step-by-step commands: see [DEPLOY.md](DEPLOY.md) (written in French).

## Technical notes
- TypeScript, three.js 0.187, Vite. The online server is Node.js with `ws`, and it is **authoritative**: clients send inputs, never positions.
- One **shared simulation** (`shared/sim/`) runs in the solo client and on the server, at a fixed 60 Hz step.
- The server sends **snapshots at 20 Hz** to players and 10 Hz to spectators; the client interpolates other gladiators.
- The local player uses **client prediction** with server reconciliation. There is no rollback.
- The server keeps rooms in memory: a restart ends the fights in progress. A dropped player's seat is held for 15 seconds.
- Tests: Vitest for rules and network code (`npm run test:unit`), Playwright for the browser (`npm test`). `npm run load` is a server load test.

## Known limits
- **Real internet latency is untested.** Network quality was tested with simulated delay and loss on one PC, not between distant players.
- **Weak machines are untested.** Performance was measured with software rendering and on one development PC only; a performance mode exists but has not been tried on low-end hardware.
- **Beast sounds were not tested by ear** on real speakers: they are synthesised and checked by code only.
- **Mobile** was tested with browser emulation and by hand on one phone; frame rate on phones has not been measured.
- A spectator on a touch screen has no "?" button during a fight.
- Hosting: free plans put the server to sleep when idle and lose the rooms in memory.

## AI assistance
This game was designed and directed by Zeid-Mellouli. The code, 3D models (Blender scripts), hand-painted textures and generated sounds were produced with the help of Claude, an AI assistant by Anthropic, used through Claude Code. Design decisions, playtesting and corrections come from the creator. This project is not affiliated with or endorsed by Anthropic.

## Licence
The game's own code and assets are released under the MIT licence: see [LICENSE](LICENSE). Third-party licences (three.js and ws are MIT) are listed in [CREDITS.md](CREDITS.md) and [assets/LICENSES.md](assets/LICENSES.md).

## Credits
See [CREDITS.md](CREDITS.md) (in French): 3D models and textures made by Blender scripts, sounds synthesised in code, three.js and ws (MIT).
