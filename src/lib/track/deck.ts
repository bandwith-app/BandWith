import { playThroughSilentSwitch } from '@/lib/playbackSession';
/** The Track page's own player: the track and its click on one clock, a section in a loop. */
export class Deck {
  readonly ctx = new AudioContext();
  private readonly trackGain = this.ctx.createGain();
  private readonly clickGain = this.ctx.createGain();
  private readonly trackPan = this.ctx.createStereoPanner();
  private readonly clickPan = this.ctx.createStereoPanner();
  private track: AudioBuffer | null = null;
  private click: AudioBuffer | null = null;
  private sources: AudioBufferSourceNode[] = [];
  /** The context's time when it started, and from where in the file, ms. */
  private startedAt = 0;
  private from = 0;
  private loop: [number, number] | null = null;
  private on = false;
  ms = 0;
  onend = () => {};

  constructor() {
    this.trackGain.connect(this.trackPan).connect(this.ctx.destination);
    this.clickGain.connect(this.clickPan).connect(this.ctx.destination);
  }

  setTrack(channels: Float32Array[], rate: number) {
    const buffer = this.ctx.createBuffer(channels.length, channels[0].length, rate);
    channels.forEach((c, i) => buffer.getChannelData(i).set(c));
    this.track = buffer;
    this.ms = buffer.duration * 1000;
    this.again();
  }
  setClick(samples: Float32Array, rate: number) {
    const buffer = this.ctx.createBuffer(1, Math.max(1, samples.length), rate);
    buffer.getChannelData(0).set(samples);
    this.click = buffer;
    this.again();
  }
  levels(track: number, click: number) {
    this.trackGain.gain.value = track;
    this.clickGain.gain.value = click;
  }
  /** Track left, click right. */
  split(on: boolean) {
    this.trackPan.pan.value = on ? -1 : 0;
    this.clickPan.pan.value = on ? 1 : 0;
    this.trackGain.channelCount = on ? 1 : 2;
    this.trackGain.channelCountMode = on ? 'explicit' : 'max';
  }

  /** Where it is in the file, ms. */
  now(): number {
    if (!this.on) return this.from;
    const at = this.from + (this.ctx.currentTime - this.startedAt) * 1000;
    if (this.loop && this.from < this.loop[1] && at >= this.loop[1]) return this.loop[0] + ((at - this.loop[0]) % (this.loop[1] - this.loop[0]));
    return Math.min(this.ms, Math.max(this.from, at));
  }
  setLoop(loop: [number, number] | null) {
    if (JSON.stringify(loop) === JSON.stringify(this.loop)) return;
    const at = this.now();
    this.loop = loop;
    if (this.on) this.play(loop && (at < loop[0] || at >= loop[1]) ? loop[0] : at);
  }

  play(at = this.from) {
    this.cut();
    if (!this.track) return;
    const from = at >= this.ms - 50 ? 0 : at;
    playThroughSilentSwitch();
    void this.ctx.resume();
    this.startedAt = this.ctx.currentTime + 0.03;
    this.from = from;
    const start = (buffer: AudioBuffer, to: GainNode) => {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      if (this.loop && from < this.loop[1]) {
        source.loop = true;
        source.loopStart = this.loop[0] / 1000;
        source.loopEnd = this.loop[1] / 1000;
      }
      source.connect(to);
      source.start(this.startedAt, from / 1000);
      this.sources.push(source);
      return source;
    };
    const track = start(this.track, this.trackGain);
    if (this.click) start(this.click, this.clickGain);
    this.on = true;
    track.onended = () => {
      if (!this.on || this.sources[0] !== track) return;
      this.on = false;
      this.from = 0;
      this.onend();
    };
  }
  pause() {
    const at = this.now();
    this.cut();
    this.on = false;
    this.from = at;
  }
  seek(ms: number) {
    const to = Math.max(0, Math.min(this.ms - 60, ms));
    if (this.on) this.play(to);
    else this.from = to;
  }
  close() {
    this.cut();
    this.on = false;
    void this.ctx.close();
  }

  private again() {
    if (this.on) this.play(this.now());
  }
  private cut() {
    for (const s of this.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        // Not started.
      }
    }
    this.sources = [];
  }
}
