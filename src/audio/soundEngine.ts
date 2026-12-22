// 纯程序化 Web Audio API 音效与环境底噪引擎（零外部音频文件依赖）

const audioStorageKey = 'frostline.audio'

export interface AmbientState {
  inBunker: boolean
  running: boolean
  generatorActive: boolean
  radioOnline: boolean
  radiationRate: number // μSv/h，用于驱动盖革计数器咔哒频率
}

interface SavedAudio {
  muted: boolean
  volume: number
}

function readAudioPref(): SavedAudio {
  try {
    const raw = window.localStorage.getItem(audioStorageKey)
    if (!raw) return { muted: false, volume: 0.35 }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null) {
      const rec = parsed as Record<string, unknown>
      const muted = typeof rec.muted === 'boolean' ? rec.muted : false
      const volume = typeof rec.volume === 'number' && Number.isFinite(rec.volume)
        ? Math.max(0, Math.min(1, rec.volume)) : 0.35
      return { muted, volume }
    }
  } catch { /* ignore storage restrictions */ }
  return { muted: false, volume: 0.35 }
}

function writeAudioPref(pref: SavedAudio) {
  try {
    window.localStorage.setItem(audioStorageKey, JSON.stringify(pref))
  } catch { /* ignore storage restrictions */ }
}

