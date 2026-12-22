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
export type AmbienceBed = 'lobby' | 'night' | 'quiet' | 'delft' | 'sublime' | 'theater' | 'temple';
/** 'boardwalk': out in the open on the floating world's decks, or its garden's earth (setFloatingWorld). */
export type FootstepSurface = 'stone' | 'water' | 'wood' | 'boardwalk';
type BedId = AmbienceBed;

interface Bed {
  gain: GainNode;
  stop: () => void;
}

interface TempleSound {
  sea: GainNode;
  birds: GainNode;
  choir: GainNode;
  /** Where the sea and the grove lie, for the way the visitor faces. */
  seaPan: StereoPannerNode;
  birdsPan: StereoPannerNode;
  /** The recordings' inputs, before any filtering. */
  inputs: { sea: AudioNode; birds: AudioNode; choir: AudioNode };
  loading: boolean;
}

/** The floating world: everything goes through `gain` and `muffle` (the cloth one hears it through). */
interface FloatingSound {
  gain: GainNode;
  muffle: BiquadFilterNode;
  level: number;
  /** The recorded sea and rain, silent until loaded. */
  sea: GainNode;
  rain: GainNode;
  phrases: AudioBuffer[];
  steps: AudioBuffer[];
  creaks: AudioBuffer[];
  storm: number;
  surf: number;
  earth: boolean;
  lastStep: number;
  loading: boolean;
}

interface TheaterSound {
  gain: GainNode;
  hall: ConvolverNode;
  music: GainNode;
  muffle: BiquadFilterNode;
  steps: AudioBuffer[];
  creaks: AudioBuffer[];
  hinge: AudioBuffer | null;
  pieces: AudioBuffer[];
  door: number;
  musicLevel: number;
  level: number;
  lastStep: number;
  loading: boolean;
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
  /** The floating world's sea, heard through the cloth (see setShore). */
  private shore: FloatingSound | null = null;
  /** The theatre: its own long, dark reverb, recorded steps and creaks, and the far harpsichord (see theaterBed). */
  private theater: TheaterSound | null = null;
  /** The sanctuary: the sea to the west, the orchard's birds to the east, voices far off in the chapel (see templeBed). */
  private temple: TempleSound | null = null;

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
    this.beds.set('theater', this.theaterBed());
    this.beds.set('temple', this.templeBed());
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
    if (surface === 'boardwalk') {
      this.boardwalkStep(intensity);
      return;
    }
    if (surface === 'wood') {
      if (this.theater?.steps.length) this.woodStep(intensity);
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
   * The sanctuary's sound, all CC0 field recordings (src/content/sounds.json, scripts/cut-temple.py): a calm
   * shore through the west arm, the birds of an orchard through the east, and now and then, from the chapel,
   * a choir singing in a church in Rome, heard mostly as the great hall's own echo. Loaded on first entry
   * (setTemple), which also balances them by where the visitor stands.
   */
  private templeBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    const hall = ctx.createConvolver();
    hall.buffer = this.impulse(5.5, 2.6, 4200);
    const hallOut = ctx.createGain();
    hallOut.gain.value = 0.7;
    hall.connect(hallOut).connect(gain);
    const branch = (dry: number, wet: number, cut: number) => {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cut;
      const level = ctx.createGain();
      level.gain.value = 0;
      const pan = ctx.createStereoPanner();
      const d = ctx.createGain();
      d.gain.value = dry;
      const w = ctx.createGain();
      w.gain.value = wet;
      lp.connect(level).connect(pan);
      pan.connect(d).connect(gain);
      pan.connect(w).connect(hall);
      return { lp, level, pan };
    };
    const sea = branch(1, 0.25, 6000);
    const birds = branch(0.9, 0.3, 9000);
    const choir = branch(0.12, 0.9, 2600);
    this.temple = {
      sea: sea.level, birds: birds.level, choir: choir.level, seaPan: sea.pan, birdsPan: birds.pan,
      inputs: { sea: sea.lp, birds: birds.lp, choir: choir.lp }, loading: false,
    };
    return { gain, stop: () => {} };
  }

