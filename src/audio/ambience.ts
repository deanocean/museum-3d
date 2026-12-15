import sprites from '../content/generated/sound-sprites.json';
import { fresh } from '../lib/fresh';

/**
 * Sound: mostly synthesised with Web Audio; footsteps in water use short cuts
 * of a CC0 field recording (src/content/sounds.json, scripts/cut-wading.py), and the
 * summit's wind is another (scripts/cut-wind.sh). Each room theme has an ambience bed; rooms cross-
 * fade as the visitor walks, and footsteps change with the floor.
 *
 * Later, recorded tracks (public-domain music, CC0 field recordings) can be
 * layered in per theme through the same `beds` map.
 */

/** A room theme picks its bed and floor sound in scene/themes/index.ts. */
export type AmbienceBed = 'lobby' | 'night' | 'quiet' | 'delft' | 'sublime';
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
  /** The summit's wind, louder as the storm comes on (see setGale). */
  private gale: GainNode | null = null;
  private current: BedId | null = null;
  private noise: AudioBuffer | null = null;
  /** Recorded single steps in shallow water; empty until loaded. */
  private wading: AudioBuffer[] = [];
  private lastWade = -1;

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
    this.beds.set('delft', this.delftBed());
    this.beds.set('sublime', this.sublimeBed());
    this.loadWading();
  }

  private async loadWading() {
    const ctx = this.ctx!;
    const count = (sprites as { wading?: number }).wading ?? 0;
    const files = Array.from({ length: count }, (_, i) => `sounds/wading-${i + 1}.mp3`);
    const buffers = await Promise.all(
      files.map((f) =>
        fetch(f)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(f))))
          .then((b) => ctx.decodeAudioData(b))
          .catch(() => null),
      ),
    );
    this.wading = buffers.filter((b): b is AudioBuffer => !!b);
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
    if (surface === 'water' && this.wading.length) {
      // A real step through water, never the same cut twice running, slightly varied in pitch.
      let k = Math.floor(Math.random() * this.wading.length);
      if (k === this.lastWade) k = (k + 1) % this.wading.length;
      this.lastWade = k;
      const src = ctx.createBufferSource();
      src.buffer = this.wading[k];
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const env = ctx.createGain();
      env.gain.value = 0.45 + intensity * 0.25;
      src.connect(env);
      env.connect(this.master);
      const send = ctx.createGain();
      send.gain.value = 0.25;
      env.connect(send).connect(this.reverb);
      src.start(t);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const level = 0.05 + intensity * 0.05;
    if (surface === 'water') {
      // A foot sliding through still, shallow water: a soft, low swish with a
      // slow swell, no splash. Kept quiet; the night should stay calm.
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260 + Math.random() * 80, t);
      filter.frequency.linearRampToValueAtTime(520 + Math.random() * 120, t + 0.18);
      filter.frequency.linearRampToValueAtTime(240, t + 0.7);
      filter.Q.value = 0.5;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * 1.1, t + 0.16);
      env.gain.linearRampToValueAtTime(0, t + 0.75);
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
    src.start(t, Math.random() * 3, surface === 'water' ? 0.8 : 0.4);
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

  /** A latch lifting and an old door swinging on its hinges. */
  doorLatch() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    // The latch: a short metallic click.
    const click = ctx.createOscillator();
    click.type = 'square';
    click.frequency.value = 2400;
    const ce = ctx.createGain();
    ce.gain.setValueAtTime(0.03, t);
    ce.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    click.connect(ce).connect(this.master);
    ce.connect(this.reverb!);
    click.start(t);
    click.stop(t + 0.04);
    // The hinge: a slow, low creak (filtered noise, wavering).
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 12;
    bp.frequency.setValueAtTime(420, t + 0.08);
    bp.frequency.linearRampToValueAtTime(300, t + 0.9);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t + 0.08);
    e.gain.linearRampToValueAtTime(0.09, t + 0.25);
    e.gain.linearRampToValueAtTime(0.0001, t + 1.0);
    src.connect(bp).connect(e).connect(this.master);
    e.connect(this.reverb!);
    src.start(t + 0.08);
    src.stop(t + 1.05);
  }

  /**
   * The summit: wind over bare rock, from a CC0 field recording (felix.blume,
   * strong wind in the Atacama; src/content/sounds.json, scripts/cut-wind.sh),
   * looped. Calm, it is heard dulled and low; in the storm a second, unfiltered
   * copy of the same wind, a little slower, opens up into a gale (setGale), and
   * thunder rolls in after the lightning (thunder). Until the recording has
   * loaded the bed is silent.
   */
  private sublimeBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    const calm = ctx.createGain();
    calm.gain.value = 0.55;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1300;
    lp.connect(calm).connect(gain);
    const gale = ctx.createGain();
    gale.gain.value = 0;
    gale.connect(gain);
    this.gale = gale;
    const sources: AudioBufferSourceNode[] = [];
    let stopped = false;
    fetch(fresh('sounds/wind.mp3'))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('wind'))))
      .then((b) => ctx.decodeAudioData(b))
      .then((buffer) => {
        if (stopped) return;
        const play = (to: AudioNode, rate: number) => {
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          src.playbackRate.value = rate;
          src.connect(to);
          src.start(0, Math.random() * buffer.duration);
          sources.push(src);
        };
        play(lp, 1);
        play(gale, 0.9);
      })
      .catch(() => {});
    return {
      gain,
      stop: () => {
        stopped = true;
        sources.forEach((src) => src.stop());
      },
    };
  }

  /** How stormy the summit is, 0 … 1. */
  setGale(k: number) {
    if (!this.ctx || !this.gale) return;
    this.gale.gain.setTargetAtTime(1.1 * k * k, this.ctx.currentTime, 0.8);
  }

  /** A roll of thunder `delay` seconds from now, `strength` 0 … 1. */
  thunder(delay: number, strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || !this.reverb || !this.audible('sublime')) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(120, t + 3.5);
    const env = ctx.createGain();
    const peak = 0.5 * strength;
    env.gain.setValueAtTime(0.0001, t);
    // A crack, then the long roll with a second swell in it.
    env.gain.exponentialRampToValueAtTime(peak, t + 0.08 + (1 - strength) * 0.4);
    env.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.9);
    env.gain.linearRampToValueAtTime(peak * 0.55, t + 1.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 5.5);
    src.connect(lp).connect(env);
    env.connect(this.master);
    env.connect(this.reverb);
    src.start(t, Math.random() * 2, 5.6);
  }

  /** True when a bed is audible, so generators can rest while it is faded out. */
  private audible(id: BedId) {
    return this.current === id;
  }

  /**
   * A house in Delft at noon: the soft air of the street through the open
   * door, sparrows now and then, a clock ticking in the hall, and every so
   * often the carillon of the Nieuwe Kerk far off.
   */
  private delftBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    // Street air: low, band-passed noise, barely there.
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;
    air.connect(bp).connect(airGain).connect(gain);
    air.start();
    // One pending timer per voice, kept by slot so the list never grows.
    const timers: ReturnType<typeof setTimeout>[] = [];
    const every = (fn: () => void, min: number, max: number) => {
      const slot = timers.length;
      const loop = () => {
        if (this.audible('delft')) fn();
        timers[slot] = setTimeout(loop, min + Math.random() * (max - min));
      };
      timers[slot] = setTimeout(loop, min * Math.random());
    };
    // The clock: a soft wooden tick-tock.
    let tock = false;
    every(() => {
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = tock ? 1650 : 1900;
      tock = !tock;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.012, t);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o.connect(e).connect(gain);
      e.connect(this.reverb!);
      o.start(t);
      o.stop(t + 0.05);
    }, 1000, 1000);
    // Sparrows: short bursts of quick falling chirps, from outside.
    every(() => {
      const n = 2 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const t = ctx.currentTime + k * (0.09 + Math.random() * 0.08);
        const o = ctx.createOscillator();
        o.type = 'sine';
        const f = 3800 + Math.random() * 1400;
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.06);
        const e = ctx.createGain();
        e.gain.setValueAtTime(0.0001, t);
        e.gain.exponentialRampToValueAtTime(0.012, t + 0.01);
        e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        o.connect(e).connect(gain);
        o.start(t);
        o.stop(t + 0.08);
      }
    }, 3500, 9000);
    // The carillon: a short falling phrase of bells, far away.
    every(() => {
      const notes = [784, 698, 659, 587, 523];
      notes.forEach((f, k) => {
        const t = ctx.currentTime + k * 0.55;
        for (const [ratio, amp] of [[0.5, 0.5], [1, 1], [1.19, 0.5], [1.5, 0.35], [2, 0.3], [2.52, 0.15]] as const) {
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = f * ratio;
          const e = ctx.createGain();
          e.gain.setValueAtTime(0.0001, t);
          e.gain.exponentialRampToValueAtTime(0.006 * amp, t + 0.01);
          e.gain.exponentialRampToValueAtTime(0.0001, t + 3.2 / ratio);
          o.connect(e);
          e.connect(this.reverb!);
          e.connect(gain);
          o.start(t);
          o.stop(t + 3.3 / ratio);
        }
      });
    }, 45000, 70000);
    return { gain, stop: () => (air.stop(), timers.forEach(clearTimeout)) };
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
