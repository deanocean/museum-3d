/**
 * Procedural sound: every sound is synthesised with Web Audio, so the museum
 * ships no audio files yet. Each room theme has an ambience bed; rooms cross-
 * fade as the visitor walks, and footsteps change with the floor.
 *
 * Later, recorded tracks (public-domain music, CC0 field recordings) can be
 * layered in per theme through the same `beds` map.
 */

/** A room theme picks its bed and floor sound in scene/themes/index.ts. */
export type AmbienceBed = 'lobby' | 'night' | 'quiet';
export type FootstepSurface = 'stone' | 'water';
type BedId = AmbienceBed;

interface Bed {
  gain: GainNode;
  stop: () => void;
}

class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private beds = new Map<BedId, Bed>();
  private current: BedId | null = null;
  private noise: AudioBuffer | null = null;

  /** Must run inside a user gesture (the Start button). */
  start() {
    if (this.ctx) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8, 2.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.reverb.connect(wet).connect(this.master);
    this.noise = this.noiseBuffer(4);
    this.beds.set('lobby', this.lobbyBed());
    this.beds.set('night', this.nightBed());
    this.beds.set('quiet', this.quietBed());
  }

  setMuted(muted: boolean) {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.2);
  }

  /** Cross-fade to a bed. */
  enter(id: AmbienceBed) {
    if (!this.ctx || id === this.current) return;
    const t = this.ctx.currentTime;
    for (const [bedId, bed] of this.beds) {
      bed.gain.gain.cancelScheduledValues(t);
      bed.gain.gain.setTargetAtTime(bedId === id ? 1 : 0, t, 1.2);
    }
    this.current = id;
  }

  /** One footstep; `intensity` 0..1 from walking speed. */
  footstep(surface: FootstepSurface, intensity: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || !this.reverb) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const level = 0.05 + intensity * 0.05;
    if (surface === 'water') {
      // Wading through shallow water: a low slosh as the foot pushes through...
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(380 + Math.random() * 160, t);
      filter.frequency.linearRampToValueAtTime(900, t + 0.12);
      filter.frequency.exponentialRampToValueAtTime(260, t + 0.55);
      filter.Q.value = 1.4;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * 3.2, t + 0.07);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      // ...and a few drops falling back from it.
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.drop(t + 0.12 + Math.random() * 0.35, level * 0.9);
    } else {
      // A leather heel on stone.
      filter.type = 'bandpass';
      filter.frequency.value = 2200 + Math.random() * 600;
      filter.Q.value = 2.5;
      env.gain.setValueAtTime(level, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    }
    src.connect(filter).connect(env);
    env.connect(this.master);
    env.connect(this.reverb);
    src.start(t, Math.random() * 3, surface === 'water' ? 0.7 : 0.4);
  }

  /** A single drop: a short rising blip, like water dripping into a pool. */
  private drop(at: number, level: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const f = 900 + Math.random() * 900;
    osc.frequency.setValueAtTime(f, at);
    osc.frequency.exponentialRampToValueAtTime(f * 2.2, at + 0.05);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level * (0.4 + Math.random() * 0.6), at + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
    osc.connect(env);
    env.connect(this.master!);
    env.connect(this.reverb!);
    osc.start(at);
    osc.stop(at + 0.09);
  }

  // ---- beds ----------------------------------------------------------------

  private bedGain(): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    g.connect(this.master!);
    return g;
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(0, Math.random() * 3);
    return src;
  }

  /** Air in a tall stone hall: a low, slow-breathing hush. */
  private lobbyBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    const src = this.loopNoise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const level = ctx.createGain();
    level.gain.value = 0.045;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(level.gain);
    lfo.start();
    src.connect(lp).connect(level).connect(gain);
    level.connect(this.reverb!);
    return { gain, stop: () => (src.stop(), lfo.stop()) };
  }

  /** Night air: wind in the distance, crickets, now and then a drop into water. */
  private nightBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    const wind = this.loopNoise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 380;
    bp.Q.value = 0.6;
    const windLevel = ctx.createGain();
    windLevel.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(bp.frequency);
    lfo.start();
    wind.connect(bp).connect(windLevel).connect(gain);

    let timer = 0;
    const chirp = () => {
      if (!this.ctx) return;
      if (!this.audible('night')) {
        timer = window.setTimeout(chirp, 1000);
        return;
      }
      const t = ctx.currentTime;
      const pitch = 4300 + Math.random() * 600;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      const pulses = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < pulses; i++) {
        const o = ctx.createOscillator();
        o.frequency.value = pitch;
        const e = ctx.createGain();
        const at = t + i * 0.055;
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(0.012, at + 0.008);
        e.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
        o.connect(e).connect(pan);
        o.start(at);
        o.stop(at + 0.05);
      }
      pan.connect(gain);
      pan.connect(this.reverb!);
      if (Math.random() < 0.08) this.drip(gain);
      timer = window.setTimeout(chirp, 350 + Math.random() * 1400);
    };
    chirp();
    return { gain, stop: () => (wind.stop(), lfo.stop(), clearTimeout(timer)) };
  }

  /** True when a bed is audible, so generators can rest while it is faded out. */
  private audible(id: BedId) {
    return this.current === id;
  }

  private quietBed(): Bed {
    const gain = this.bedGain();
    return { gain, stop: () => undefined };
  }

  private drip(out: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + Math.random() * 0.3;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1400 + Math.random() * 600, t);
    o.frequency.exponentialRampToValueAtTime(500, t + 0.09);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.03, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(e);
    e.connect(out);
    e.connect(this.reverb!);
    o.start(t);
    o.stop(t + 0.15);
  }

  // ---- buffers -------------------------------------------------------------

  private noiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Pink-ish noise (Paul Kellet's filter) sounds softer than white.
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    return buf;
  }

  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }
}

export const ambience = new Ambience();
