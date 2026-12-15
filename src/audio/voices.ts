// Procedural animal noises: still no audio files. ZzFX's one oscillator can't make a vowel,
// and a vowel is most of the difference between a goat and a theremin. These build sample
// buffers with a buzzy source through formant filters, and ZzFX plays them.
import { hashString, mulberry32 } from '../sim/rng';
import type { Rng } from '../sim/rng';

export const SAMPLE_RATE = 44100;

/** A value over time: [seconds, value] points, joined by straight lines. */
type Curve = readonly (readonly [number, number])[];

function at(curve: Curve, t: number): number {
  let previous = curve[0]!;
  if (t <= previous[0]) return previous[1];
  for (const point of curve) {
    if (t <= point[0]) return previous[1] + ((point[1] - previous[1]) * (t - previous[0])) / (point[0] - previous[0]);
    previous = point;
  }
  return previous[1];
}

export interface Voice {
  seconds: number;
  pitch: Curve;
  loudness: Curve;
  /** The mouth shape: each formant's centre over time, its bandwidth and its gain. */
  formants: readonly { hz: Curve; width: number; gain: number }[];
  /** The "eh-eh-eh": a fast pulsing of loudness and pitch together. */
  quaver?: { hz: number; depth: number; from: number };
  /** Cycle-to-cycle wobble. A little is an animal, a lot is a croak. */
  rough: number;
  breath: number;
}

/** A glottal pulse: opens gradually, shuts quickly, rests. */
function glottis(phase: number): number {
  if (phase < 0.4) return 0.5 * (1 - Math.cos((Math.PI * phase) / 0.4));
  if (phase < 0.56) return Math.cos(((Math.PI / 2) * (phase - 0.4)) / 0.16);
  return 0;
}

function speak(voice: Voice, rng: Rng): Float32Array {
  const out = new Float32Array(Math.ceil(voice.seconds * SAMPLE_RATE));
  const filters = voice.formants.map((formant) => ({ ...formant, x1: 0, x2: 0, y1: 0, y2: 0 }));
  let phase = 0;
  let cycle = 1;
  let cycleGain = 1;
  let lastPulse = 0;

  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    let pitch = at(voice.pitch, t) * cycle;
    let gain = at(voice.loudness, t) * cycleGain;
    const { quaver } = voice;
    if (quaver && t >= quaver.from) {
      const wave = 0.5 - 0.5 * Math.cos(2 * Math.PI * quaver.hz * (t - quaver.from));
      pitch *= 1 - wave * 0.09;
      gain *= 1 - wave * quaver.depth;
    }
    phase += pitch / SAMPLE_RATE;
    if (phase >= 1) {
      phase -= 1;
      cycle = 1 + (rng() - 0.5) * voice.rough;
      cycleGain = 1 - rng() * voice.rough;
    }
    const pulse = glottis(phase);
    const source = (pulse - lastPulse) * 12 + (rng() * 2 - 1) * voice.breath * pulse;
    lastPulse = pulse;

    for (const f of filters) {
      const w = (2 * Math.PI * at(f.hz, t)) / SAMPLE_RATE;
      const alpha = Math.sin(w) * (f.width / (2 * at(f.hz, t)));
      const a0 = 1 + alpha;
      const y = (alpha * (source - f.x2) + 2 * Math.cos(w) * f.y1 - (1 - alpha) * f.y2) / a0;
      f.x2 = f.x1;
      f.x1 = source;
      f.y2 = f.y1;
      f.y1 = y;
      out[i]! += y * f.gain * gain;
    }
  }
  return out;
}

function normalize(samples: Float32Array, peak: number): Float32Array {
  let max = 1e-6;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  return samples.map((v) => (v * peak) / max);
}

/** "mmMEH-eh-eh": lips shut, then open, then the quaver. */
export const NANNY: Voice = {
  seconds: 0.56,
  pitch: [[0, 235], [0.1, 295], [0.3, 275], [0.56, 225]],
  loudness: [[0, 0], [0.03, 0.35], [0.1, 1], [0.38, 0.8], [0.56, 0]],
  formants: [
    { hz: [[0, 300], [0.06, 330], [0.12, 730], [0.56, 640]], width: 120, gain: 1 },
    { hz: [[0, 1050], [0.06, 1150], [0.12, 1750], [0.56, 1600]], width: 170, gain: 0.8 },
    { hz: [[0, 2300], [0.12, 2650], [0.56, 2550]], width: 260, gain: 0.45 },
  ],
  quaver: { hz: 10.5, depth: 0.8, from: 0.12 },
  rough: 0.1,
  breath: 0.08,
};

