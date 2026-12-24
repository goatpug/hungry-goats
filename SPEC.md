# 🐐 Hungry Goats — Game Design Spec

> **For the implementing Claude:** This is the full design for an original casual puzzle game. Read the whole thing before writing code. Section 15 has the recommended architecture and section 17 has the build order. If a rule in here is ambiguous, pick the reading that keeps the simulation deterministic and say in your summary which reading you picked. Use only original art, names, levels and audio (emoji and permissively licensed fonts are fine). Don't copy any existing game's assets or levels.

---

## 1. Pitch

A picture made of food emoji sits in a paddock. Hungry goats walk laps along the fence around it. Each goat **craves one food** and has a **belly counter**. As a goat walks past a row or column, it chomps the **outermost** piece of food in that line, but only if it's the food it wants. A goat that hits 0 is full: it burps and wanders off to nap. A goat that finishes its lap still hungry goes back to the **pen**, and the pen is small.

The goats you need first (the ones that eat the outside of the picture) tend to be at the **back** of the line. If you send too many goats that can't eat anything yet, the pen overflows and you lose.

Tone: cozy, silly, a little unhinged. Goats eating a wedding cake that is somehow also a strawberry. Goats named Baaarbara.

---

## 2. Glossary (theme ↔ mechanic)

| Theme term | Mechanic | Notes |
|---|---|---|
| **Snack** / picture | The pixel grid | W×H cells. Each cell holds one food emoji, or nothing. |
| **Food** | Pixel color | Each food = one "color". Tile tint + emoji shape both carry identity. |
| **Fence path** | The track | A loop of stations around the grid's outside edge. |
| **Goat** | The bobbin | Has a `food` and an `appetite` (counter shown on the goat). |
| **Belly / appetite** | Capacity | Goes down 1 per bite. At 0 the goat leaves. |
| **Lanes** / **the line** | The queue | 2–4 FIFO lanes. Only the goat at the front of a lane can be sent. |
| **Pen** | The tray | P slots (default 5) where hungry goats wait after a lap. |
| **Nap Meadow** | Decoration | Full goats pile up here asleep. Shows progress. |
| **Buddy goats** | Bound bobbins | 2–3 goats yoked together. They move, return and leave as one unit. |
| **Hay bales** | Boosters | Limited-use helpers. |

---

## 3. Core loop

1. The level starts. The picture is full, the track and pen are empty, and the lanes are full of goats.
2. The player taps the **front goat of a lane** (or any goat in the pen) to send it onto the track.
3. The goat walks **exactly one lap**, clockwise, chomping matching food as it goes.
4. If its appetite hits **0** at any point, it leaves the track at once (burp → Nap Meadow) and frees its track slot.
5. If it finishes the lap still hungry, it goes to the **pen**. If the pen has no room, **you lose.**
6. Eat every edible cell to **win**.

The player is always deciding: *who do I send now, given what's exposed, what's coming up in the lanes, and how full the pen is?*

---

## 4. Board & track geometry (authoritative rules)

### 4.1 Grid
- `W` columns × `H` rows. Cell `(c, r)` with `r = 0` at the top.
- Cell contents:
  - `empty`: nothing there. Either it was eaten, or it's a transparent cell in the level art.
  - `food(f)`: edible by goats that crave `f`.
  - `wrapped(f)`: takes 2 bites from `f`-goats (§9.3).
  - `can`: tin can, edible only by Junkyard Goats (§9.4).
  - `rock`: never eaten and blocks line of sight forever (§9.5).
- Recommended grid sizes are 8×8 (tutorial) up to 20×24. Beyond about 20 columns the emoji get too small on a phone.

### 4.2 Track stations
The track is an ordered loop of **stations**. Moving clockwise and starting from the **gate** (bottom-right corner):

| Segment | Stations | Goat looks… | Line scanned (first cell to last) |
|---|---|---|---|
| Bottom side, going **left** | `B(c)` for `c = W-1 … 0` | north ↑ | column `c`, cells `r = H-1, …, 0` |
| Corner BL | 1 station | (nothing) | — |
| Left side, going **up** | `L(r)` for `r = H-1 … 0` | east → | row `r`, cells `c = 0, 1, …, W-1` |
| Corner TL | 1 station | (nothing) | — |
| Top side, going **right** | `T(c)` for `c = 0 … W-1` | south ↓ | column `c`, cells `r = 0, 1, …, H-1` |
| Corner TR | 1 station | (nothing) | — |
| Right side, going **down** | `R(r)` for `r = 0 … H-1` | west ← | row `r`, cells `c = W-1, …, 0` |
| Corner BR = **Gate** | 1 station | (nothing) | — |

**Lap length** = `2W + 2H + 4` stations. A goat enters on the station after the gate (`B(W-1)`) and its lap is complete when it arrives back at the gate.

**Why the gate is bottom-right:** every goat's first stretch is the bottom edge, so the picture gets eaten from the **bottom up**, which feels more natural than left-to-right. This also sets up the core tension. The bottom row is exposed first, so the goats that eat bottom-edge foods are the ones you want early, and the generator (§13.3) uses that.

> Levels may set `"direction": "ccw"` to reverse the loop. Implement it by mirroring the station list horizontally, which puts the gate at the **bottom-left** corner so the first stretch is still the bottom edge, now going right. Default is `cw`. Clockwise is a deliberate choice: most games in this genre go counter-clockwise, and this one doesn't.

### 4.3 The bite rule
When a goat **arrives** at a side station:
1. Walk the scanned line from its first cell and skip `empty` cells.
2. Stop at the **first non-empty cell**. Call it the *exposed cell* for that line.
3. If the exposed cell is edible by this goat (`food(f)` or `wrapped(f)` with `f == goat.food`, or `can` for a Junkyard Goat) **and** `goat.appetite > 0`, then take **one bite**:
   - `food(f)` → `empty`
   - `wrapped(f)` → `food(f)` (the wrapper comes off)
   - `can` → `empty`
   - `goat.appetite -= 1`
