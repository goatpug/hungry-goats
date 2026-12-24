import { bleaterFor } from '../audio/voices';
import { bitesToBale, countBite, recordWin } from '../persist';
import type { Booster, SaveData } from '../persist';
import { BoardRenderer } from '../render/board';
import { hasRoom } from '../sim/rules';
import { reviveCost, starsFor } from '../sim/sim';
import type { Action, Level, Rejection, SimEvent } from '../sim/types';
import { Where } from '../sim/types';
import type { App, Screen } from './app';
import { BOOSTER_INFO, BoostersView, aBooster } from './boosters';
import { showNewCards } from './cards';
import { dialogOpen, openDialog } from './dialog';
import type { Dialog } from './dialog';
import { centre, flyGoat, foodConfetti, hopAway } from './effects';
import { describeGoat, goatHtml } from './goat';
import { element, find, icon, pulse, rich } from './html';
import { Meadow } from './meadow';
import { LanesView, PenView } from './panels';
import { installPresses } from './press';
import { showLose, showWin } from './results';
import { Session } from './session';
import { openSettings } from './settings';

export interface GameConfig {
  level: Level;
  position: number;
  hard?: boolean;
  milestone?: boolean;
  /** Played from the review page: nothing is saved. */
  preview?: boolean;
  next: (() => void) | null;
  /** Moves on without winning. Null when it's already beaten or there's nothing after it. */
  skip: (() => void) | null;
  replay(): void;
  quit(): void;
  finished?(won: boolean): void;
}

const PEN_KEYS = 'qwertyu';
const WIN_PAUSE = 1250;
const LOSE_PAUSE = 450;
/** §8.4. A gentler zoom for anyone who asked for less motion. */
const RUSH_SPEED = 1.6;
const RUSH_SPEED_REDUCED = 1.2;
/** A beat at the gate before they bolt. */
const RUSH_WINDUP = 600;

export class GameScreen implements Screen {
  readonly root: HTMLElement;
  readonly session: Session;
  private renderer!: BoardRenderer;
  private readonly pen: PenView;
  private readonly lanes: LanesView;
  private readonly meadow: Meadow;
  private readonly boosters: BoostersView;
  private readonly stock: SaveData['boosters'];
  private readonly canvas: HTMLCanvasElement;
  private readonly bar: HTMLElement;
  private readonly percent: HTMLElement;
  private readonly loopCount: HTMLElement;
  private readonly baleCount: HTMLElement;
  private readonly cleanup: (() => void)[] = [];
  private readonly timers: number[] = [];
  private pauseDialog: Dialog | null = null;
  private started = false;
  private aiming = false;
  /**
   * The clock holds after a revive. The next goat is often one tick behind, and
   * without this the bought slot fills before anybody could react.
   */
  private held = false;
  private windingUp = false;
  private frame = 0;
  private last = 0;
  private dead = false;

