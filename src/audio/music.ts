// An original, very small pentatonic amble. Off unless somebody turns it on.
const MELODY = [0, null, 4, 7, 9, null, 7, 4, 2, null, 4, 2, 0, null, null, null, 4, null, 7, 9, 12, null, 9, 7, 4, 2, null, 4, 0, null, null, null];
const BASS = [0, 0, -3, -5];
const STEP = 0.3;

export class Music {
  private timer: number | undefined;
  private next = 0;
  private step = 0;

  constructor(private readonly context: AudioContext) {}

  set playing(on: boolean) {
    if (on === (this.timer !== undefined)) return;
    if (!on) {
      clearInterval(this.timer);
      this.timer = undefined;
      return;
    }
    this.next = this.context.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private schedule(): void {
    if (document.hidden || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + 0.4) {
      const note = MELODY[this.step % MELODY.length];
      if (note !== null && note !== undefined) this.pluck(note + 12, this.next, 0.04, 0.5);
      if (this.step % 8 === 0) this.pluck(BASS[(this.step / 8) % BASS.length]! - 12, this.next, 0.06, 1.8);
      this.step++;
      this.next += STEP;
    }
  }

  private pluck(semitones: number, at: number, volume: number, length: number): void {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 261.63 * 2 ** (semitones / 12);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(this.context.destination);
    osc.start(at);
    osc.stop(at + length);
  }
}
