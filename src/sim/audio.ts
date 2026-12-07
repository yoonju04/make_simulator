export class EvSoundEngine {
  private ctx: AudioContext | null = null;
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private enabled = false;

  public setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } else if (this.motorGain && this.ctx) {
      this.motorGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public isEnabled() {
    return this.enabled;
  }

  private init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    // Dual harmonic EV inverter whine (fundamental + fifth harmonic)
    this.motorOsc1 = this.ctx.createOscillator();
    this.motorOsc1.type = 'sine';
    this.motorOsc1.frequency.value = 140;

    this.motorOsc2 = this.ctx.createOscillator();
    this.motorOsc2.type = 'triangle';
    this.motorOsc2.frequency.value = 280;

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.22;

    this.motorOsc1.connect(filter);
    this.motorOsc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(this.motorGain);
    this.motorGain.connect(this.ctx.destination);

    this.motorOsc1.start();
    this.motorOsc2.start();
  }

  public updateDrivetrain(speedKmh: number, powerKw: number) {
    if (!this.enabled || !this.ctx || !this.motorOsc1 || !this.motorOsc2 || !this.motorGain) return;
    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, Math.abs(speedKmh) / 120);
    const loadNorm = Math.min(1, Math.abs(powerKw) / 400);

    const baseFreq = 115 + speedNorm * 520;
    this.motorOsc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.motorOsc2.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.06);

    const targetGain = speedNorm > 0.01 ? 0.015 + speedNorm * 0.032 + loadNorm * 0.025 : 0;
    this.motorGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public playMechanicalClick(pitch = 420) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.52, now + 0.065);

    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