const reshaped = (formants: Voice['formants'], factor: number): Voice['formants'] =>
  formants.map((formant) => ({ ...formant, hz: formant.hz.map(([t, hz]) => [t, hz * factor] as const) }));

/** A baby goat: higher, quicker, with a smaller head to ring in. */
export const KID: Voice = {
  ...NANNY,
  seconds: 0.44,
  pitch: [[0, 360], [0.09, 450], [0.25, 420], [0.44, 350]],
  loudness: [[0, 0], [0.02, 0.4], [0.08, 1], [0.3, 0.8], [0.44, 0]],
  formants: reshaped(NANNY.formants, 1.2),
  quaver: { hz: 13, depth: 0.75, from: 0.09 },
};

/** Gary. */
export const GARY: Voice = {
  ...NANNY,
  seconds: 0.68,
  pitch: [[0, 150], [0.12, 190], [0.4, 175], [0.68, 135]],
  loudness: [[0, 0], [0.04, 0.4], [0.12, 1], [0.5, 0.8], [0.68, 0]],
  formants: reshaped(NANNY.formants, 0.88),
  quaver: { hz: 8.5, depth: 0.85, from: 0.14 },
  rough: 0.2,
};

export const BLEATERS: readonly Voice[] = [NANNY, KID, GARY];

/**
 * Which bleat a goat has: random, but its own, so it sounds like itself on every lap and
 * every replay. A goat named Gary always sounds like Gary.
 */
export function bleaterFor(levelId: string, goat: { id: number; name: string }): number {
  if (goat.name === 'Gary') return BLEATERS.indexOf(GARY);
  return Math.floor(mulberry32(hashString(`bleat:${levelId}:${goat.id}`))() * BLEATERS.length);
}

/** A dainty "brp!": short, and it ends on the way up, because a full goat is good news. */
export const CONTENTED: Voice = {
  seconds: 0.19,
  pitch: [[0, 150], [0.1, 160], [0.19, 240]],
  loudness: [[0, 0], [0.01, 0.9], [0.13, 1], [0.19, 0]],
  formants: [
    { hz: [[0, 420], [0.12, 560], [0.24, 680], [0.3, 400]], width: 110, gain: 1 },
    { hz: [[0, 850], [0.12, 980], [0.24, 1250], [0.3, 900]], width: 140, gain: 0.7 },
    { hz: [[0, 2400], [0.3, 2300]], width: 300, gain: 0.12 },
  ],
  rough: 0.2,
  breath: 0,
};

export function bleat(voice: Voice = NANNY, seed = 1): Float32Array {
  return normalize(speak(voice, mulberry32(seed)), 0.8);
}

/** The burp, then two small rising notes to say that was a success. */
export function happyBurp(voice: Voice = CONTENTED, chime = 0.16, seed = 2): Float32Array {
  const burp = normalize(speak(voice, mulberry32(seed)), 0.75);
  if (!chime) return burp;
  const out = new Float32Array(Math.ceil((voice.seconds + 0.24) * SAMPLE_RATE));
  out.set(burp);
  [1046.5, 1568].forEach((hz, n) => {
    const start = Math.floor((voice.seconds - 0.04 + n * 0.075) * SAMPLE_RATE);
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / SAMPLE_RATE;
      out[i]! += chime * Math.min(1, t / 0.004) * Math.exp(-t / 0.045) * Math.sin(2 * Math.PI * hz * t);
    }
  });
  return out;
}

export interface Bite {
  /** The jaw: a low knock that drops in pitch. */
  from: number;
  to: number;
  jaw: number;
  /** The food giving way: a few separate ringing cracks. Noise would be paper again. */
  cracks: number;
  crispness: number;
}

export const NOM: Bite = { from: 420, to: 150, jaw: 1, cracks: 3, crispness: 0.3 };

export function chomp(bite: Bite = NOM, seed = 3): Float32Array {
  const rng = mulberry32(seed);
  const out = new Float32Array(Math.ceil(0.085 * SAMPLE_RATE));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    phase += (2 * Math.PI * (bite.to + (bite.from - bite.to) * Math.exp(-t / 0.014))) / SAMPLE_RATE;
    out[i] = bite.jaw * Math.min(1, t / 0.002) * Math.exp(-t / 0.018) * Math.sin(phase);
  }
  for (let n = 0; n < bite.cracks; n++) {
    const start = Math.floor((0.003 + n * 0.011 + rng() * 0.004) * SAMPLE_RATE);
    const hz = 850 + rng() * 900;
    const size = bite.crispness * (0.6 + rng() * 0.4);
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / SAMPLE_RATE;
      out[i]! += size * Math.exp(-t / 0.0035) * Math.sin(2 * Math.PI * hz * t);
    }
  }
  return normalize(out, 0.5);
}