  constructor(
    private readonly app: App,
    private readonly config: GameConfig,
  ) {
    const { level, position, preview } = config;
    this.session = new Session(level, (events) => this.onEvents(events));
    const s = this.session.state;
    this.stock = preview ? { slot: 9, whistle: 9, bomb: 9 } : app.save.boosters;

    this.root = element(`
      <main class="game">
        <header class="hud">
          <button class="round" data-back aria-label="Back to the pasture"><span class="chevron"></span></button>
          <div class="title">
            <h1>${preview ? '' : `<small>Lv ${position + 1}</small> `}${rich(level.name)}</h1>
            <div class="meter" role="progressbar" aria-label="Snack left" aria-valuemin="0" aria-valuemax="100">
              <i></i><b></b>
            </div>
          </div>
          <button class="round" data-mute></button>
          <button class="round" data-pause aria-label="Pause">${icon('pause')}</button>
        </header>
        <div class="meadow" aria-label="Nap Meadow">
          <span class="meadow-name">Nap Meadow</span><div class="pile"></div><b class="napcount"></b>
        </div>
        <div class="board">
          <canvas aria-label="A picture made of food, with goats walking round it"></canvas>
          <div class="banner" aria-live="polite"></div>
          <div class="hold-bar action-bar" hidden><span>Time's stopped. Send a goat to make room.</span><button class="btn" data-release>Go</button></div>
          <div class="aim-bar action-bar" hidden><span>Tap where the hay bomb goes</span><button class="btn" data-cancel-aim>Cancel</button></div>
        </div>
        <div class="controls">
          <div class="pen-row"><span class="pen-name">PEN</span><span class="loop-count"></span><div class="pen"></div></div>
          <div class="lanes"></div>
          <div class="booster-row"><span class="bale-count" hidden></span><div class="boosters"></div></div>
        </div>
        <div class="toast" role="status"></div>
      </main>`);

    this.canvas = find<HTMLCanvasElement>(this.root, 'canvas');
    this.bar = find(this.root, '.meter i');
    this.percent = find(this.root, '.meter b');
    this.loopCount = find(this.root, '.loop-count');
    this.baleCount = find(this.root, '.bale-count');
    this.pen = new PenView(find(this.root, '.pen'));
    this.lanes = new LanesView(find(this.root, '.lanes'), s.lanes.length);
    this.meadow = new Meadow(find(this.root, '.meadow'), s.def.goats.length);
    this.boosters = new BoostersView(find(this.root, '.boosters'), (key) => this.useBooster(key));
    find(this.root, '[data-back]').addEventListener('click', () => this.back());
    find(this.root, '[data-pause]').addEventListener('click', () => this.pause());
    find(this.root, '[data-cancel-aim]').addEventListener('click', () => this.setAiming(false));
    find(this.root, '[data-release]').addEventListener('click', () => this.setHeld(false));
    this.refresh();
  }

  mounted(): void {
    this.renderer = new BoardRenderer(this.canvas, this.session.state, this.renderOptions());
    const { canvas } = this;

    const observer = new ResizeObserver(() => this.renderer.resize());
    observer.observe(canvas);
    this.cleanup.push(() => observer.disconnect());

    const scheme = matchMedia('(prefers-color-scheme: dark)');
    this.listen(scheme, 'change', () => this.renderer.resize());
    this.listen(document, 'keydown', (event) => this.onKey(event as KeyboardEvent));
    this.listen(document, 'visibilitychange', () => {
      if (!document.hidden) return;
      this.app.persist(); // bites towards the next hay bale
      if (!dialogOpen()) this.pause();
    });
    this.listen(canvas, 'pointermove', (event) => this.aimAt(event as PointerEvent));
    this.listen(canvas, 'pointerdown', (event) => this.aimAt(event as PointerEvent));
    this.listen(canvas, 'pointerup', (event) => this.dropBomb(event as PointerEvent));

    this.cleanup.push(
      installPresses(this.root, {
        send: (goat) => this.send(goat),
        describe: (goat) => describeGoat(this.session.state, goat),
        hitTest: (x, y) => (this.aiming ? -1 : this.renderer.goatAt(x, y)),
      }),
    );

    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);

