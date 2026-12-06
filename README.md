# Pipstorm

An online five-dice scoring game for family play. Roll five dice up to three times a turn, hold any you like between
rolls, then score one of thirteen boxes. Roll five of a kind and it's a **Pipstorm**. Up to six players at a table, bots at four
levels to fill empty seats, 3D dice, and it works on phones (upright or sideways), tablets and computers.

Everything here is original: the name, logo, art, box names and rules text. Five-dice category scoring is a classic
game mechanic; no other game's name, artwork or wording is used.

## Rules (the standard ones, one for one)

* 13 rounds. Each turn: up to three rolls, holding any dice between rolls, then fill one empty box (a zero if the dice
  don't fit).
* Top section: Ones to Sixes score the matching dice. 63 or more in the top boxes earns **+35**.
* Bottom section: 3 of a Kind and 4 of a Kind (total of all dice), Full House 25, Small Straight (4 in a row) 30,
  Large Straight (5 in a row) 40, **Pipstorm** (five of a kind) 50, Chance (total of all dice).
* Every extra Pipstorm after a 50 in the Pipstorm box scores **+100**, and the forced Joker rule applies: use the
  matching top box if it's open; otherwise any bottom box scores full value (Full House 25, straights 30 and 40);
  otherwise a zero in a top box.
* Highest total wins. Equal totals share a place.

## The four modes

Each mode has its own ranked ladder. Ranks run Drizzle, Gust, Thunder, Tempest, Stormcaller.

| Mode | What's different |
| --- | --- |
| **Classic** | The standard rules above. Up to 6 players. |
| **Triple Storm** | Three columns scored x1, x2 and x3, each with its own +35 bonus. 39 turns. |
| **Blitz** | Classic with a 20 second turn clock. When it runs out the best box is scored for you. |
| **Pip Pals** | Kids mode: the best box to score glows. Up to 4 players. |

A host can change the clock, the Joker rule, the +100 bonus and hints on the Create table screen. Changed rules play
casual; only the standard rules for a mode are ranked.

## What's in the repo

The layout follows Skyline Syndicate (Clasic-Board-Games/Acquire) and Iron Horizon, so all the games deploy and talk to
the launcher the same way.

| Package | What it is |
| --- | --- |
| `packages/rules` | The whole game as one pure TypeScript module: scoring, the Joker rule, every mode, ranked-preset matching, what each player sees, and the four bot levels. |
| `packages/server` | The game server (Node.js + [Colyseus](https://colyseus.io) 0.16): lobby with live table list and chat, tables with bots, the Blitz clock, reconnects, spectators, host kick, reports. Sends signed match results to the launcher and hands out LiveKit voice tokens. |
| `packages/client` | The web client (Vite + plain TypeScript, CSS 3D dice): lobby with quick match per mode, create-table screen, the dice tray with hold rail, scorecard (one or three columns), whole-table view, results, rankings and profile. Installs as a web app. |
| `packages/launcher-mock` | A stand-in for the Game Launcher, for local play. It implements the launcher side of the contract, including OpenSkill ratings. |
| `docs/launcher-sync.md` | **The contract between this game and the Game Launcher**: player tokens, settings, stats, match results, reports. |
| `deploy/` | One Dockerfile for game server plus client, and a LiveKit config for self-hosting voice. |

## Run it locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

This starts the dev launcher on :4000, the game server on :2567 and the client on http://localhost:5173. Type a name
to sign in through the dev launcher, then pick a mode under Quick match. Bots fill any empty seats. Keys: Space or R
rolls, 1 to 5 hold dice.

The game server reads its dev defaults from `packages/server/dev.env` (they match the dev launcher). Copy
`packages/server/.env.example` to `packages/server/.env` to change them. Voice needs a LiveKit server; without one the
game runs fine and the mic button stays hidden.

## Test

```bash
npm run build
npm test
```

The rules tests cover every box's scoring, the +35 bonus, the Joker rule and +100 bonus, turn flow, fair dice, full
bot games in every mode at every level, and that stronger bots score more. The server test plays a ranked quick match
and checks the signed result reaches the launcher.

## Deploy behind the Game Launcher

Pipstorm runs as its own container behind the launcher's proxy at `/play/pipstorm/`.

```bash
docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/pipstorm/ -t pipstorm .
```

The container serves the client and the WebSocket on port 2567 and keeps undelivered results in `/data`. Set
`LAUNCHER_JWKS_URL` (or `LAUNCHER_JWT_SECRET`), `LAUNCHER_API_URL`, `LAUNCHER_RESULT_SECRET` and, for voice,
`LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`. See `docs/launcher-sync.md` for the full list.

## Bots

| Level | How it plays |
| --- | --- |
| Easy | Holds at random and takes the biggest score it sees. |
| Normal | Chases its biggest set or a straight. |
| Hard | Tries every way to hold the dice and simulates the next rolls. |
| Expert | Like Hard with more simulations, and plans for the +35 top bonus. |
