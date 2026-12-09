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

  private lastChopAt = -1;
  private lastServedAt = -1;
  private bgmTimer = 1.2;
  private bgmChordIdx = 0;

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
    return this.enabled;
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

  update(t: number, running: boolean, motorLevel: number, blendIntensity: number): void {
    if (!this.enabled || !this.ctx || !this.motorGain || !this.motorOsc || !this.motorSub || !this.waterGain || !this.waterFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!running) {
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

    // 2. Water rinse (1.45..3.95) & Milk/Shake pour (15.5..19.2 and 27.6..29.6)
    const rinsing = t >= 1.45 && t <= 3.95 ? Math.sin(((t - 1.45) / 2.5) * Math.PI) : 0;
    const milkPour = t >= 15.6 && t <= 19.0 ? 0.65 : 0;
    const shakePour = t >= 27.6 && t <= 29.7 ? 0.85 : 0;
    const fluidVol = Math.max(rinsing * 0.032, milkPour * 0.022, shakePour * 0.028);

    const freq = shakePour > 0 ? 740 : milkPour > 0 ? 960 : 1650;
    this.waterFilter.frequency.setTargetAtTime(freq, now, 0.08);
    this.waterGain.gain.setTargetAtTime(fluidVol, now, 0.06);

    // 3. Crisp chop pulse when knife slices down (~6.05s)
    if (t >= 5.95 && t <= 6.25 && Math.abs(t - this.lastChopAt) > 1.5) {
      this.lastChopAt = t;
      this.playChop();
    }

    // 4. Warm chime when cup finishes (~35.5s)
    if (t >= 35.4 && t <= 35.85 && Math.abs(t - this.lastServedAt) > 2.0) {
      this.lastServedAt = t;
      this.playServeChime();
    }
  }

  playKnifeContact(material:'fruit'|'wood', strength:number):void {
    if(!this.enabled) return;
    this.ensureContext();
    const ctx=this.ctx;
    if(!ctx) return;
    const wood=material==='wood';
    const duration=wood?.085:.055;
    const audio=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
    const data=audio.getChannelData(0);
    for(let i=0;i<data.length;i++) {
      const t=i/ctx.sampleRate;
      const noise=(Math.random()*2-1)*Math.exp(-t*(wood?260:90));
      const ring=wood?Math.sin(t*2*Math.PI*195)*Math.exp(-t*44)+.32*Math.sin(t*2*Math.PI*485)*Math.exp(-t*75):0;
      data[i]=(noise*.52+ring)*(.08+.16*strength);
    }
    const source=ctx.createBufferSource();source.buffer=audio;
    const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=wood?1800:3300;
    source.connect(filter);filter.connect(ctx.destination);source.start();
    source.onended=()=>{source.disconnect();filter.disconnect();};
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

  private playChop(): void {
    this.playSlice(0);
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