  /** Levels in the sanctuary (each 0 … 1) by where the visitor stands, and where sea and grove lie to them (−1 left … 1 right). */
  setTemple(sea: number, birds: number, choir: number, seaPan: number) {
    const ctx = this.ctx;
    const t = this.temple;
    if (!ctx || !t) return;
    if (!t.loading) {
      t.loading = true;
      const get = (f: string) =>
        fetch(fresh(`sounds/${f}.mp3`))
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(f))))
          .then((b) => ctx.decodeAudioData(b))
          .catch(() => null);
      const play = (b: AudioBuffer | null, to: AudioNode, at = Math.random()) => {
        if (!b) return null;
        const src = ctx.createBufferSource();
        src.buffer = b;
        src.connect(to);
        src.start(0, at * b.duration);
        return src;
      };
      for (const id of ['sea', 'birds'] as const)
        get(`temple-${id}`).then((b) => {
          const src = play(b, t.inputs[id]);
          if (src) src.loop = true;
        });
      // The choir sings its piece, then leaves the hall to the sea and the birds for a while.
      get('temple-choir').then((b) => {
        if (!b) return;
        const sing = () => {
          if (!this.audible('temple')) return void setTimeout(sing, 3000);
          play(b, t.inputs.choir, 0)!.onended = () => setTimeout(sing, 22000 + Math.random() * 20000);
        };
        setTimeout(sing, 5000);
      });
    }
    const now = ctx.currentTime;
    t.sea.gain.setTargetAtTime(0.75 * sea, now, 0.4);
    t.birds.gain.setTargetAtTime(0.6 * birds, now, 0.4);
    t.choir.gain.setTargetAtTime(0.7 * choir, now, 0.6);
    t.seaPan.pan.setTargetAtTime(0.75 * seaPan, now, 0.2);
    t.birdsPan.pan.setTargetAtTime(-0.75 * seaPan, now, 0.2);
  }

  /**
   * The floating world's sound: waves breaking on an open beach, and at the bridge the shower on the
   * water, both CC0 field recordings, looped, with nothing synthesised over them. Now and then, far off, one
   * low phrase on a shakuhachi, and a long silence (src/content/sounds.json,
   * scripts/cut-ukiyo.py). Not a bed: it rises layer by layer through the hall
   * of cloth, muffled at first as if heard through it, and is fully open on
   * the boardwalk (setShore); each station then has its own share of surf and
   * rain (setFloatingWorld).
   */
  private shoreLayer(): FloatingSound {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 500;
    muffle.Q.value = 0.4;
    gain.connect(muffle).connect(this.master!);
    const out = (level: number) => {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(gain);
      return g;
    };
    const layer: FloatingSound = {
      gain, muffle, level: 0, sea: out(0.7), rain: out(0),
      phrases: [], steps: [], creaks: [], storm: 0, surf: 0, earth: false, lastStep: -1, loading: false,
    };

    // The shakuhachi: a phrase, somewhere across the water, then half a minute and more of nothing.
    let last = -1;
    const phrase = () => {
      if (!this.ctx) return;
      let wait = 4;
      if (layer.level > 0.9 && layer.phrases.length) {
        let k = Math.floor(Math.random() * layer.phrases.length);
        if (k === last) k = (k + 1) % layer.phrases.length;
        last = k;
        const src = ctx.createBufferSource();
        src.buffer = layer.phrases[k];
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        const dry = ctx.createGain();
        dry.gain.value = 0.1 * (1 - 0.5 * layer.storm);
        const wet = ctx.createGain();
        wet.gain.value = 0.32 * (1 - 0.5 * layer.storm);
        const p = ctx.createStereoPanner();
        p.pan.value = Math.random() * 1.2 - 0.6;
        src.connect(lp).connect(p);
        p.connect(dry).connect(gain);
        p.connect(wet).connect(this.reverb!);
        src.start();
        wait = src.buffer!.duration + 24 + Math.random() * 22;
      }
      setTimeout(phrase, wait * 1000);
    };
    setTimeout(phrase, 9000);
    return layer;
  }

  /** How near the floating world's sea is, 0 (unheard) … 1 (on the boardwalk). Opens up as it grows. */
  setShore(k: number) {
    const sh = this.shore;
    if (!this.ctx || !sh) return;
    const t = this.ctx.currentTime;
    if (k > 0) this.loadFloatingWorld();
    sh.level = k;
    sh.gain.gain.setTargetAtTime(Math.min(1, k * 1.05), t, 0.35);
    sh.muffle.frequency.setTargetAtTime(380 + 9000 * k * k * k, t, 0.35);
  }

  /** Loads the floating world's recordings, once, as the visitor nears the cloth. */
  private loadFloatingWorld() {
    const sh = this.shore;
    const ctx = this.ctx;
    if (!sh || !ctx || sh.loading) return;
    sh.loading = true;
    const counts = sprites as { theaterSteps?: number; theaterCreaks?: number; ukiyoShakuhachi?: number };
    const get = (f: string) =>
      fetch(fresh(`sounds/${f}.mp3`))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(f))))
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => null);
    const all = (prefix: string, n = 0) => Promise.all(Array.from({ length: n }, (_, i) => get(`${prefix}-${i + 1}`))).then((b) => b.filter((x): x is AudioBuffer => !!x));
    const loop = (buffer: AudioBuffer | null, to: AudioNode) => {
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(to);
      src.start(0, Math.random() * buffer.duration);
    };
    get('ukiyo-sea').then((b) => loop(b, sh.sea));
    get('ukiyo-rain').then((b) => loop(b, sh.rain));
    all('ukiyo-shakuhachi', counts.ukiyoShakuhachi).then((b) => (sh.phrases = b));
    // The boots and creaking boards are the theatre's; out here nothing answers them.
    all('theater-step', counts.theaterSteps).then((b) => (sh.steps = b));
    all('theater-creak', counts.theaterCreaks).then((b) => (sh.creaks = b));
  }

  /**
   * Where the visitor stands in the floating world: `storm`, how far into the shower (0 … 1); `surf`, how
   * near the great rollers; `earth`, on the garden's ground instead of boards.
   */
  setFloatingWorld(storm: number, surf: number, earth: boolean) {
    const sh = this.shore;
    if (!this.ctx || !sh) return;
    sh.earth = earth;
    if (Math.abs(storm - sh.storm) < 0.01 && Math.abs(surf - sh.surf) < 0.01) return;
    sh.storm = storm;
    sh.surf = surf;
    const t = this.ctx.currentTime;
    sh.rain.gain.setTargetAtTime(1.1 * storm, t, 0.5);
    sh.sea.gain.setTargetAtTime((0.7 + 0.7 * surf) * (1 - 0.55 * storm) * (earth ? 0.6 : 1), t, 0.6);
  }

  /**
   * A step on the open boards: a dull, low knock with the plank's own hollow note under it (there is only
   * water below), and now and then a board that gives; or a soft one on the garden's packed earth.
   */
  private boardwalkStep(intensity: number) {
    const sh = this.shore;
    const ctx = this.ctx!;
    if (!sh?.steps.length) return;
    const t = ctx.currentTime;
    let k = Math.floor(Math.random() * sh.steps.length);
    if (k === sh.lastStep) k = (k + 1) % sh.steps.length;
    sh.lastStep = k;
    const level = 0.8 + intensity * 0.4;
    // The recorded boot, slowed and dulled: only its weight is left, not the heel's click.
    const src = ctx.createBufferSource();
    src.buffer = sh.steps[k];
    src.playbackRate.value = (sh.earth ? 0.72 : 0.74) + Math.random() * 0.1;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = sh.earth ? 420 : 850;
    tone.Q.value = 0.4;
    const env = ctx.createGain();
    env.gain.value = (sh.earth ? 0.26 : 0.34) * level;
    src.connect(tone).connect(env).connect(this.master!);
    src.start(t);
    if (sh.earth) return;
    // The plank: a short low note, each board a little different, dying at once.
    const f = 105 + Math.random() * 45;
    for (const [ratio, amp, decay] of [[1, 0.16, 0.13], [2.3, 0.05, 0.07]] as const) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f * ratio * 1.12, t);
      o.frequency.exponentialRampToValueAtTime(f * ratio, t + 0.05);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(amp * level, t + 0.012);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + decay);
      o.connect(e).connect(this.master!);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
    if (sh.creaks.length && Math.random() < 0.1) {
      const c = ctx.createBufferSource();
      c.buffer = sh.creaks[Math.floor(Math.random() * sh.creaks.length)];
      c.playbackRate.value = 0.8 + Math.random() * 0.2;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.value = 0.07;
      c.connect(lp).connect(g).connect(this.master!);
      c.start(t + 0.04);
    }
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

  // ---- the theatre ---------------------------------------------------------

  /**
   * The empty theatre: a deep, dark hush with a long tail (a big wooden room, every surface soft with
   * age), a floorboard creaking somewhere in the dark now and then, and far off, as if from behind
   * the stage, a harpsichord. All recorded (src/content/sounds.json, scripts/cut-theater.py):
   * footsteps in boots on wood and floorboard creaks (CC0, Freesound), and two pieces on a
   * harpsichord (CC0, Wikimedia Commons), loaded the first time the visitor comes this way.
   * Behind the door at the top of the corridor the music is muffled (setTheater: door); at the
   * Night Watch, as the house goes dark, it fades away (setTheater: music).
   */
  private theaterBed(): Bed {
    const ctx = this.ctx!;
    const gain = this.bedGain();
    // The hall's tail: longer and darker than the museum's, and the dry sound kept low under it.
    const hall = ctx.createConvolver();
    hall.buffer = this.impulse(4.6, 3.2, 2600);
    const hallOut = ctx.createGain();
    hallOut.gain.value = 0.8;
    hall.connect(hallOut).connect(gain);
    // Room tone: the low breath of a big closed room, barely there.
    const air = this.loopNoise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(airGain.gain);
    lfo.start();
    air.connect(lp).connect(airGain).connect(gain);
    // The harpsichord: muffled through the door, dulled by distance, mostly heard as the hall's tail.
    const music = ctx.createGain();
    music.gain.value = 0;
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 420;
    muffle.Q.value = 0.5;
    const far = ctx.createBiquadFilter();
    far.type = 'highshelf';
    far.frequency.value = 3000;
    far.gain.value = -8;
    const dry = ctx.createGain();
    dry.gain.value = 0.22;
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    music.connect(muffle).connect(far);
    far.connect(dry).connect(gain);
    far.connect(wet).connect(hall);
    const t: TheaterSound = { gain, hall, music, muffle, steps: [], creaks: [], hinge: null, pieces: [], door: 0, musicLevel: 1, level: 0, lastStep: -1, loading: false };
    this.theater = t;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let playing: AudioBufferSourceNode | null = null;
    let piece = 0;
    // One piece, then a long silence, then the other.
    const next = (delay: number) => {
      timers[0] = setTimeout(() => {
        if (!this.ctx) return;
        if (!this.audible('theater') || !t.pieces.length) return next(2000);
        const src = ctx.createBufferSource();
        src.buffer = t.pieces[piece % t.pieces.length];
        piece++;
        src.connect(music);
        src.start();
        playing = src;
        src.onended = () => {
          if (playing === src) playing = null;
          next(9000 + Math.random() * 9000);
        };
      }, delay);
    };
    next(1500);
    // Creaks, somewhere off in the dark: mostly reverb, panned anywhere.
    const creak = () => {
      timers[1] = setTimeout(creak, 6000 + Math.random() * 12000);
      if (!this.audible('theater') || !t.creaks.length) return;
      const src = ctx.createBufferSource();
      src.buffer = t.creaks[Math.floor(Math.random() * t.creaks.length)];
      src.playbackRate.value = 0.8 + Math.random() * 0.3;
      const level = ctx.createGain();
      level.gain.value = 0.05 + Math.random() * 0.06;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.8 - 0.9;
      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.value = 2200;
      src.connect(lp2).connect(level).connect(pan);
      pan.connect(gain);
      const send = ctx.createGain();
      send.gain.value = 2.2;
      level.connect(send).connect(hall);
      src.start();
    };
    timers[1] = setTimeout(creak, 4000);
    return {
      gain,
      stop: () => {
        air.stop();
        lfo.stop();
        playing?.stop();
        timers.forEach(clearTimeout);
      },
    };
  }

  /** Loads the theatre's recordings, once, the first time the visitor heads its way. */
  loadTheater() {
    const t = this.theater;
    const ctx = this.ctx;
    if (!t || !ctx || t.loading) return;
    t.loading = true;
    const counts = sprites as { theaterSteps?: number; theaterCreaks?: number };
    const get = (f: string) =>
      fetch(fresh(`sounds/${f}.mp3`))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(f))))
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => null);
    const all = (prefix: string, n = 0) => Promise.all(Array.from({ length: n }, (_, i) => get(`${prefix}-${i + 1}`))).then((b) => b.filter((x): x is AudioBuffer => !!x));
    all('theater-step', counts.theaterSteps).then((b) => (t.steps = b));
    all('theater-creak', counts.theaterCreaks).then((b) => (t.creaks = b));
    get('theater-hinge').then((b) => (t.hinge = b));
    // The shorter, darker piece first.
    Promise.all([get('harpsichord-k87'), get('harpsichord-aria')]).then((b) => (t.pieces = b.filter((x): x is AudioBuffer => !!x)));
  }

  /**
   * The theatre's state for its sound: door, 0 (shut, the visitor in the corridor behind it) … 1
   * (open, or in the house); music, its level (0 at the Night Watch, as the house goes dark).
   */
  setTheater(door: number, music: number) {
    const t = this.theater;
    if (!this.ctx || !t) return;
    const now = this.ctx.currentTime;
    if (Math.abs(door - t.door) > 0.01) {
      t.door = door;
      t.muffle.frequency.setTargetAtTime(420 + 5600 * door * door, now, 0.25);
    }
    // Through the door the music is a murmur, louder once it opens.
    const level = 0.5 * music * (0.35 + 0.65 * door);
    if (Math.abs(level - t.level) > 0.004) {
      t.music.gain.setTargetAtTime(level, now, music < t.musicLevel ? 1.6 : 0.8);
      t.level = level;
      t.musicLevel = music;
    }
  }

  /** A step in boots on the theatre's boards: never the same take twice running, a little varied. */
  private woodStep(intensity: number) {
    const t = this.theater!;
    const ctx = this.ctx!;
    let k = Math.floor(Math.random() * t.steps.length);
    if (k === t.lastStep) k = (k + 1) % t.steps.length;
    t.lastStep = k;
    const src = ctx.createBufferSource();
    src.buffer = t.steps[k];
    src.playbackRate.value = 0.92 + Math.random() * 0.12;
    const env = ctx.createGain();
    env.gain.value = 0.32 + intensity * 0.2;
    src.connect(env).connect(this.master!);
    // The hall answers every step.
    const send = ctx.createGain();
    send.gain.value = 0.55;
    env.connect(send).connect(t.hall);
    src.start();
  }

  /**
   * A candle in the house going out, `far` metres off: a soft breath of air, low and short, heard mostly
   * through the hall's tail (the house is behind the visitor at the Night Watch).
   */
  candleOut(pan: number, far: number) {
    const t = this.theater;
    const ctx = this.ctx;
    if (!t || !ctx || !this.noise || !this.audible('theater')) return;
    const now = ctx.currentTime + far / 340;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.22);
    bp.Q.value = 0.8;
    const env = ctx.createGain();
    const level = 0.05 / (1 + far / 8);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(level, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(bp).connect(env).connect(p).connect(t.gain);
    const send = ctx.createGain();
    send.gain.value = 3;
    env.connect(send).connect(t.hall);
    src.start(now, Math.random() * 3, 0.32);
  }

  /** The door at the top of the corridor swinging on its old hinges: slow and low opening, a soft thud shutting. */
  theaterDoor(opening: boolean) {
    const t = this.theater;
    const ctx = this.ctx;
    if (!t || !ctx || !this.master) return;
    const now = ctx.currentTime;
    if (t.hinge) {
      const src = ctx.createBufferSource();
      src.buffer = t.hinge;
      src.playbackRate.value = opening ? 0.62 : 0.75;
      const env = ctx.createGain();
      env.gain.value = opening ? 0.22 : 0.14;
      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.value = 1800;
      src.connect(lp2).connect(env).connect(this.master);
      const send = ctx.createGain();
      send.gain.value = 0.8;
      env.connect(send).connect(t.hall);
      src.start(now);
    }
    if (!opening) {
      // The leaf meeting its frame: a dull wooden knock.
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, now + 1.5);
      o.frequency.exponentialRampToValueAtTime(60, now + 1.75);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, now + 1.5);
      e.gain.exponentialRampToValueAtTime(0.25, now + 1.51);
      e.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      o.connect(e).connect(this.master);
      const send = ctx.createGain();
      send.gain.value = 0.6;
      e.connect(send).connect(t.hall);
      o.start(now + 1.5);
      o.stop(now + 1.85);
    }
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

  /** A reverb's impulse: decaying noise; with damping (Hz), the tail grows darker as it dies, as in a room of wood and cloth. */
  private impulse(seconds: number, decay: number, damping = 0): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buf.getChannelData(c);
      let y = 0;
      for (let i = 0; i < len; i++) {
        const x = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        if (!damping) {
          data[i] = x;
          continue;
        }
        // A one-pole low-pass whose cut-off falls from damping toward a fifth of it over the tail.
        const fc = damping * (1 - 0.8 * (i / len));
        const a = Math.exp((-2 * Math.PI * fc) / ctx.sampleRate);
        y = (1 - a) * x + a * y;
        data[i] = y * 3;
      }
    }
    return buf;
  }
}

export const ambience = new Ambience();
