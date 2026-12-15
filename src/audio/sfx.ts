import type { ZZFXSound } from 'zzfx';
import type { SaveData } from '../persist';
import { Music } from './music';
import { BLEATERS, bleat, chomp, happyBurp } from './voices';

type Params = (number | undefined)[];
const _ = undefined;

// volume, randomness, frequency, attack, sustain, release, shape, curve, slide, Δslide,
// pitchJump, pitchJumpTime, repeat, noise, modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter
const SOUNDS = {
  thud: [0.9, 0.03, 95, 0.003, 0.02, 0.12, 0, 1.6, -2.5, _, _, _, _, 0.2],
  boing: [0.6, 0.02, 190, 0.01, 0.1, 0.18, 0, 1, 6, -0.4, _, _, 0.06],
  nope: [0.5, 0.03, 170, 0.01, 0.03, 0.06, 2, 1, -3],
  boom: [1.1, 0.05, 70, 0.01, 0.12, 0.35, 4, 1.5, -1, _, _, _, _, 1.2, _, 0.2],
  unlock: [0.6, 0.02, 660, 0.01, 0.06, 0.18, 1, 1.4, _, _, 330, 0.07],
  sad: [1.3, 0.03, 390, 0.06, 0.4, 0.4, 2, 1.3, -0.8, -0.05, _, _, 0.08, _, _, _, _, 0.7, 0.05, 0.6, 1400],
  note: [0.5, 0, 523.25, 0.01, 0.1, 0.22, 1, 1.5],
} satisfies Record<string, Params>;

/** Buffers from voices.ts, for the noises ZzFX's oscillator can't do. */
const VOICES = {
  bleat: () => BLEATERS.map((voice) => bleat(voice)),
  burp: () => [happyBurp()],
  crunch: () => [3, 4, 5].map((seed) => chomp(undefined, seed)),
};

/**
 * The least time between two plays. Five goats take up to 70 bites a second, and any crunch
 * played that often fuses into a crumpling paper bag. This is about the speed of chewing.
 */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = { crunch: 125, bleat: 110, burp: 90 };

export type SoundName = keyof typeof SOUNDS | keyof typeof VOICES;

const JINGLE = [1, 1.26, 1.5, 2, 1.5, 2];
const CHORUS = [0.85, 1, 1.15, 0.95, 1.3];

export class GameAudio {
  private context: AudioContext | null = null;
  private loading = false;
  private bank = new Map<SoundName, ZZFXSound>();
  private music: Music | null = null;
  private lastPlayed = new Map<SoundName, number>();
  private voices = new Map<SoundName, Float32Array[]>();
  private playBuffer: ((samples: Float32Array, volume: number, rate: number) => void) | null = null;

  constructor(private readonly save: SaveData) {}

  /** Call from every user gesture. Autoplay rules mean nothing can exist before the first one. */
  unlock(): void {
    if (this.context) {
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
      return;
    }
    if (this.loading) return;
    this.loading = true;
    // ZzFX makes its AudioContext when imported, so importing has to wait for the gesture too.
    import('zzfx')
      .then(({ ZZFX, ZZFXSound }) => {
        this.context = ZZFX.audioContext;
        for (const [name, params] of Object.entries(SOUNDS) as [SoundName, Params][]) {
          this.bank.set(name, new ZZFXSound(params.slice()));
        }
        for (const [name, make] of Object.entries(VOICES)) this.voices.set(name as SoundName, make());
        this.playBuffer = (samples, volume, rate) => void ZZFX.playSamples([samples], volume, rate);
        this.music = new Music(this.context);
        void this.context.resume().then(() => this.refresh());
        this.refresh();
      })
      .catch((error: unknown) => console.warn('No audio:', error));
  }

  refresh(): void {
    if (!this.music) return;
    this.music.playing = this.save.settings.music && this.save.settings.sound;
  }

  /** `take` picks one of a sound's recordings. Without it, any of them. */
  play(name: SoundName, pitch = 1, volume = 1, take?: number): void {
    if (!this.save.settings.sound || this.context?.state !== 'running') return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < (MIN_GAP_MS[name] ?? 0)) return;
    this.lastPlayed.set(name, now);
    const takes = this.voices.get(name);
    if (!takes) {
      this.bank.get(name)?.play(volume, pitch);
      return;
    }
    const chosen = takes[take ?? Math.floor(Math.random() * takes.length)]!;
    this.playBuffer?.(chosen, volume, pitch * (0.97 + Math.random() * 0.06));
  }

  win(): void {
    JINGLE.forEach((pitch, i) => setTimeout(() => this.play('note', pitch), i * 120));
    CHORUS.forEach((pitch, i) => setTimeout(() => this.play('bleat', pitch, 0.6, i % BLEATERS.length), 760 + i * 120));
  }
}
