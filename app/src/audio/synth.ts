/**
 * Procedural Web Audio foley synthesizer for the cold-drink workbench.
 * Generates water rinse, knife chop, blender motor + vortex, liquid pour, and serving chime
 * with zero external audio files.
 */
export class WorkbenchSynth {
  private ctx: AudioContext | null = null;
  private enabled = false;

  private noiseBuffer: AudioBuffer | null = null;
  private motorOsc: OscillatorNode | null = null;
  private motorSub: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;

  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterSource: AudioBufferSourceNode | null = null;

  private fountainGain: GainNode | null = null;
  private fountainSource: AudioBufferSourceNode | null = null;

  private bgmTimer = 1.2;
  private bgmChordIdx = 0;

  // Build the silent graph while the kitchen loads. Opening the device
  // synchronously from the first click can stall the camera transition.
  prepare():void {
    this.ensureContext();
    if(this.ctx?.state==='running') void this.ctx.suspend().catch(()=>{});
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      this.ctx?.resume().catch(() => {});
    } else {
      this.silence();
    }
  }

  isEnabled(): boolean {
    return this.enabled && this.ctx?.state==='running';
  }

  private ensureContext(): void {
    if (this.ctx) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;

      // White noise buffer (2 seconds looping)
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // Blender motor: fundamental + warm sub harmonic through low-pass
      const motorLP = ctx.createBiquadFilter();
      motorLP.type = 'lowpass';
      motorLP.frequency.value = 340;
      const motorGain = ctx.createGain();
      motorGain.gain.value = 0;
      motorLP.connect(motorGain);
      motorGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 68;
      osc.connect(motorLP);
      osc.start();

      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.value = 136;
      sub.connect(motorLP);
      sub.start();

      this.motorOsc = osc;
      this.motorSub = sub;
      this.motorGain = motorGain;

      // Water / pour noise layer
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = buf;
      waterSrc.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 1200;
      waterFilter.Q.value = 1.4;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0;

      waterSrc.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(ctx.destination);
      waterSrc.start();

      this.waterSource = waterSrc;
      this.waterFilter = waterFilter;
      this.waterGain = waterGain;

      // Spatial Pocket Park Fountain water murmur (modulated smoothly by player distance!)
      const fSrc = ctx.createBufferSource();
      fSrc.buffer = buf;
      fSrc.loop = true;
      const fFilter = ctx.createBiquadFilter();
      fFilter.type = 'bandpass';
      fFilter.frequency.value = 1050;
      fFilter.Q.value = 0.85;
      const fGain = ctx.createGain();
      fGain.gain.value = 0;
      fSrc.connect(fFilter);
      fFilter.connect(fGain);
      fGain.connect(ctx.destination);
      fSrc.start();
      this.fountainSource = fSrc;
      this.fountainGain = fGain;
    } catch {
      this.enabled = false;
    }
  }

  update(motorLevel: number, blendIntensity: number, water: string | null, flowStrength = 1): void {
    if (!this.enabled || !this.ctx || !this.motorGain || !this.motorOsc || !this.motorSub || !this.waterGain || !this.waterFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!motorLevel && !water) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.06);
      this.waterGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // 1. Motor rumble during blending
    const speedFactor = 0.85 + (blendIntensity / 100) * 0.45;
    const mVol = Math.max(0, Math.min(1, motorLevel)) * 0.045;
    this.motorOsc.frequency.setTargetAtTime((62 + 34 * motorLevel) * speedFactor, now, 0.05);
    this.motorSub.frequency.setTargetAtTime((124 + 68 * motorLevel) * speedFactor, now, 0.05);
    this.motorGain.gain.setTargetAtTime(mVol, now, 0.05);

    const frequency = water==='rinse' ? 1650 : water==='milk' ? 960 : 740;
    const gain = water==='rinse' ? .032 : water==='milk' ? .018 : water==='pour' ? .026 : 0;
    const flow = Number.isFinite(flowStrength) ? Math.max(0, Math.min(1, flowStrength)) : 0;
    this.waterFilter.frequency.setTargetAtTime(frequency * (0.65 + 0.35 * flow), now, .08);
    this.waterGain.gain.setTargetAtTime(gain * flow, now, .06);
  }

  playFruitDrop(strength: number): void {
    if (!this.enabled || !this.ctx || !this.noiseBuffer || !Number.isFinite(strength) || strength <= 0) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const force = Math.min(1, strength);
    const pitch = 0.92 + Math.random() * 0.16;

    // Soft pulp contact, then a brief resonance inside the hollow jug.
    const pulp = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), tap = ctx.createGain();
    pulp.buffer = this.noiseBuffer;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((1100 + 650 * force) * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(540, now + 0.036);
    tap.gain.setValueAtTime(0, now);
    tap.gain.linearRampToValueAtTime(0.095 * force, now + 0.002);
    tap.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    pulp.connect(filter).connect(tap).connect(ctx.destination);
    pulp.start(now, Math.random() * (this.noiseBuffer.duration - 0.04), 0.04);

    const jug = ctx.createOscillator(), ring = ctx.createGain();
    jug.frequency.setValueAtTime((380 + 70 * force) * pitch, now);
    jug.frequency.exponentialRampToValueAtTime(215 * pitch, now + 0.026);
    ring.gain.setValueAtTime(0, now);
    ring.gain.linearRampToValueAtTime(0.038 * force, now + 0.004);
    ring.gain.exponentialRampToValueAtTime(0.0001, now + 0.105);
    jug.connect(ring).connect(ctx.destination);
    jug.start(now);
    jug.stop(now + 0.105);
  }

  playPageTurn():void {
    if(!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const ctx=this.ctx, start=ctx.currentTime;
    const paper=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain();
    paper.buffer=this.noiseBuffer;
    filter.type='bandpass';filter.frequency.setValueAtTime(1500,start);
    filter.frequency.exponentialRampToValueAtTime(4800,start+.19);
    level.gain.setValueAtTime(0,start);
    level.gain.linearRampToValueAtTime(.048,start+.055);
    level.gain.linearRampToValueAtTime(.018,start+.11);
    level.gain.linearRampToValueAtTime(.035,start+.15);
    level.gain.linearRampToValueAtTime(0,start+.26);
    paper.connect(filter).connect(level).connect(ctx.destination);
    paper.start(start,0,.26);
  }

  playKnifeContact(material: 'fruit' | 'wood' | 'peel' | 'draw' | 'scrape' | 'plate', strength: number): void {
    if (!this.enabled || !Number.isFinite(strength) || strength <= 0) return;
    this.ensureContext();
    const ctx = this.ctx;
    const noise = this.noiseBuffer;
    if (!ctx || !noise) return;
    const now = ctx.currentTime;
    const force = Math.min(1, strength);
    const volume = 0.2 + 0.8 * force;
    const pitch = 0.97 + Math.random() * 0.06;

    // Reuse the noise bed. A fresh offset and a small shared pitch shift vary each stroke.
    const layer = (
      kind: 'noise' | 'tone', fromHz: number, toHz: number, level: number,
      attackMs: number, lengthMs: number, delayMs = 0,
    ) => {
      const start = now + delayMs / 1000;
      const end = start + lengthMs / 1000;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level * volume, start + attackMs / 1000);
      // Friction strokes arrive about 90 ms apart. Let their edges crossfade.
      if (kind === 'noise' && (material === 'draw' || material === 'scrape')) {
        gain.gain.linearRampToValueAtTime(0, end);
      } else {
        gain.gain.exponentialRampToValueAtTime(level * volume * 0.002, end);
      }
      gain.connect(ctx.destination);
      if (kind === 'noise') {
        const source = ctx.createBufferSource();
        source.buffer = noise;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 3;
        filter.frequency.setValueAtTime(fromHz * pitch, start);
        filter.frequency.exponentialRampToValueAtTime(toHz * pitch, end);
        source.connect(filter).connect(gain);
        source.start(start, Math.random() * (noise.duration - lengthMs / 1000), lengthMs / 1000);
      } else {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(fromHz * pitch, start);
        // Most of a damped pulse is heard early, especially the rising wet pop.
        osc.frequency.exponentialRampToValueAtTime(toHz * pitch, start + (end - start) * 0.32);
        osc.connect(gain);
        osc.start(start);
        osc.stop(end);
      }
    };

    switch (material) {
      case 'fruit':
        layer('noise', 780 + 500 * force, 340, 0.105, 4, 80);
        layer('tone', 245 + 70 * force, 105, 0.048, 3, 74);
        break;
      case 'peel':
        // Two staggered cracks as tension releases across the skin.
        layer('noise', 2780 + 940 * force, 1800, 0.22, 0.7, 24);
        layer('noise', 2300, 720, 0.135, 1, 36, 14 - 6 * force);
        break;
      case 'draw':
        layer('noise', 1350 + 840 * force, 840, 0.058, 14, 108);
        layer('tone', 410 + 120 * force, 1260, 0.022, 2, 35, 13 + Math.random() * 28);
        break;
      case 'wood':
        layer('noise', 1420 + 980 * force, 850, 0.175, 0.8, 24);
        layer('tone', 196, 182, 0.107, 1, 115);
        layer('tone', 478, 466, 0.05, 1, 62);
        break;
      case 'scrape':
        layer('noise', 710 + 360 * force, 450, 0.077, 12, 110);
        layer('noise', 1250, 650, 0.044, 4, 32, 32 + Math.random() * 26);
        break;
      case 'plate':
        layer('noise', 1200 + 600 * force, 620, 0.105, 2, 42);
        layer('tone', 1340, 1340, 0.045, 1, 160);
        layer('tone', 2280, 2280, 0.017, 1, 78);
        break;
    }
  }

  playSlice(comboIndex = 0): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const baseHz = 210 + comboIndex * 45;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.085);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playIceClink(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.07);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playJudge(perfect: boolean): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = perfect ? [587.33, 880] : [440, 554.37];
    notes.forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + idx * 0.055);
      gain.gain.setValueAtTime(0.05, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.055 + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.3);
    });
  }

  playOrderBell(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  playPickup(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playPlace(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.06);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playDash(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.16);
  }

  playAlarm(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, now + offset);
      gain.gain.setValueAtTime(0.03, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    });
  }

  playTrash(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.12);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playComboServe(combo: number): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const lift = Math.min(4, combo) * 35;
    [523.25 + lift, 659.25 + lift, 783.99 + lift, 1046.5 + lift].forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + idx * 0.065);
      gain.gain.setValueAtTime(0.05, now + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.065 + 0.36);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.38);
    });
  }

  playServeChime(): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 warm triad
    notes.forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + idx * 0.075);
      gain.gain.setValueAtTime(0.001, now + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.075 + 0.48);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.5);
    });
  }

  /** Whisper-soft tactile footstep tap (warm stone inside/sidewalk, slightly crisper on street). */
  playFootstep(onStreet = false): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (onStreet ? 680 : 480) + (Math.random() - 0.5) * 110;
    bp.Q.value = 2.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.042);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random() * 1.4, 0.05);
  }

  /** Cozy buoyant upward hop sound. */
  playJump(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.11);
    gain.gain.setValueAtTime(0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Soft cushioned landing thud. */
  playLand(hard = false): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hard ? 145 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
    gain.gain.setValueAtTime(hard ? 0.055 : 0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /** Delicate brass café shop-door chime when crossing the entrance threshold. */
  playDoorChime(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [1318.5, 987.77].forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + idx * 0.11);
      gain.gain.setValueAtTime(0.032, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + idx * 0.11 + 0.65);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.68);
    });
  }

  /** Crisp vintage brass bicycle bell (ding-ding!). */
  playBikeBell(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      [2160, 3240].forEach((hz, hi) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, now + offset);
        gain.gain.setValueAtTime(hi === 0 ? 0.042 : 0.018, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.0004, now + offset + 0.36);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.38);
      });
    });
  }

  /** Cozy ascending kitten chirp & warm purr when petting the café cat. */
  playCatPurr(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.27);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Delicate 2-note sunset sparrow flutter-chirp when birds take off. */
  playBirdChirp(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.09].forEach((offset, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const base = idx === 0 ? 1950 : 2250;
      osc.frequency.setValueAtTime(base, now + offset);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + offset + 0.055);
      gain.gain.setValueAtTime(0.022, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + offset + 0.075);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }

  /** Tactile soft wooden marimba click for subtle UI micro-feedback. */
  playUiTick(): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.032);
    gain.gain.setValueAtTime(0.026, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.038);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  /**
   * Gentle healing Lo-Fi Rhodes chord ambience (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
   * paired with distance-attenuated Pocket Park fountain water murmur.
   */
  stepAmbience(dt: number, outdoorsFactor = 0, fountainProximity = 0): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    if (this.fountainGain) {
      const targetWater = Math.max(0, Math.min(1, fountainProximity)) * 0.017;
      this.fountainGain.gain.setTargetAtTime(targetWater, this.ctx.currentTime, 0.18);
    }
    this.bgmTimer -= dt;
    if (this.bgmTimer > 0) return;
    this.bgmTimer = 4.4;

    const chords: number[][] = [
      [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      [164.81, 246.94, 293.66, 392.0],        // Em7
      [146.83, 220.0, 261.63, 329.63],        // Dm9
      [130.81, 196.0, 246.94, 329.63],        // Cmaj7
    ];
    const notes = chords[this.bgmChordIdx % chords.length]!;
    this.bgmChordIdx++;

    const now = this.ctx.currentTime;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = outdoorsFactor > 0.5 ? 580 : 960;
    lp.connect(this.ctx.destination);

    const vol = (outdoorsFactor > 0.5 ? 0.0085 : 0.0135);
    notes.forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, now + idx * 0.09);
      g.gain.setValueAtTime(0.0001, now + idx * 0.09);
      g.gain.linearRampToValueAtTime(vol, now + idx * 0.09 + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 3.9);
      osc.connect(g);
      g.connect(lp);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 4.1);
    });
  }

  silence(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.motorGain?.gain.setTargetAtTime(0, now, 0.04);
    this.waterGain?.gain.setTargetAtTime(0, now, 0.04);
    this.fountainGain?.gain.setTargetAtTime(0, now, 0.08);
  }

  dispose(): void {
    this.silence();
    this.motorOsc?.stop();
    this.motorSub?.stop();
    this.waterSource?.stop();
    this.fountainSource?.stop();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