export class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private dieselGain: GainNode | null = null
  private radioGain: GainNode | null = null
  private muted: boolean
  private volume: number
  private nextGeiger = 0
  private lastPickaxe = 0

  constructor() {
    const pref = readAudioPref()
    this.muted = pref.muted
    this.volume = pref.volume
  }

  get isMuted() { return this.muted }
  get currentVolume() { return this.volume }

  unlock() {
    if (typeof window === 'undefined') return
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    if (!this.ctx) {
      try {
        this.ctx = new Ctor()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.muted ? 0 : this.volume
        this.master.connect(this.ctx.destination)
        this.noiseBuffer = this.createNoiseBuffer(this.ctx)
        this.setupAmbientBeds(this.ctx, this.master)
      } catch {
        this.ctx = null
        return
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  private setupAmbientBeds(ctx: AudioContext, destination: AudioNode) {
    // 1. 柴油发电机低沉嗡鸣（56Hz 锯齿波 + 28Hz 次低频正弦，经低通滤波）
    const dieselGain = ctx.createGain()
    dieselGain.gain.value = 0
    const dieselFilter = ctx.createBiquadFilter()
    dieselFilter.type = 'lowpass'
    dieselFilter.frequency.value = 128
    dieselFilter.Q.value = 1.6

    const saw = ctx.createOscillator()
    saw.type = 'sawtooth'
    saw.frequency.value = 56
    const sub = ctx.createOscillator()
    sub.type = 'sine'
    sub.frequency.value = 28
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 1.8
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 1.4
    lfo.connect(lfoGain).connect(saw.frequency)

    saw.connect(dieselFilter)
    sub.connect(dieselFilter)
    dieselFilter.connect(dieselGain).connect(destination)
    saw.start()
    sub.start()
    lfo.start()
    this.dieselGain = dieselGain

    // 2. 短波电台微弱电流底噪（带通白噪）
    if (this.noiseBuffer) {
      const radioGain = ctx.createGain()
      radioGain.gain.value = 0
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      src.loop = true
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = 1480
      band.Q.value = 4.2
      src.connect(band).connect(radioGain).connect(destination)
      src.start()
      this.radioGain = radioGain
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    writeAudioPref({ muted: this.muted, volume: this.volume })
    if (!muted) this.unlock()
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04)
    }
  }

  toggleMute() {
    this.setMuted(!this.muted)
    return this.muted
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume))
    if (this.volume > 0 && this.muted) this.muted = false
    writeAudioPref({ muted: this.muted, volume: this.volume })
    this.unlock()
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04)
    }
  }

  updateAmbient(now: number, ambient: AmbientState) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const dieselTarget = ambient.inBunker && ambient.running && ambient.generatorActive ? 0.14 : 0
    this.dieselGain?.gain.setTargetAtTime(dieselTarget, t, 0.35)
    const radioTarget = ambient.inBunker && ambient.running && ambient.radioOnline ? 0.032 : 0
    this.radioGain?.gain.setTargetAtTime(radioTarget, t, 0.4)

    // 盖革计数器咔哒声：按辐射剂量率触发随机间隔脉冲
    const rate = Math.max(0, ambient.radiationRate)
    if (rate > 0.6 && now >= this.nextGeiger) {
      this.geigerClick(Math.min(1, rate / 3.5))
      const meanMs = Math.max(140, 2600 / (rate + 0.35))
      this.nextGeiger = now + meanMs * (0.35 + Math.random() * 1.3)
    }
  }

  geigerClick(intensity = 0.5) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1900 + Math.random() * 1100, t)
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.009)
    gain.gain.setValueAtTime(0.055 + intensity * 0.05, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.011)
    osc.connect(gain).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.013)
  }

  pickaxe(now = performance.now()) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    if (now - this.lastPickaxe < 240) return
    this.lastPickaxe = now
    const t = this.ctx.currentTime
    // 金属镐头清脆撞击
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(780 + Math.random() * 160, t)
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.065)
    g.gain.setValueAtTime(0.16, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.075)
    // 岩石碎裂噪点
    this.noiseBurst(0.075, 420, 0.9, 0.14)
  }

  radioBurst() {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    this.noiseBurst(0.24, 1750, 3.8, 0.12)
    const carrier = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    carrier.type = 'sine'
    carrier.frequency.setValueAtTime(920, t)
    carrier.frequency.setValueAtTime(1180, t + 0.08)
    g.gain.setValueAtTime(0.045, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    carrier.connect(g).connect(this.master)
    carrier.start(t)
    carrier.stop(t + 0.23)
  }

  footstep(running: boolean) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const taps = running ? [0, 0.095] : [0]
    for (const offset of taps) {
      const t = this.ctx.currentTime + offset
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(running ? 145 : 105, t)
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.06)
      g.gain.setValueAtTime(running ? 0.16 : 0.085, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065)
      osc.connect(g).connect(this.master)
      osc.start(t)
      osc.stop(t + 0.07)
    }
  }

  gunshot(weapon: 'pistol' | 'shotgun' | 'rifle' = 'pistol') {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const heavy = weapon === 'shotgun'
    const t = this.ctx.currentTime
    // 枪口爆裂宽带噪点
    this.noiseBurst(heavy ? 0.24 : 0.14, heavy ? 520 : 920, 0.65, heavy ? 0.38 : 0.26)
    // 低频膛压冲击
    const thump = this.ctx.createOscillator()
    const tg = this.ctx.createGain()
    thump.type = 'sawtooth'
    thump.frequency.setValueAtTime(heavy ? 185 : 240, t)
    thump.frequency.exponentialRampToValueAtTime(36, t + (heavy ? 0.16 : 0.09))
    tg.gain.setValueAtTime(heavy ? 0.26 : 0.18, t)
    tg.gain.exponentialRampToValueAtTime(0.0001, t + (heavy ? 0.18 : 0.1))
    thump.connect(tg).connect(this.master)
    thump.start(t)
    thump.stop(t + 0.19)
    // 延迟机械拉栓/退壳声
    this.boltClick(heavy ? 0.23 : 0.15)
  }

  reload() {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    this.boltClick(0.01)
    this.boltClick(0.14)
    this.boltClick(0.28)
  }

  melee() {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    this.noiseBurst(0.11, 680, 1.2, 0.2)
    this.boltClick(0.02)
  }

  door() {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(160, t)
    osc.frequency.linearRampToValueAtTime(92, t + 0.14)
    g.gain.setValueAtTime(0.14, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.17)
  }

  alarm() {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(440, t + i * 0.26)
      osc.frequency.linearRampToValueAtTime(360, t + i * 0.26 + 0.18)
      g.gain.setValueAtTime(0.09, t + i * 0.26)
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.26 + 0.2)
      osc.connect(g).connect(this.master)
      osc.start(t + i * 0.26)
      osc.stop(t + i * 0.26 + 0.21)
    }
  }

  private boltClick(delay: number) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1420, t)
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.025)
    g.gain.setValueAtTime(0.09, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.03)
  }

  private noiseBurst(duration: number, freq: number, q: number, peak: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = freq
    filter.Q.value = q
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(peak, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    src.connect(filter).connect(g).connect(this.master)
    src.start(t, Math.random() * 0.8, duration + 0.02)
  }
}

export const soundEngine = new SoundEngine()