4. Otherwise nothing happens. A goat **cannot reach past** a mismatched food, a rock, or anything else.

**One bite per station per goat**, max. Corners never bite.

### 4.4 Movement & time
- The simulation runs on a **fixed tick**. Every goat on the track advances exactly **1 station per tick**. Default tick is **70 ms** (about 14 stations/sec), so a lap of a 16×16 board (68 stations) takes about 4.8 s. A speed setting scales this.
- Because every goat moves in lockstep, the spacing between goats never changes.
- **Tick order** (fixed, so the sim stays deterministic):
  1. Apply queued player actions in the order received (they become pending entries; see §4.5).
  2. Move every goat 1 station forward.
  3. **Lap completion:** goats that just arrived at the gate having done a full lap leave the track and go to the pen, or the game is lost (§7). Process groups as units.
  4. **Bites:** process goats in order of *lap progress, highest first*, so the leading goat bites first. A bite changes the board immediately, so a goat later in the same tick can see a newly exposed cell.
  5. **Full check:** any goat (or group whose members are all full) with appetite 0 leaves the track.
  6. **Extinction check** (§8.2).
  7. **Entry:** if the station after the gate is free and the track has room, move the oldest pending entry onto it. Groups enter one member per tick (§9.1).
  8. **Win check**, then the **rush check** (§8.4).
- The renderer interpolates between ticks so motion looks smooth.

### 4.5 Sending goats
- **Track capacity** `trackCap` (default 5) caps the number of goats on the track **plus pending entries**. A Buddy group of k counts as k.
- Tapping a sendable goat:
  - If there's room, the goat becomes a **pending entry** right away: it leaves its lane or pen slot and appears at the gate. It enters the track on the next tick with a free entry station, usually the very next tick.
  - If there's no room, the goat does a little head-shake and nothing happens. No penalty.
- Sending from the pen frees that pen slot immediately.

---

## 5. Goats

```ts
type Goat = {
  id: string;
  name: string;          // flavor only: "Baaarbara", "Sir Chews-a-Lot", "Gary"
  food: FoodId;          // or "can" for Junkyard Goats
  appetite: number;      // 1..30
  kind: "normal" | "junkyard";
  groupId?: string;      // Buddy goats share this
  mystery?: boolean;     // food hidden until revealed (§9.2)
  stubborn?: number;     // sends remaining until untied (§9.6)
};
```

- **Display:** goat body (🐐, flipped so it faces its direction of travel), a thought bubble with its food emoji, and a big readable **appetite number** on a badge.
- **Full:** a "*burp*" bubble, a tiny 💤, and it trots off to the Nap Meadow.
- **Long-press or hover** a goat to show its name. Pure delight, no gameplay effect.
- Name pool: at least 40 goat puns and normal human names (Gertrude, Kevin, Baaarbara, Goatrick Swayze, Chewbacca, Linda, Vincent van Goat, Sir Chews-a-Lot…). Pick them with a seeded RNG per goat.

---

## 6. Lanes (the queue)

- `lanes` = 2–4 FIFO columns under the board.
- Only the **front** goat of each lane can be tapped (except with the Whistle booster, §10).
- Each lane shows the front goat large, the next 2 smaller and faded, and a `+N` counter for the rest. Showing the next couple matters for planning.
- An empty lane shows grass.

---

## 7. The pen & losing