    const begin = (): void => {
      this.started = true;
      if (this.config.hard) this.banner('Hard Level!', 'hard');
    };
    if (this.config.preview) begin();
    else showNewCards(this.app, this.config.level, this.config.position, begin);
  }

  private listen(target: EventTarget, type: string, handler: (event: Event) => void): void {
    target.addEventListener(type, handler);
    this.cleanup.push(() => target.removeEventListener(type, handler));
  }

  private later(ms: number, run: () => void): void {
    this.timers.push(
      window.setTimeout(() => {
        if (!this.dead) run();
      }, ms),
    );
  }

  destroy(): void {
    this.dead = true;
    this.app.persist(); // bites towards the next hay bale
    cancelAnimationFrame(this.frame);
    for (const timer of this.timers) clearTimeout(timer);
    for (const undo of this.cleanup) undo();
  }

  settingsChanged(): void {
    this.renderer?.setOptions(this.renderOptions());
  }

  private renderOptions(): { colorblind: boolean; reducedMotion: boolean } {
    return { colorblind: this.app.save.settings.colorblind, reducedMotion: this.app.reducedMotion };
  }

  private get tickMs(): number {
    const { def, rush } = this.session.state;
    const zoom = !rush ? 1 : this.app.reducedMotion ? RUSH_SPEED_REDUCED : RUSH_SPEED;
    return def.tickMs / this.app.save.settings.speed / zoom;
  }

  private get running(): boolean {
    return this.started && !this.aiming && !dialogOpen();
  }

  private readonly loop = (now: number): void => {
    if (this.dead) return;
    const elapsed = now - this.last;
    this.last = now;
    if (this.running && !this.held && !this.windingUp) this.session.advance(elapsed, this.tickMs);
    this.renderer.draw(now, this.session.progress(this.tickMs));
    this.frame = requestAnimationFrame(this.loop);
  };

  private send(goat: number): void {
    if (!this.running) return;
    const result = this.session.act({ type: 'send', goat });
    if (result.ok) this.setHeld(false);
    else this.refuse(goat, result.reason);
  }

  private setHeld(on: boolean): void {
    this.held = on;
    find(this.root, '.hold-bar').hidden = !on;
  }

  private refuse(goat: number, reason: Rejection): void {
    if (reason !== 'trackFull' && reason !== 'stubborn') return; // it has already gone
    const s = this.session.state;
    const front = s.def.goats[goat]!.unit[0]!;
    pulse(this.pen.slotOf(s, goat) ?? this.lanes.boxFor(s, front), 'headshake');
    if (reason === 'trackFull') pulse(this.loopCount, 'headshake');
    this.app.audio.play('nope');
  }

  private onEvents(events: SimEvent[]): void {
    const { renderer, app } = this;
    const s = this.session.state;
    const motion = !app.reducedMotion;

    // Vanishing lane goats have to be found before the panels redraw without them.
    if (motion) {
      const hopped = new Set<number>();
      for (const event of events) {
        if (event.type !== 'GoatSatisfiedByExtinction' || !event.left || event.from !== Where.Lane) continue;
        const shown = this.root.querySelector(`.lanes [data-goat="${event.goatId}"]`);
        if (!shown || hopped.has(event.goatId)) continue;
        hopped.add(event.goatId);
        hopAway(centre(shown));
      }
    }
    const penSpots = new Map<number, { x: number; y: number }>();
    for (const event of events) {
      if (event.type !== 'GoatSatisfiedByExtinction' || event.from !== Where.Pen) continue;
      const shown = this.root.querySelector(`.pen [data-goat="${event.goatId}"]`);
      if (shown) penSpots.set(event.goatId, centre(shown));
    }

    renderer.handle(events, performance.now(), this.tickMs);
    this.refresh();

    let sent = false;
    let topUp: Booster | null = null;
    for (const event of events) {
      switch (event.type) {
        case 'RushStarted':
          this.onRush();
          sent = true; // the rush does its own bleating
          break;
        case 'GoatSent':
          if (!sent) {
            // Only a little pitch spread: more would blur the three voices into each other.
            const pitch = 0.955 + (event.goatId % 7) * 0.015;
            app.audio.play('bleat', pitch, 1, bleaterFor(s.def.id, s.def.goats[event.goatId]!));
          }
          sent = true;
          break;
        case 'Bite':
          app.audio.play('crunch', 0.8 + event.food * 0.035);
          if (!this.config.preview) topUp = countBite(app.save) ?? topUp;
          break;
        case 'CellBombed':
          break;
        case 'GoatFull':
          app.audio.play('burp', 0.96 + (event.goatId % 5) * 0.02);
          this.toMeadow(renderer.clientPointOf(event.goatId));
          break;
        case 'GoatSatisfiedByExtinction':
          if (!event.left) break;
          if (event.from === Where.Track || event.from === Where.Pending) {
            this.toMeadow(renderer.clientPointOf(event.goatId));
          } else {
            this.toMeadow(penSpots.get(event.goatId) ?? null);
          }
          break;
        case 'GoatToPen':
          this.toPen(event.slot);
          break;
        case 'MysteryRevealed':
          this.unbox(event.goatId);
          break;
        case 'PenSlotUnlocked':
          app.audio.play('unlock');
          pulse(this.pen.slot(event.slot), 'land');
          break;
        case 'Won':
          this.onWin();
          break;
        case 'Lost':
          this.onLoss();
          break;
      }
    }
    this.showBaleCount();
    if (topUp) this.onTopUp(topUp);
  }

  /** Everybody left piles on, and everybody has something to say about it. */
  private onRush(): void {
    this.root.classList.add('rushing');
    this.windingUp = true;
    this.later(RUSH_WINDUP, () => (this.windingUp = false));
    // On the empty lanes, so it doesn't cover the finish.
    find(this.root, '.lanes').append(element('<div class="rush-sign" role="status">Last goats!<br>Everybody on!</div>'));
    const { def, where } = this.session.state;
    def.goats
      .filter((goat) => where[goat.id] !== Where.Gone)
      .forEach((goat, i) => {
        const bleat = (): void => this.app.audio.play('bleat', 0.95 + i * 0.05, 1, bleaterFor(def.id, goat));
        this.later(i * 140, bleat);
      });
  }

  private onTopUp(prize: Booster): void {
    this.app.persist();
    this.refresh();
    this.app.audio.play('unlock');
    this.toast(`The goats found ${aBooster(prize)}!`);
    pulse(this.root.querySelector(`[data-booster="${prize}"]`), 'land');
  }

  private showBaleCount(): void {
    const bites = this.config.preview ? null : bitesToBale(this.app.save);
    this.baleCount.hidden = bites === null;
    this.baleCount.textContent = bites === null ? '' : `NEXT HAY BALE IN ${bites} BITE${bites === 1 ? '' : 'S'}`;
  }

  private toMeadow(from: { x: number; y: number } | null): void {
    if (!from || this.app.reducedMotion) {
      this.meadow.add();
      return;
    }
    flyGoat(from, this.meadow.landing(), 620, 50, () => {
      if (!this.dead) this.meadow.add();
    });
  }

  private toPen(index: number): void {
    const slot = this.pen.slot(index);
    if (!slot || this.app.reducedMotion) {
      this.app.audio.play('thud');
      return;
    }
    slot.classList.add('arriving');
    flyGoat(this.renderer.gatePoint(), centre(slot), 230, 30, () => {
      slot.classList.remove('arriving');
      if (this.dead) return;
      pulse(slot, 'land');
      this.app.audio.play('thud');
    });
  }

  private unbox(goat: number): void {
    const s = this.session.state;
    if (s.where[goat] !== Where.Lane) return;
    const button = this.lanes.boxFor(s, goat);
    this.app.audio.play('boing');
    if (!button || this.app.reducedMotion) return;
    const flaps = element('<span class="flaps" aria-hidden="true"><i></i><i></i></span>');
    button.parentElement!.append(flaps);
    setTimeout(() => flaps.remove(), 520);
  }

  private refresh(): void {
    const s = this.session.state;
    this.pen.update(s);
    this.lanes.update(s);
    this.boosters.update(this.stock, this.aiming ? 'bomb' : null, s.rush);
    this.showBaleCount();
    const looping = s.track.length + s.pending.length;
    this.loopCount.textContent = `ON THE LOOP ${looping}/${s.def.trackCap}`;
    this.loopCount.classList.toggle('full', looping >= s.def.trackCap);
    const left = s.unitsLeft / Math.max(1, s.def.totalUnits);
    const shown = Math.ceil(left * 100);
    this.bar.style.transform = `scaleX(${left})`;
    this.percent.textContent = `${shown}%`;
    this.bar.parentElement!.setAttribute('aria-valuenow', String(shown));
  }

  private spend(booster: Booster, count = 1): void {
    this.stock[booster] -= count;
    if (!this.config.preview) this.app.persist();
    this.refresh();
  }

  /** Inventory goes down only if the sim accepted the action. */
  private boost(booster: Booster, action: Action): void {
    if (this.stock[booster] <= 0 || this.session.state.status !== 'playing') return;
    // Taken off first, so a bomb that wins can't race the win screen's save.
    this.spend(booster);
    const result = this.session.act(action);
    if (result.ok) {
      if (booster === 'bomb') this.app.audio.play('boom');
      return;
    }
    this.spend(booster, -1);
    this.app.audio.play('nope');
  }

  private useBooster(key: Booster): void {
    if (key === 'bomb' && this.aiming) {
      this.setAiming(false);
      return;
    }
    if (!this.running || this.stock[key] <= 0 || this.session.state.status !== 'playing' || this.session.state.rush) return;
    if (key === 'bomb') {
      this.setAiming(true);
    } else if (key === 'whistle') {
      this.openWhistle();
    } else {
      openDialog(this.app, {
        title: `${icon('slot')} ${BOOSTER_INFO.slot.name}`,
        body: '<p>One more pen slot for the rest of the level. A win with hay bales is worth one star.</p>',
        dismiss: () => {},
        buttons: [
          { label: 'Use it', kind: 'primary', run: () => this.boost('slot', { type: 'extraSlot' }) },
          { label: 'Cancel' },
        ],
      });
    }
  }

  /** The whistle reaches any position, so this sheet shows every goat in every lane. */
  private openWhistle(): void {
    const s = this.session.state;
    const columns = s.lanes.map((lane) => {
      let units = '';
      for (let at = 0; at < lane.length; ) {
        const { unit } = s.def.goats[lane[at]!]!;
        const label = unit.map((id) => describeGoat(s, id)).join('; ');
        units += `<button class="pick" data-pick="${unit[0]}" aria-label="${label.replaceAll('"', '')}" ${
          hasRoom(s, unit.length) ? '' : 'disabled'
        }>${unit.map((id) => goatHtml(s, id, 'small')).join('')}</button>`;
        at += unit.length;
      }
      return `<div class="pick-lane">${units}</div>`;
    });
    const full = hasRoom(s, 1) ? '' : '<p class="hint">The track is full right now.</p>';
    const dialog = openDialog(this.app, {
      title: `${icon('whistle')} ${BOOSTER_INFO.whistle.name}`,
      className: 'whistle',
      body: `<p>Send any goat from anywhere in line. A win with hay bales is worth one star.</p>${full}<div class="pick-lanes">${columns.join('')}</div>`,
      buttons: [{ label: 'Cancel' }],
      dismiss: () => {},
    });
    dialog.root.addEventListener('click', (event) => {
      const pick = (event.target as Element).closest<HTMLButtonElement>('[data-pick]');
      if (!pick || pick.disabled) return;
      dialog.close();
      this.boost('whistle', { type: 'whistle', goat: Number(pick.dataset.pick) });
    });
  }

  private setAiming(on: boolean): void {
    this.aiming = on;
    this.renderer.aim = -1;
    find(this.root, '.aim-bar').hidden = !on;
    this.root.classList.toggle('aiming', on);
    this.refresh();
  }

  private aimAt(event: PointerEvent): void {
    if (this.aiming) this.renderer.aim = this.renderer.cellAt(event.clientX, event.clientY);
  }

  private dropBomb(event: PointerEvent): void {
    if (!this.aiming || dialogOpen()) return;
    const cell = this.renderer.cellAt(event.clientX, event.clientY);
    if (cell < 0) return;
    this.setAiming(false);
    this.boost('bomb', { type: 'bomb', cell });
  }

  private onWin(): void {
    const { app, config } = this;
    const s = this.session.state;
    const stars = starsFor(s);
    let prize: Booster | null = null;
    if (!config.preview) {
      // Saved now, so quitting during the celebration can't lose it.
      prize = recordWin(app.save, config.level.id, stars);
      app.persist();
    }
    config.finished?.(true);
    this.root.classList.add('won');
    app.audio.win();
    this.renderer.celebrate(performance.now());
    this.later(380, () => this.meadow.wake());
    if (!app.reducedMotion) this.cleanup.push(foodConfetti(config.milestone ? 140 : 55));
    this.later(app.reducedMotion ? 400 : WIN_PAUSE, () =>
      showWin(app, config.level, s, {
        stars,
        prize,
        milestone: !!config.milestone,
        next: config.next,
        replay: config.replay,
        quit: config.quit,
      }),
    );
  }

  private onLoss(): void {
    const { app, config } = this;
    const s = this.session.state;
    app.audio.play('sad');
    if (s.lossReason === 'stall' && import.meta.env.DEV) {
      console.error('Stall loss, which usually means a level bug.', JSON.stringify(this.session.replay()));
    }
    const lose = (): void => {
      config.finished?.(false);
      showLose(app, s, { retry: config.replay, skip: config.skip, quit: config.quit });
    };
    this.later(LOSE_PAUSE, () => {
      const cost = reviveCost(s);
      if (cost <= 0 || cost > this.stock.slot) {
        lose();
        return;
      }
      openDialog(app, {
        title: 'Pen Overflow!',
        className: 'offer',
        body: `<div class="cartoon">${icon('slot')}${icon('goat')}</div>
          <p><b>Add ${cost === 1 ? 'a slot' : `${cost} slots`} and keep going?</b></p>
          <p class="hint">Uses ${cost} of your ${this.stock.slot} Extra Pen Slots.</p>`,
        dismiss: lose,
        buttons: [
          {
            label: 'Keep going',
            kind: 'primary',
            run: () => {
              if (!this.session.act({ type: 'revive' }).ok) return;
              this.spend('slot', cost);
              this.setHeld(true);
            },
          },
          { label: 'Let it happen', run: lose },
        ],
      });
    });
  }

  private back(): void {
    const s = this.session.state;
    if (s.status === 'playing' && s.sends) this.pause();
    else this.config.quit();
  }

  private pause(): void {
    if (this.pauseDialog || dialogOpen() || this.session.state.status !== 'playing') return;
    this.setAiming(false);
    const closed = (run?: () => void) => (): void => {
      this.pauseDialog = null;
      run?.();
    };
    this.pauseDialog = openDialog(this.app, {
      title: 'Grazing paused',
      className: 'pause',
      body: `<div class="cartoon">${icon('goat')}${icon('zzz')}</div>`,
      dismiss: closed(),
      keys: { ' ': closed(), r: closed(this.config.replay) },
      buttons: [
        { label: 'Resume', kind: 'primary', run: closed() },
        { label: 'Restart', run: closed(this.config.replay) },
        { label: 'Settings', run: closed(() => openSettings(this.app, { onClose: () => this.pause() })) },
        ...(this.config.skip ? [{ label: 'Skip picture', run: closed(this.config.skip) }] : []),
        { label: 'Quit', run: closed(this.config.quit) },
      ],
    });
  }

  private onKey(event: KeyboardEvent): void {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || dialogOpen()) return;
    const { key } = event;
    const lower = key.toLowerCase();
    const s = this.session.state;

    if (key === ' ') {
      event.preventDefault();
      this.pause();
    } else if (key === 'Escape') {
      if (this.aiming) this.setAiming(false);
      else this.pause();
    } else if (lower === 'r' && event.shiftKey) {
      // Plain R is pen slot 4 (§14.3 gave R both jobs). It restarts from the pause and end screens.
      this.config.replay();
    } else if (key >= '1' && key <= '4') {
      const front = s.lanes[Number(key) - 1]?.[0];
      if (front !== undefined) this.send(front);
    } else if (PEN_KEYS.includes(lower) && lower.length === 1) {
      const goat = s.pen[PEN_KEYS.indexOf(lower)];
      if (goat !== undefined && goat >= 0) this.send(goat);
    } else if (key === '`') {
      void this.copyReplay();
    }
  }

  private async copyReplay(): Promise<void> {
    const json = JSON.stringify(this.session.replay());
    try {
      await navigator.clipboard.writeText(json);
      this.toast('Replay copied');
    } catch {
      console.info(json);
      this.toast('Replay printed to the console');
    }
  }

  private banner(text: string, kind: string): void {
    const banner = find(this.root, '.banner');
    banner.className = `banner show ${kind}`;
    banner.textContent = text;
    this.later(1700, () => banner.classList.remove('show'));
  }

  private toast(text: string): void {
    const toast = find(this.root, '.toast');
    toast.textContent = text;
    this.later(1800, () => (toast.textContent = ''));
  }
}
