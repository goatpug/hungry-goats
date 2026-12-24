# 🐐 Hungry Goats

Goats eat pictures made of food. The pen is small. Gary is headbutting the fence.

The design lives in [SPEC.md](SPEC.md).

## Play

```sh
npm ci
npm run dev           # http://localhost:5173
npm run build         # static site in dist/
npm run build:single  # the whole game as dist-single/index.html
```

Every push to `master` that passes the tests goes live at https://goatpug.github.io/hungry-goats/.

Tap the front goat of a line, or any goat in the pen. Long-press or hover for its name.

| Key | Does |
|---|---|
| `1`–`4` | Send a lane's front goat |
| `Q W E R T Y U` | Send pen slot 1–7 |
| `Space` / `Esc` | Pause |
| `Shift+R` | Restart (plain `R` also works on the pause, win and lose screens) |
| `` ` `` | Copy the replay JSON, for bug reports |

## Check

```sh
npm test              # rules, fuzzing, every shipped level, the factory
npm run typecheck
npm run levels:check  # validate and bot-play every level, print the difficulty table
```

## Change a hand-drawn level

1. Edit `factory/hand/NN-name.json`. The grid is ASCII art (SPEC §13.1). `pressure` says how often goats should land in the pen and how often
   random tapping should still win.
2. `npm run levels:tune -- h-name` searches roster settings for that pressure (optional).
3. `npm run levels:bake`

A new level also needs a position in `factory/curve.json` under `pins`.
`src/levels/order.json` and `src/levels/packs/` are generated, so don't edit them.

## Level Factory

```sh
npm run factory:review     # approve, reject, play and rate (localhost only, dev only)
npm run factory:assemble   # put what's approved into the game and list the gaps
npm run factory:calibrate  # refit difficulty once there are 20 ratings (add -- --write to save)
```

To make another batch:

1. `npm run factory:trace` traces every emoji, plus any PNGs in `factory/png/`.
2. List the good ones in `factory/batch-02.json` (`{"key": "1f984", "size": 18}`, size optional).
3. Write their names and captions in `factory/captions.json`.
4. `npm run factory:variants`

`factory:review` works whether or not `npm run dev` is already running.

Every variant is either losable **and** fair, or labeled a breather:

- **easy / medium / hard** set how often random tapping may win (`challenges` in `factory/config.json`), while a
  bot that pays attention has to win nearly always and three stars has to be possible.
- **breather** is for pictures with too few foods to ever block a goat. They can't be lost, so they only fill
  breather slots.

Approving approves the picture. The curve picks which of its variants ships.

`npm run factory:variants -- --all` scores the entire corpus into the ignored cache. It's an overnight sort of job.
`factory/decisions.json` is the curation record. Commit it.

## Where things are

| Path | What |
|---|---|
| `src/sim/` | The rules. Pure and deterministic: no DOM, timers or `Math.random` |
| `src/gen/`, `src/bot/` | Roster generator, validator, greedy and noisy bots |
| `src/render/` | Canvas board. Reads state, never writes it |
| `src/ui/` | DOM screens and panels |
| `tools/factory/` | Tracing, scoring, curve assembly, review server |
| `factory/` | The factory's data |

## Credits

Emoji are [Twemoji](https://github.com/jdecked/twemoji) v17.0.3 (CC-BY 4.0). Traced level pictures are modified
Twemoji graphics. The display font is Chango (OFL 1.1). Sound effects use ZzFX (MIT).