- `penSlots` = P (default 5, range 3–7).
- A goat in the pen keeps its remaining appetite and shows it. Tap to resend (subject to track capacity).
- Buddy groups in the pen take **one slot per member, including full members** (they're tied together). They're drawn with a rope between them. Tapping any member sends the whole group.
- **Lose condition, "Pen Overflow!":** a goat or group completes its lap with appetite left and the free pen slots are fewer than its size.
  - On loss, if the player owns an **Extra Pen Slot** booster, offer it right there: "Add a slot and keep going?" If they accept, add the slot, put the goat in it, and continue.
  - Otherwise show the Lose screen: goats spilling over the fence, one of them headbutting a post. Flavor line: *"The pen is overflowing. Gary is headbutting the fence. Gary has always been like this."*
- **Stall loss (safety net):** if the track and lanes are empty, every remaining goat is in the pen, and simulating each pen goat's lap on the current board gives 0 bites for all of them, the level is unwinnable. Declare a loss ("The goats are confused and have started eating each other's hair"). With correctly generated levels this should almost never happen. Log it in dev builds, because it means a level bug.

---

## 8. Winning & surplus

### 8.1 Win
When no `food`, `wrapped` or `can` cells remain (rocks don't count), the level is won. All remaining goats become instantly satisfied. Play the celebration (§14.4).

### 8.2 Extinction rule
If **no cells of food `f` remain** (counting wrapped), every goat craving `f`, wherever it is (lane, pen, track, pending), becomes satisfied and leaves. Same for Junkyard Goats once no cans remain. This:
- lets level budgets have slack (total appetite ≥ cells),
- makes boosters like Hay Bomb safe (they remove cells without spending appetite),
- prevents useless hungry goats from clogging the pen.

Lane goats that leave this way do a little hop and vanish, and the lane shifts forward. When removing a lane goat shifts the lane, the next goat becomes the front (and may reveal, if it's a mystery goat).

### 8.3 Budget invariant
For every food `f`: `sum(appetite of f-goats) ≥ cells(f) + wrappedCells(f)`, where wrapped cells count twice in total. Same for cans and Junkyard Goats. The generator defaults to **exact** equality, which is the tightest and most interesting. Hand-authored levels may add slack. The level validator must enforce this.

### 8.4 The rush (the zoomy finish)
When the goats not yet full (lanes, pen, pending and track together) number **at most `trackCap`**:
- Everybody still waiting is revealed, untied and boards at once.
- Laps don't end: a goat reaching the gate keeps going. Nobody can reach the pen, so **a rush can't be lost**.
- Player actions are refused, hay bales included.
- The goats wait a beat (0.6 s), then the renderer runs the clock at **1.6×** (1.2× with reduced motion), about 23 stations a second. The tick rules don't change.
- The board glows, every goat bleats, and a sign over the empty lanes says "Last goats! Everybody on!"

Levels with fewer than `2 × trackCap` goats never rush, because they would do little else. That covers the first three.

---

## 9. Special mechanics

Introduce each one with a one-screen tutorial card the first time it appears, with a cartoon and two sentences, max.

### 9.1 🪢 Buddy goats (bound bobbins)
- 2–3 goats yoked together, each with its own food and appetite. They take consecutive stations.
- Sent as a unit; counts as k toward track capacity. They enter one member per tick, front member first.
- Each member bites on its own as it passes stations.
- A full member stays yoked: it's dragged along asleep, still takes its station, and no longer bites.
- The group leaves only when **all** members are full.
- The group's lap completes when its **last** member arrives at the gate, so every member passes every station once.
- Returning to the pen needs k free slots, or you lose.
- In lanes they take k consecutive positions in one lane, and the whole group must reach the front.

### 9.2 📦 Mystery goats
- The goat is hidden in a cardboard box with "?" on it. Its food is unknown until it becomes the **front** of its lane, at which point the box pops open with a *boing*.
- Appetite is hidden too.

### 9.3 🎁 Wrapped snacks
- A cell drawn with a foil or gift-wrap overlay. The first matching bite removes the wrapper, and the second eats it. Each costs 1 appetite.
- The wrapper might come off from one side and the food get eaten from another. That's fine; it's just cell state.

### 9.4 🥫 Tin cans & Junkyard Goats
- A `can` cell blocks normal goats exactly like mismatched food does.
- **Junkyard Goats** (goat with a little trash-can hat, food shown as 🥫) eat **only** cans.
- Joke: they're the only goats doing what goats are famous for.

### 9.5 🪨 Rocks
- Permanent. Never eaten, never block the win, always block line of sight.
- Used for level shape. They create "shadow" cells you can only reach from certain sides.
- The validator must reject any edible cell that is unreachable from all four sides past rocks. In practice: every edible cell needs at least one direction with no rock between it and the edge.

### 9.6 🔒 Stubborn goats
- A goat tied to a post with a counter, e.g. 🔒3. It can't be sent until **3 other goats** have been sent from anywhere (pen resends count). The counter ticks down on each send.
- Only matters while it's at the front of a lane. It blocks everyone behind it, which is the point.

### 9.7 🔐 Locked pen slots
- A level may start with some pen slots locked (drawn with a padlock). They unlock when a certain percentage of the picture has been eaten (e.g., 50%), or right away with the Extra Pen Slot booster.

---

## 10. Hay bales (boosters)

| Booster | Effect | Notes |
|---|---|---|
| 🧺 **Extra Pen Slot** | +1 pen slot for the rest of the level. | Also offered at the moment of loss (§7). |
| 📯 **Shepherd's Whistle** | Next tap can send **any** goat from **any** position in a lane. | Then the lane closes the gap. Ignores Stubborn. |
| 💥 **Hay Bomb** | Tap a cell: clears a 3×3 area (food, wrapped and cans; not rocks). | Surplus is handled by extinction (§8.2). |

- Economy: start with 2 of each. Earn 1 random booster the first time you 3-star a level. **No monetization, no lives, no timers, no ads.** This is a cozy game.
- **Top-ups:** while the player has fewer of any hay bale than they started with, every 120 bites earns one back, the emptiest kind first. Bites count in lost levels too, and carry over between levels. Top-ups stop at the starting stock, so there's nothing to farm.
- Using any booster caps the level at 2★.

---

## 11. Stars

- ★ — won.
- ★★ — won without boosters.
- ★★★ — won without boosters **and** pen peak occupancy ≤ `P − 2`.

Show the pen-peak stat on the win screen ("Peak pen chaos: 3/5").

---

## 12. Foods (palette)

Every food has an emoji, a tile tint and a short name. The **tint is the pixel color** that makes the picture readable. The emoji sits on the tile and gives a second, shape-based cue (good for colorblind players).

| id | Emoji | Tile tint | Name |
|---|---|---|---|
| `red` | 🍓 | `#E5484D` | Strawberry |
| `orange` | 🥕 | `#F76B15` | Carrot |
| `yellow` | 🍋 | `#FFD60A` | Lemon |
| `lime` | 🍏 | `#8BD450` | Green Apple |
| `green` | 🥦 | `#2F9E44` | Broccoli |
| `blue` | 🫐 | `#3E63DD` | Blueberry |
| `purple` | 🍇 | `#8E4EC6` | Grapes |
| `pink` | 🍑 | `#F38BB5` | Peach |
| `brown` | 🍫 | `#7A4A2A` | Chocolate |
| `tan` | 🍞 | `#D9A866` | Bread |
| `white` | 🍙 | `#F4F1EA` | Rice Ball |
| `black` | 🫒 | `#2B2B2B` | Olive |

- Tune the tints so neighboring entries are distinguishable in light and dark themes. Keep the table in one `foods.ts` registry.
- **Emoji rendering:** emoji look different on every OS. Bundle an open emoji set so every player sees the same art. Recommended: **Twemoji SVGs** (graphics CC-BY 4.0; add attribution on the credits screen) or **Noto Emoji** (OFL). Pre-render each needed emoji to an offscreen canvas or atlas at load.
- **Colorblind mode** (setting): draw a small corner glyph per food (●▲■◆★…) and boost tint contrast.

---

## 13. Levels

### 13.1 File format
Levels are JSON files in `src/levels/`. The `grid` uses one character per cell:

| Char | Meaning |
|---|---|
| `.` | transparent / empty from the start |
| `A`–`Z` | food, mapped through `legend` |
| `a`–`z` | **wrapped** version of the matching uppercase food |
| `%` | tin can |
| `#` | rock |

```jsonc
{
  "id": "001-green-heart",
  "name": "A Heart, Briefly",
  "flavor": "Someone made a heart out of green apples. The goats are touched. Then they eat it.",
  "grid": [
    ".AA...AA.",
    "AAAA.AAAA",
    "AAAAAAAAA",
    "AAAAAAAAA",
    ".AAAAAAA.",
    "..AAAAA..",
    "...AAA...",
    "....A...."
  ],
  "legend": { "A": "lime" },
  "penSlots": 5,
  "lockedPenSlots": 0,
  "trackCap": 4,
  "direction": "cw",
  "tickMs": 70,

  // EITHER hand-authored lanes (front of lane = index 0)…
  "lanes": [
    [ { "food": "lime", "appetite": 10 }, { "food": "lime", "appetite": 8 } ],
    [ { "food": "lime", "appetite": 10 }, { "food": "lime", "appetite": 8 } ],
    [ { "food": "lime", "appetite": 10 } ]
  ],

  // …OR a generator block (§13.3); the build step bakes it into "lanes".
  "generator": null
}
```

Optional goat fields in hand-authored lanes: `"group": "g1"` (consecutive goats in one lane with the same group are yoked), `"mystery": true`, `"stubborn": 3`, `"kind": "junkyard"` (food then must be `"can"`).

The heart example has 46 lime cells, and the goats total 10+8+10+8+10 = 46 ✔.

### 13.2 Second example (shows blocking)
```
...GGGG...
..GGGGGG..
.RRRGGRRR.
RRYRRRRYRR
RRRRRYRRRR
RYRRRRRRYR
.RRRYRRRR.
..RRRRYR..
...RRRR...
....RR....
```
Legend: `G` green 🥦 (leaves), `R` red 🍓, `Y` yellow 🍋 (seeds; yes, the strawberry seeds are lemons, don't worry about it). The lemons are buried, so lemon goats sent early come home empty.

### 13.3 Generator
Hand-drawing every goat roster gets tedious, so most levels should use a generator that **bakes** the roster at build time. The game ships with the baked rosters, so no generation happens at runtime and players get the same level every time.

```jsonc
"generator": {
  "seed": 1234,
  "lanes": 3,
  "capacities": [3, 4, 5, 6, 8, 10, 12, 15],
  "inversion": 0.6,     // 0 = easy (outer foods first), 1 = brutal (outer foods last)
  "noise": 0.15,
  "groups": { "count": 2, "size": 2 },
  "mystery": 2,
  "stubborn": [ { "sends": 3 } ],
  "slack": 0            // extra appetite per food (default 0 = exact)
}
```

Algorithm:
1. **Exposure depth.** For each edible cell, the depth in a direction is the number of non-empty cells between it and the edge that way (∞ if a rock is in the way). The cell's `depth` is the minimum over the 4 directions. Wrapped cells count as 2 when they sit in front of others. This approximates the order cells get eaten in.
2. **Chunk into goats.** For each food, sort its cells by depth and walk the list, cutting chunks with sizes drawn (seeded) from `capacities`. Merge the remainder into the last chunk, or make a small goat. Each chunk becomes a goat with `appetite = chunk size` (+ wrapped extra bites) and `score = mean depth of its chunk`.
3. **Order.** `key = lerp(score, maxScore − score, inversion) + noise · rand()`. Sort by key ascending, so low keys are needed earlier and end up nearer the front.
4. **Deal** into lanes by drawing from the ordered list (round-robin with seeded jitter), so each lane holds roughly ascending keys.
5. **Specials.** Yoke pairs of adjacent goats in a lane into groups, mark mystery goats, place stubborn goats.
6. **Validate with the bot** (§13.4). If the bot can't win at `penSlots`, reseed (up to N tries) and then fail the build loudly. If the bot wins with peak pen ≤ 1 on a level meant to be hard, warn that it's too easy.

### 13.4 Bot & validator (tools/)
- `validateLevel(level)` checks: grid is rectangular, legend is complete, budget invariant (§8.3), reachability (§9.5), group members are contiguous in one lane, appetites are in range.
- **Greedy bot v1:** at every tick where the track has room, look at every sendable goat (lane fronts and pen goats). For each, **clone the full sim state** (it's pure, so this is cheap) and simulate until that goat finishes or is full. Score = bites − 10 × (it would come back to a full pen). Send the best goat if its score > 0. Otherwise wait, unless waiting won't change anything (track empty), in which case send the lowest-risk goat.
- **Bot v2 (stretch):** beam search or Monte Carlo rollouts over send decisions, to measure difficulty better.
- **Difficulty report** per level: win/loss, peak pen, number of "wasted" sends (0 bites), total ticks. Print it as a table in `npm run levels:check`.
- PNG and emoji tracing live in the Level Factory (§13.6).

### 13.5 Hand-drawn level list (first 24)
The flavor is half the fun. Every level gets a dumb name and a one-line caption on the win screen.

These are the **hand-drawn** set. In the full game, levels 1–6 stay at the very start as the tutorial run. The rest get spread through the sequence as mechanic intros, "Hard Level!" spikes and milestones, with traced-emoji levels filling the gaps (§13.6). The numbers below are their order within the hand-drawn set, not their final positions.

| # | Name | Size | Foods | New thing | Win caption |
|---|---|---|---|---|---|
| 1 | A Heart, Briefly 💚 | 9×8 | 1 | Basics, no pen pressure | "Love is fleeting. Apples, more so." |
| 2 | Strawberry (Lemon-Seeded) | 10×10 | 3 | Blocking / outside-in | "Botanists are concerned." |
| 3 | Traffic Light | 6×14 | 3 | Lanes matter | "The goats ran the light." |
| 4 | Sunny Side Up | 12×12 | 2 | Pen pressure intro (P=4) | "Breakfast is ruined. Goats are thriving." |
| 5 | Watermelon Wedge | 14×10 | 4 | Higher inversion | "Seeds spat with great force." |
| 6 | Rainbow | 16×9 | 7 | Many foods | "The goats tasted the rainbow. Legally distinct." |
| 7 | Mushroom | 12×12 | 4 | 🪢 Buddy goats | "They were roommates." |
| 8 | Cupcake | 12×14 | 5 | Buddies + tighter track | "Happy birthday to nobody." |
| 9 | Sushi Roll | 14×14 | 5 | 📦 Mystery goats | "Raw. Like the goats' emotions." |
| 10 | The Burger | 16×14 | 6 | Mixed | "Hold the goats." |
| 11 | Ice Cream Cone | 10×18 | 5 | 🎁 Wrapped snacks | "Brain freeze. Goat freeze." |
| 12 | Pizza Slice | 16×16 | 6 | Wrapped + buddies | "No pineapple. The goats checked." |
| 13 | A Smaller Goat | 14×14 | 5 | (meta: picture of a goat) | "The goats ate a goat. Don't think about it." |
| 14 | Picnic Blanket | 16×16 | 4 | 🥫 Cans & Junkyard Goats | "Someone littered. The goats handled it." |
| 15 | Taco Tuesday | 16×12 | 6 | Cans + mystery | "It was Wednesday." |
| 16 | Bento Box | 18×14 | 7 | 🪨 Rocks | "Rocks: uneaten. Pride: intact." |
| 17 | Donut | 16×16 | 4 | Rocks in the center (the hole) | "They ate around the hole. Respect." |
| 18 | Lighthouse of Cheese | 10×20 | 5 | 🔒 Stubborn goats | "Ships are now crashing. Delicious." |
| 19 | Wedding Cake | 16×20 | 6 | Everything so far | "The bride is furious." |
| 20 | Fruit Basket | 18×18 | 9 | 🔐 Locked pen slots | "The basket was also eaten." |
| 21 | Spaghetti | 20×16 | 5 | CCW track | "The goats went the other way. For drama." |
| 22 | The Moon (Cheese) | 18×18 | 4 | High inversion, P=4 | "Science was wrong. It was cheese." |
| 23 | Thanksgiving | 20×20 | 10 | Gauntlet | "Grandma is crying. The goats are not." |
| 24 | Portrait of the Shepherd | 20×24 | 8 | Finale | "The shepherd has been eaten (the picture, the picture)." |

Draw pictures that actually read as the named thing. Readability of the art matters more than hitting the exact sizes above.

### 13.6 🏭 Level Factory (how we get to hundreds of levels)

**The idea.** In this genre the picture is the expensive part. The goat roster can be generated (§13.3), and bots can playtest. So the factory mass-produces pictures, makes many roster variants of each, has the bot score them, lets a human approve the good ones, and slots them into a sawtooth difficulty curve.

**Content mix and target**
- **v1 target: about 200 levels.** Roughly 40 hand-drawn (the 24 above plus about 16 more spikes and milestones, drawn later) and about 160 traced from emoji.
- **Hand-drawn** levels go wherever personality matters most: the tutorial run, mechanic intros, every "Hard Level!" spike, and every milestone (every 25th level).
- **Traced emoji** levels make up the bulk. These are pictures made by shrinking a single big emoji (😍, 🦄, 📧, 🍔…) down to a small grid and recoloring every pixel with the nearest food. The goats eat a giant envelope made of olives and rice balls. This is correct and good.

#### 13.6.1 Picture sources
| Source | Where | Notes |
|---|---|---|
| **A. Hand-drawn** | `factory/hand/*.json` | ASCII grids like §13.1, written by Claude or Sharon. No tracing, so the art is exact. |
| **B. Traced emoji** | the bundled emoji set | The main volume source. Use the same open emoji set the game renders with (§12): the maintained **Twemoji** fork (`jdecked/twemoji`). Pin an exact version and check its license file when installing. The graphics are CC-BY 4.0. |
| **C. PNG folder** | `factory/png/*.png` | Sharon's own pixel art or CC0 art. Uses the same tracing pipeline as B. This replaces the standalone `png2level` tool in §13.4. |

**Emoji selection**
- Start from the full emoji list, then drop skin-tone and gender duplicates (keep one base version of each), keycaps, letters and symbols (🅰️ 🔤 ↗️ and the like), and anything in `factory/denylist.json`.
- **Default denylist:** national and regional flags, and religious symbols. Goats eating those is a bad look. 🍆 and 🖕 are Sharon's call 😏
- Food emoji are allowed **and encouraged** (goats eating a 🍔 made of strawberries and broccoli is the energy we want).

#### 13.6.2 Tracing pipeline (`npm run factory:trace`)
For each source picture and each candidate grid size in `[12, 14, 16, 18, 20]`:
1. **Rasterize** the SVG with `@resvg/resvg-js` (Node, no browser needed) at `32 × gridSize` px.
2. **Downsample** to the grid. For each cell, compute alpha coverage and the alpha-weighted average color in linear RGB. A cell is **filled** if coverage ≥ 0.5, otherwise it's `.`.
3. **Quantize.** Convert each filled cell's color to **OKLab** and map it to the nearest food tint (§12) by OKLab distance.
4. **Limit foods.** If the picture uses more foods than `maxFoods` (set by its difficulty band, roughly 3 early and up to 8 late), repeatedly merge the food with the fewest cells into its nearest used neighbor.
5. **Cleanup (careful).** A single-cell island whose 8 neighbors are all a different food gets recolored to its majority neighbor, **but only** if that barely hurts fidelity (step 6). Eyes on small faces are often single cells, and they matter.
6. **Readability metrics**, stored with the picture:
   - `coverage`: filled cells ÷ total. Reject below 0.25 (too sparse, mostly fence).
   - `fidelity`: mean OKLab distance between the quantized grid (drawn in food tints) and the downsampled original. Lower is better.
   - `speckle`: fraction of cells in single-cell islands after cleanup.
   - `foods`: number of distinct foods used.
   - A combined `readability` score from these.
7. Keep the **best one or two grid sizes** per picture, auto-reject anything below the readability threshold, and write `factory/pictures/<id>.json`.

Traced levels contain no rocks, so §9.5 reachability is always satisfied.

#### 13.6.3 Variants and bot scoring (`npm run factory:variants`)
For each kept picture, **hand-drawn ones included**, generate about 12 roster variants by sweeping the generator settings (§13.3): seed × `inversion` × `penSlots` × `lanes` × `trackCap` × allowed mechanics.

Each variant is scored by the bot:
- **Greedy bot (§13.4) must win.** This is a hard requirement: no unwinnable levels, ever.
- A **noisy bot** plays K = 50 times. It picks among candidate sends with softmax over their greedy scores, temperature τ, which roughly approximates an imperfect human. Record its `winRate`, mean `peakPen / penSlots`, and mean `wastedSends / totalSends`.
- **Difficulty** (0–100): `100 × (0.60·(1 − winRate) + 0.25·peakPenRatio + 0.15·wastedRatio)`. The weights live in `factory/config.json`.
- **Calibration:** these weights are a guess. The review page (§13.6.4) lets Sharon rate levels she has played (felt difficulty 1–5). After about 20 ratings, refit the weights so the score tracks how hard levels actually feel. Redo this whenever the curve feels off.

Performance: the sim must be fast headless. Target at least 50 full bot playthroughs per second per core on a 16×16 board, and run the batch across cores with `worker_threads`. A batch of about 1,000 pictures × 12 variants × 51 runs should finish overnight at worst.

Everything is **deterministic and cached by content hash** (source, settings, code version), so a rerun only redoes what changed.

#### 13.6.4 Review page (`npm run factory:review`)
A dev-only page (served by the Vite dev server and never shipped) that shows the candidates as a contact sheet:
- Each card shows the original emoji, the traced level drawn with real food emoji tiles, the grid size, foods, all metrics, the difficulty score, and the suggested name and caption (editable inline).
- Buttons: **Approve** · **Reject** · **Reroll** (new seed) · **Size ±** · **▶ Play** (opens it in the real game) · **Rate difficulty 1–5** (after playing).
- Keyboard first, for speed: `A` approve, `X` reject, `Space` next, `P` play, `1`–`5` rate. The goal is about 5 seconds per card. Human review is the bottleneck of the factory, so make it fast and fun.
- Decisions are saved through a tiny dev-server endpoint to `factory/decisions.json`. Commit that file, since it's the curation record.
- Filters: by status, category, difficulty band, and size.

#### 13.6.5 Names and captions
Every level needs a dumb name and a win caption. **No generic templates in shipped levels.** Claude writes them in batches into `factory/captions.json`, keyed by emoji codepoint (or picture id), using the emoji's CLDR name as the starting point. Sharon approves or edits them on the review page. Examples:

| Picture | Name | Caption |
|---|---|---|
| 📧 | You've Got Goats | "The goats ate your email. It was spam anyway." |
| 🦄 | Unicorn, Formerly | "Magic tastes like blueberries, apparently." |
| 😍 | Love at First Bite | "The face was in love. The goats were hungry. Nobody won." |
| 🍔 | Burger Made of Fruit | "A burger made of fruit, eaten by goats. Nature is healing." |
| 🧻 | Toilet Paper | "The goats have no comment." |

If a caption is missing, `factory:assemble` uses a placeholder ("The goats ate the {name}.") and **prints a warning listing every placeholder**. It should block a release build, not a dev build.

#### 13.6.6 Assembly and the difficulty curve (`npm run factory:assemble`)
Builds `src/levels/order.json` from the approved pool, using a curve template in `factory/curve.json`:

- **Sawtooth, 10-level cycle.** Bands by position in the cycle:
  `[easy, easy, medium, easy, medium, medium, easy, medium, HARD, breather]`.
  The base difficulty rises a little each cycle, so "easy" in cycle 15 is harder than "easy" in cycle 1.
- **HARD slots** (position 9 of each cycle) get a "Hard Level!" banner. Use a hand-drawn level when one is available, otherwise the hardest approved traced variant in band.
- **Milestones** (every 25th level) are always hand-drawn and get a bigger win celebration.
- **Mechanic intros** are hand-drawn, easy, and come with their tutorial card (§9). For the next 5 levels after an intro, that mechanic appears only at low difficulty. No mechanic shows up before its intro.
- **Variety rules:**
  - Each picture is used at most once (it can come back only at a very different size, 100+ levels later).
  - At most 2 levels in a row from the same emoji category (no 6 animals in a row).
  - Don't put back-to-back levels whose dominant food is the same.
  - Early levels prefer smaller grids.
- Slotting is a constraint-satisfaction pass: greedy fill with backtracking is fine. If a slot can't be filled, print it as a gap ("need 3 more medium levels for cycle 12") so we know what to approve or draw next.

**Output and ids**
- Baked levels go to `src/levels/packs/pack-NN.json` in packs of 50, lazy-loaded with dynamic `import()` so the initial bundle stays small.
- Ids are stable: `h-wedding-cake` for hand-drawn, `t-1f4e7-s16-v3` for traced (codepoint, size, variant).
- **Progress is keyed by level id, not position.** Store the set of completed ids and their stars. The unlocked level is the first one in `order.json` that is neither completed nor skipped. That way reordering or inserting levels later never wipes anyone's progress.

#### 13.6.7 Factory module layout
```
factory/
  config.json       # difficulty weights, thresholds, sizes, variants per picture
  curve.json        # sawtooth template, milestone & intro positions
  denylist.json
  captions.json
  decisions.json    # approve/reject/ratings: the curation record (committed)
  hand/             # hand-drawn pictures
  png/              # PNG source pictures
  pictures/         # traced output (generated, gitignored)
  cache/            # (gitignored)
tools/factory/
  trace.ts  variants.ts  assemble.ts  review-server.ts
src/factory-review/ # dev-only review page
```

---

## 14. Screens, UI & feel

### 14.1 Layout, portrait phone first (reference 390×844)
```
┌──────────────────────────────┐
│ ‹  Lv 7 Mushroom   ▓▓▓░ 63%  ⏸│  ← HUD: back, name, "snack left" bar, pause
│ 💤🐐🐐🐐  Nap Meadow           │  ← full goats pile up here (thin strip)
│ ┌──────────────────────────┐ │
│ │ ░ fence path w/ goats ░  │ │
│ │ ░ ┌──────────────────┐ ░ │ │
│ │ ░ │  food-emoji      │ ░ │ │  ← board + track ring
│ │ ░ │  picture         │ ░ │ │
│ │ ░ └──────────────────┘ ░ │ │
│ │                    gate▣ │ │
│ └──────────────────────────┘ │
│ PEN  [🐐5][🐐3][  ][  ][🔐]  │  ← pen slots
│ ┌────────┬────────┬────────┐ │
│ │ 🐐🍓12 │ 🐐🥦8  │ 📦?    │ │  ← lane fronts (big, tappable)
│ │ 🐐🍋5  │ 🐐🍓10 │ 🐐🍇6  │ │  ← next (smaller, faded)
│ │ +7     │ +6     │ +8     │ │
│ └────────┴────────┴────────┘ │
│ 🧺×2   📯×2   💥×1           │  ← boosters
└──────────────────────────────┘
```
- Landscape or desktop: board on the left, pen + lanes + boosters stacked on the right.
- Tap targets are at least 44×44 px. No horizontal scroll. 16 px side gutters.
- Board cell size = whatever fits. The board + track ring scales to the available width; keep the emoji crisp by drawing from the pre-rendered atlas at device pixel ratio.

### 14.2 Screens
1. **Title:** a goat slowly eating a 🍩 logo. "Tap to munch."
2. **Level select:** a winding pasture path of level nodes with stars. Locked levels show a sleeping goat.
3. **Gameplay** (above). Pause menu: resume, restart, settings, quit.
4. **Win:** stars pop in, the last goat burps, caption, "Peak pen chaos" stat, Next / Replay.
5. **Lose:** the pen spills over, flavor line, Retry (one tap, no friction).
   - **Skip picture**, here and in the pause menu, opens the next level. It shows only on unbeaten levels with one after them. A skipped level stays open on the map, marked "Skipped", until it's beaten.
6. **Settings:** sound, music, game speed (0.75× / 1× / 1.5×), colorblind mode, reduced motion, reset progress (with confirmation).
7. **Credits:** includes the emoji set attribution.

### 14.3 Input
- Tap/click to send. Long-press/hover for the goat's name.
- Keyboard (desktop): `1`–`4` send lane fronts, `Q W E R T Y U` send pen slots 1–7, `Space` pause, `R` restart.

### 14.4 Juice (this is what makes it fun, so don't skip it)
- **Bite:** a quick chomp scale on the goat and a bite-mark mask on the eaten tile, which shrinks out in about 120 ms with 2–3 crumb particles in the food's tint.
- **Goat walk:** small vertical bob in sync with ticks. The goat flips to face its direction of travel. Buddy goats get a rope drawn between them that sags a little.
- **Full:** a "*burp*" bubble, a little hop, then a curved path to the Nap Meadow, where it lies down with 💤.
- **Return to pen:** the goat hops into its slot with a squash-and-stretch landing.
- **Pen nearly full** (1 slot left): slots pulse amber. On the last slot: red, and the fence wobbles.
- **Mystery reveal:** the box flaps pop open with a *boing*.
- **Win:** the remaining crumbs vanish, every napping goat wakes and does a synchronized hop, confetti made of tiny food emoji.
- **Reduced motion** turns off particles, bobbing and wobble. Keep the core state changes.

### 14.5 Audio
- Use procedural SFX via **ZzFX** (tiny, MIT), so there are no audio assets to source: send = short bleat, bite = crunch (pitch varies a bit per food), full = burp, pen return = soft thud, lose = sad "maaa", win = jingle + chorus of bleats.
- Music (optional, later): a gentle loop. Off by default if there's no good original track.
- Mute toggle always reachable. Respect the autoplay policy (start audio on first user gesture).

---

## 15. Technical architecture

### 15.1 Stack
- **Vite + TypeScript** (strict), no game engine.
- **Canvas 2D** for the board, track and goats. **DOM** for the HUD, pen, lanes, boosters and menus (easier hit targets and accessibility). The pen and lanes can be DOM even though goats animate between them and the canvas. For the hop from the gate area to the pen, a short-lived absolutely positioned DOM element is fine.
- **Vitest** for unit tests. **tsx** for running tools.
- Builds to a static site. Optional: `vite-plugin-singlefile` so it can ship as one HTML file.

### 15.2 Module layout
```
src/
  sim/            # PURE: no DOM, no timers, no Math.random
    types.ts      # Cell, Goat, Group, Station, GameState, Action, SimEvent
    foods.ts      # registry (§12)
    rng.ts        # seeded PRNG (mulberry32)
    track.ts      # station list, line-scan per station (§4.2)
    rules.ts      # bite rule, extinction, win/lose checks
    sim.ts        # createState(level), applyAction(state, a), step(state) → SimEvent[]
    clone.ts      # structuredClone-safe state for the bot
  levels/         # *.json + index.ts
  gen/            # depth.ts, generator.ts
  bot/            # greedy.ts
  render/         # canvas renderer, emoji atlas, tweens driven by SimEvents
  ui/             # DOM screens, pen, lanes, HUD, boosters
  audio/          # zzfx wrapper
  persist.ts      # localStorage, wrapped in try/catch
  main.ts
tools/
  levels-check.ts # validate + bot-run every level, print difficulty table
  bake-levels.ts  # run generators, write baked rosters
  factory/        # Level Factory tools (§13.6.7)
factory/          # Level Factory data (§13.6.7)
tests/
```

### 15.3 Simulation contract
- `step(state)` advances **one tick** and returns `SimEvent[]`, for example:
  `GoatEntered{goatId}`, `GoatMoved` (implicit, can be omitted), `Bite{goatId, cell, unwrapped?}`, `GoatFull{goatId}`, `GoatToPen{goatId, slot}`, `GoatSatisfiedByExtinction{goatId}`, `MysteryRevealed{goatId}`, `PenSlotUnlocked{slot}`, `RushStarted`, `Won`, `Lost{reason}`.
- The renderer **never** changes state. It plays animations from events and interpolates goat positions using `(tickProgress = accumulator / tickMs)`.
- The main loop uses `requestAnimationFrame` with a fixed-timestep accumulator. Clamp large frame gaps (backgrounded tab) to avoid running thousands of ticks at once, or pause automatically on `visibilitychange`.
- **Replays:** record `{tick, action}[]`. The same level + the same replay must produce the same end state. Use this in tests and attach it to bug reports (a debug key copies the replay JSON).

### 15.4 Persistence
`localStorage` key `hungry-goats:v1` → `{ stars: {levelId: n}, skipped: [levelId], boosters: {...}, baleBites: n, settings: {...} }`. Wrap every access in try/catch. The game must run fine if storage is missing or throws (private mode); it just won't remember progress. A level counts as completed if it has a stars entry, and the unlocked level is derived from `order.json` (§13.6.6), never stored as a position.

---

## 16. Acceptance tests (sim, minimum set)

1. A goat on `T(c)` eats the first non-empty cell of column `c` from the top, but only if it matches.
2. A mismatched exposed cell blocks: no bite, even if a matching cell sits behind it.
3. At most one bite per station per goat. A goat passing a column of 5 matching cells takes exactly 1 from it on the top pass (it may take more from the same column on the bottom pass).
4. Corners never bite.
5. A goat reaching appetite 0 mid-lap leaves the same tick and frees track capacity.
6. A hungry goat goes to the pen after exactly `2W+2H+4` stations.
7. Pen full + hungry goat finishes its lap → `Lost{reason:"penOverflow"}`.
8. Track capacity: sending beyond `trackCap` (counting pending) is rejected with no state change.
9. Two goats in the same tick: the leading goat bites first and the trailing goat can bite the newly exposed cell in that same tick if its station scans that line.
10. Wrapped cells need two matching bites, and each costs appetite.
11. Cans block normal goats, and Junkyard Goats eat only cans.
12. Rocks are never eaten and always block.
13. Buddy group: counts k toward track capacity, full members stay attached and don't bite, the group leaves only when all are full, the lap ends when the last member reaches the gate, and it needs k pen slots.
14. Extinction: clearing the last `f` cell satisfies every `f` goat wherever it is.
15. Mystery goats reveal exactly when they become a lane front.
16. Stubborn counter decrements on any send and blocks sending until 0.
17. Win fires when no edible cells remain, with rocks ignored.
18. Determinism: the same level + replay → identical final state hash, run twice.
19. Rush: starts when the goats left fit on the track, never fills the pen, always ends in a win.
20. Every shipped level passes `validateLevel` and the greedy bot wins it at its `penSlots`.

---

## 17. Build order (milestones)

1. **M1 Sim core.** Types, track, bite rule, step loop, pen, lose/win, extinction. Tests 1–9, 14, 17, 18 pass. Headless only.
2. **M2 Playable.** Canvas board and track, DOM pen and lanes, tap-to-send, interpolation, levels 1–4 hand-authored. Basic win/lose overlays.
3. **M3 Content pipeline.** Depth calc, generator, greedy bot, `levels:check`, bake step. Ship levels 1–10.
4. **M4 Mechanics.** Buddies, mystery, wrapped, cans/junkyard, rocks, stubborn, locked slots, each with its tutorial card. Remaining tests pass. Levels 11–24.
5. **M5 Feel.** Juice (§14.4), ZzFX audio, Nap Meadow, goat names, title, level select, settings, persistence, boosters + stars.
6. **M6 Level Factory.** Tracing, variants + noisy-bot scoring, review page, captions, curve assembly, level packs, id-keyed progress (§13.6). Hand Sharon a first review batch of about 100 traced candidates and stop there. Don't approve levels on her behalf.
7. **M7 Polish.** Colorblind mode, reduced motion, keyboard, landscape layout, performance pass (a 20×24 board at 60 fps on a mid-range phone), credits (including emoji attribution, noting that traced pictures are modified Twemoji graphics, as CC-BY asks).

At the end of each milestone: run the tests, run `levels:check`, and play at least one level by driving the browser if a browser tool is available.

---

## 18. Tuning defaults (start here, then adjust by playtesting)

| Knob | Default | Range |
|---|---|---|
| `penSlots` | 5 | 3–7 |
| `trackCap` | 5 | 3–7 |
| `lanes` | 3 | 2–4 |
| `tickMs` | 70 | 40–120 (× speed setting) |
| goat appetite | from `[3,4,5,6,8,10,12,15]` | 1–30 |
| `inversion` | 0.2 (early) → 0.8 (late) | 0–1 |
| foods per level | 1–3 early, 5–10 late | — |

---

## 19. Parking lot (not in v1; don't build unless asked)
- **Lasagna cells:** stacked foods; eating the top reveals the next layer.
- **Two-lane track** (inner and outer fence) with different speeds.
- **Daily Graze:** a daily seeded generated level.
- **In-game level editor** + share codes.
- **Speedy kids:** faster baby goats (breaks lockstep spacing, so it needs collision rules).
- **Hats.** Cosmetic goat hats unlocked by stars. (Honestly, maybe v1.1.)

---

*Made with 💚 for Sharon. The goats have been notified.*
