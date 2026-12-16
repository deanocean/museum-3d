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
  /** The floating world's sea and wind bell, heard through the cloth (see setShore). */
  private shore: { gain: GainNode; muffle: BiquadFilterNode; level: number } | null = null;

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
    this.shore = this.shoreLayer();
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

  /**
   * The floating world's sea: slow swells breaking on the piles with a wash
   * of foam after each, and a glass wind bell (fūrin) stirred by the breeze.
   * Not a bed: it rises layer by layer through the hall of cloth, muffled at
   * first as if heard through it, and is fully open on the boardwalk
   * (setShore). Synthesised for now; recordings come with the room's sound.
   */
  private shoreLayer() {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 500;
    muffle.Q.value = 0.4;
    gain.connect(muffle).connect(this.master!);
    const layer = { gain, muffle, level: 0 };

    // The swell: two voices of low noise, each breathing in its own long cycle.
    const swell = (cycle: number, cutoff: number, peak: number, pan: number) => {
      const src = this.loopNoise();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      const env = ctx.createGain();
      env.gain.value = 0;
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      src.connect(lp).connect(env).connect(p).connect(gain);
      const wave = () => {
        if (!this.ctx) return;
        const len = cycle * (0.8 + Math.random() * 0.4);
        if (layer.level > 0.005) {
          const t = ctx.currentTime;
          const top = peak * (0.7 + Math.random() * 0.5);
          // Gathers, breaks, and drains away.
          env.gain.cancelScheduledValues(t);
          env.gain.setValueAtTime(env.gain.value, t);
          env.gain.linearRampToValueAtTime(top * 0.35, t + len * 0.35);
          env.gain.linearRampToValueAtTime(top, t + len * 0.5);
          env.gain.exponentialRampToValueAtTime(top * 0.12, t + len * 0.95);
          lp.frequency.cancelScheduledValues(t);
          lp.frequency.setValueAtTime(cutoff * 0.6, t);
          lp.frequency.linearRampToValueAtTime(cutoff * 1.6, t + len * 0.5);
          lp.frequency.linearRampToValueAtTime(cutoff * 0.7, t + len * 0.95);
          if (Math.random() < 0.85) this.foam(gain, t + len * 0.48, top * 0.5, pan);
        }
        setTimeout(wave, len * 1000);
      };
      setTimeout(wave, Math.random() * cycle * 500);
    };
    swell(8.5, 420, 0.16, -0.35);
    swell(11, 300, 0.12, 0.4);
    // A steady low wash under it all.
    const bed = this.loopNoise();
    const bedLp = ctx.createBiquadFilter();
    bedLp.type = 'lowpass';
    bedLp.frequency.value = 260;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.05;
    bed.connect(bedLp).connect(bedGain).connect(gain);

    // The wind bell: a glass bell struck two to four times by its clapper when the breeze catches the strip.
    const bell = () => {
      if (!this.ctx) return;
      if (layer.level > 0.02) {
        const hits = 1 + Math.floor(Math.random() * 3.5);
        const base = [2350, 2620, 2480][Math.floor(Math.random() * 3)];
        let at = ctx.currentTime + 0.02;
        for (let i = 0; i < hits; i++) {
          this.chime(gain, at, base * (0.995 + Math.random() * 0.01), 0.022 * (1 - i * 0.18) * (0.6 + Math.random() * 0.4));
          at += 0.13 + Math.random() * 0.32;
        }
      }
      setTimeout(bell, 2500 + Math.random() * 6500);
    };
    setTimeout(bell, 1500);
    return layer;
  }

  /** Foam running up after a wave breaks: a soft, bright hiss that swells and dies. */
  private foam(out: AudioNode, t: number, level: number, pan: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.linearRampToValueAtTime(2600, t + 1.2);
    bp.Q.value = 0.7;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level * 0.35, t + 0.5);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    const p = ctx.createStereoPanner();
    p.pan.value = pan * 0.6;
    src.connect(bp).connect(env).connect(p).connect(out);
    src.start(t, Math.random() * 2, 3.3);
  }

  /** One strike of a glass wind bell: a bright ring with a few inharmonic partials, beating faintly. */
  private chime(out: AudioNode, t: number, f: number, level: number) {
    const ctx = this.ctx!;
    const p = ctx.createStereoPanner();
    p.pan.value = 0.25;
    p.connect(out);
    p.connect(this.reverb!);
    for (const [ratio, amp, decay] of [[1, 1, 1.8], [1.004, 0.5, 1.8], [2.71, 0.35, 0.9], [5.2, 0.12, 0.35]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * ratio;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(level * amp, t + 0.004);
      e.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(e).connect(p);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }

  /** How near the floating world's sea is, 0 (unheard) … 1 (on the boardwalk). Opens up as it grows. */
  setShore(k: number) {
    const sh = this.shore;
    if (!this.ctx || !sh) return;
    const t = this.ctx.currentTime;
    sh.level = k;
    sh.gain.gain.setTargetAtTime(Math.min(1, k * 1.05), t, 0.35);
    sh.muffle.frequency.setTargetAtTime(380 + 9000 * k * k * k, t, 0.35);
  }

  /** Cloth brushed aside: a soft swish, `k` 0..1 how squarely, `depth` 0..1 how far into the hall (heavier cloth near the lobby). */
  clothBrush(k: number, depth: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const f = 1500 + depth * 900 + Math.random() * 400;
    bp.frequency.setValueAtTime(f * 0.7, t);
    bp.frequency.linearRampToValueAtTime(f, t + 0.18);
    bp.Q.value = 0.9;
    const env = ctx.createGain();
    const level = 0.035 * (0.5 + 0.5 * k);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level, t + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(bp).connect(env).connect(this.master);
    src.start(t, Math.random() * 3, 0.5);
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
