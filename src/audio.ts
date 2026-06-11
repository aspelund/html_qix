// Tiny WebAudio synth — no assets, all oscillators.
export class Sfx {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  muted = false
  private lastFuseTick = 0

  unlock() {
    if (this.ctx) return
    try {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.16
      this.master.connect(this.ctx.destination)
    } catch {
      this.ctx = null
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.5,
    when = 0,
    glideTo?: number
  ) {
    if (!this.ctx || !this.master || this.muted) return
    const t0 = this.ctx.currentTime + when
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    if (glideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, glideTo), t0 + dur)
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g).connect(this.master)
    osc.start(t0)
    osc.stop(t0 + dur + 0.05)
  }

  private noise(dur: number, vol = 0.4, when = 0) {
    if (!this.ctx || !this.master || this.muted) return
    const t0 = this.ctx.currentTime + when
    const len = Math.floor(this.ctx.sampleRate * dur)
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    const g = this.ctx.createGain()
    g.gain.value = vol
    const bp = this.ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 900
    bp.Q.value = 0.8
    src.connect(bp).connect(g).connect(this.master)
    src.start(t0)
  }

  start() {
    this.tone(220, 0.12, 'square', 0.25)
    this.tone(440, 0.12, 'square', 0.25, 0.09)
    this.tone(880, 0.3, 'square', 0.25, 0.18)
  }
  drawStart() {
    this.tone(660, 0.06, 'square', 0.18)
  }
  claim(big: boolean) {
    const notes = big ? [392, 523, 659, 784, 1046] : [392, 523, 659]
    notes.forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.32, i * 0.06))
    this.noise(0.18, 0.12)
  }
  death() {
    this.tone(220, 0.6, 'sawtooth', 0.4, 0, 40)
    this.noise(0.5, 0.35)
  }
  fuseTick(now: number) {
    if (now - this.lastFuseTick < 0.11) return
    this.lastFuseTick = now
    this.tone(1200 + Math.random() * 600, 0.04, 'square', 0.10)
  }
  levelClear() {
    ;[523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.34, i * 0.1))
  }
  orb(kind: 'gem' | 'life' | 'freeze') {
    if (kind === 'gem') {
      ;[880, 1175, 1760].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.3, i * 0.05))
    } else if (kind === 'life') {
      ;[523, 659, 784].forEach((f) => this.tone(f, 0.5, 'triangle', 0.22))
      this.tone(1046, 0.4, 'sine', 0.25, 0.12)
    } else {
      this.tone(1600, 0.5, 'sine', 0.22, 0, 320)
      this.tone(2200, 0.4, 'sine', 0.12, 0.06, 500)
    }
  }
  combo(n: number) {
    this.tone(440 + n * 140, 0.1, 'square', 0.2)
    this.tone(440 + n * 140, 0.1, 'square', 0.14, 0.07)
  }
  focusOn() {
    this.tone(300, 0.3, 'sine', 0.2, 0, 110)
  }
  focusOff() {
    this.tone(110, 0.22, 'sine', 0.16, 0, 280)
  }
  pickup(kind: 'surge' | 'shield' | 'phase') {
    if (kind === 'surge') {
      this.tone(300, 0.18, 'sawtooth', 0.22, 0, 1200)
    } else if (kind === 'shield') {
      this.tone(440, 0.25, 'triangle', 0.26)
      this.tone(660, 0.3, 'triangle', 0.2, 0.08)
    } else {
      this.tone(520, 0.4, 'sine', 0.2)
      this.tone(524, 0.4, 'sine', 0.2) // detuned pair → phasey shimmer
      this.tone(780, 0.3, 'sine', 0.12, 0.1)
    }
  }
  shieldBreak() {
    this.noise(0.3, 0.4)
    this.tone(220, 0.35, 'square', 0.22, 0, 90)
  }
  mineArm() {
    this.tone(1100, 0.06, 'square', 0.16)
    this.tone(1100, 0.06, 'square', 0.16, 0.12)
  }
  detonate() {
    this.noise(0.6, 0.55)
    this.tone(90, 0.6, 'sine', 0.5, 0, 30)
  }
  crush() {
    this.noise(0.15, 0.3)
    this.tone(500, 0.12, 'square', 0.2, 0.02, 700)
  }
  dash() {
    this.noise(0.25, 0.25)
    this.tone(1400, 0.28, 'sawtooth', 0.14, 0, 200)
  }
  fire() {
    this.tone(950, 0.16, 'square', 0.18, 0, 280)
  }
  split() {
    ;[392, 494, 587, 784].forEach((f) => this.tone(f, 0.7, 'sawtooth', 0.16))
  }
  gameOver() {
    ;[440, 349, 277, 220].forEach((f, i) => this.tone(f, 0.4, 'sawtooth', 0.25, i * 0.22))
    this.tone(110, 1.2, 'sine', 0.3, 0.9, 55)
  }
}
