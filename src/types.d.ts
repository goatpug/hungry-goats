declare module 'zzfx' {
  export const ZZFX: {
    volume: number;
    audioContext: AudioContext;
    playSamples(channels: Float32Array[], volume?: number, rate?: number): unknown;
  };
  export class ZZFXSound {
    constructor(parameters: (number | undefined)[]);
    play(volume?: number, pitch?: number, randomnessScale?: number, pan?: number, loop?: boolean): unknown;
  }
}
