/**
 * Cross-platform sensory feedback for physical and chemical events (26.66). The core decides what happens; this
 * module only makes a real event felt and heard on the device:
 *
 * - on the Android app, `window.VeloPhiAndroid.haptic(ms, amplitude)` drives the system vibrator with graded
 *   intensity (a light snap is not the same as a blown stopper); on other touch browsers `navigator.vibrate` is used;
 * - a small WebAudio synth produces short, unobtrusive sounds from the same event — no audio assets, no network,
 *   no sound on desktop unless the user enables it;
 * - every channel is throttled separately per event kind so a stream of per-frame events never turns into a buzz,
 *   and everything is silent when the user switches it off in settings.
 *
 * Nothing here changes a simulated quantity or an effect the core reports.
 */
import { settings } from '../app/settings'

export type FeedbackKind =
  | 'impact' | 'snap' | 'pour' | 'drop' | 'ignite' | 'pop' | 'explosion' | 'crack' | 'boil' | 'tick'
  | 'friction' | 'slosh'

/** Perceived contact material of a physical collision, used to pick the sound timbre. */
export type ImpactMaterial = 'metal' | 'glass' | 'wood' | 'rubber' | 'stone'

export interface FeedbackProfile {
  /** Vibration duration (ms) at full intensity. */
  ms: number
  /** Vibration amplitude (0 … 255) at full intensity. */
  amp: number
  /** Minimum interval between two vibrations of this kind (ms). */
  gap: number
  /** Optional waveform envelope [timings(ms), amplitudes(0…255)] for a double-tap / rebound feel. */
  waveform?: readonly [readonly number[], readonly number[]]
}

/** Graded vibration profiles: a tap, a snap, a bang and a crack all feel different in the hand. */
export const PROFILES: Record<FeedbackKind, FeedbackProfile> = {
  impact: { ms: 26, amp: 150, gap: 65, waveform: [[0, 14, 30], [150, 68, 0]] },
  snap: { ms: 12, amp: 70, gap: 70 },
  pour: { ms: 14, amp: 45, gap: 420 },
  drop: { ms: 8, amp: 40, gap: 90 },
  ignite: { ms: 22, amp: 95, gap: 300, waveform: [[0, 20, 45], [60, 95, 0]] },
  pop: { ms: 34, amp: 180, gap: 120, waveform: [[0, 12, 34], [180, 75, 0]] },
  explosion: { ms: 65, amp: 255, gap: 240, waveform: [[0, 18, 42, 90], [255, 140, 60, 0]] },
  crack: { ms: 50, amp: 220, gap: 240, waveform: [[0, 9, 22, 50], [220, 190, 95, 0]] },
  boil: { ms: 6, amp: 28, gap: 260 },
  tick: { ms: 6, amp: 35, gap: 55 },
  friction: { ms: 10, amp: 24, gap: 140 },
  slosh: { ms: 12, amp: 30, gap: 180 }
}

/** Envelope for one event, ready for the Android waveform vibrator. */
export function hapticPattern(kind: FeedbackKind, intensity = 1): { timings: number[]; amplitudes: number[] } {
  const p = PROFILES[kind]
  const s = strengthOf(intensity)
  if (!p.waveform) {
    const one = hapticOf(kind, s)
    return { timings: [one.ms], amplitudes: [one.amp] }
  }
  const [times, amps] = p.waveform
  return {
    timings: times.map(t => Math.round(Math.max(4, t * (0.55 + 0.45 * s)))),
    amplitudes: amps.map(a => Math.round(Math.max(0, Math.min(255, a * (0.3 + 0.7 * s)))))
  }
}

/** Clamp event strength to 0 … 1. */
export function strengthOf(intensity: number): number {
  return Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0
}

/** Vibration parameters for one event; amplitude and duration both scale with intensity. */
export function hapticOf(kind: FeedbackKind, intensity = 1): { ms: number; amp: number } {
  const p = PROFILES[kind]
  const s = strengthOf(intensity)
  return { ms: Math.round(Math.max(4, p.ms * (0.4 + 0.6 * s))), amp: Math.round(Math.max(20, p.amp * (0.35 + 0.65 * s))) }
}

interface AndroidHapticBridge {
  haptic(ms: number, amplitude: number): void
  hapticPattern?(timings: number[], amplitudes: number[]): void
}

function bridge(): AndroidHapticBridge | null {
  if (typeof window === 'undefined') return null
  const b = (window as unknown as { VeloPhiAndroid?: AndroidHapticBridge }).VeloPhiAndroid
  return b && typeof b.haptic === 'function' ? b : null
}

type AudioCtor = typeof AudioContext

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

/** A short synthesised sound for one event; all voices are built from oscillators and filtered noise. */
export function playSound(ctx: AudioContext, kind: FeedbackKind, intensity: number, material: ImpactMaterial = 'stone'): void {
  const s = strengthOf(intensity)
  if (s <= 0) return
  const t = ctx.currentTime
  const gain = ctx.createGain()
  gain.connect(ctx.destination)
  const master = 0.16 * (0.35 + 0.65 * s)
  const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t + delay)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + delay + dur)
    g.gain.setValueAtTime(0.0001, t + delay)
    g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
    o.connect(g); g.connect(gain); o.start(t + delay); o.stop(t + delay + dur + 0.02)
  }
  const noise = (dur: number, freq: number, q: number, vol: number, delay = 0) => {
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur))
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.5)
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    src.buffer = buf
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
    g.gain.value = vol
    src.connect(f); f.connect(g); g.connect(gain); src.start(t + delay)
  }
  gain.gain.value = master
  switch (kind) {
    case 'impact': {
      // Each material rings differently: glass is bright, metal has an overtone, wood is hollow, rubber is muted.
      const m = {
        glass: { base: 760, end: 420, dur: 0.14, type: 'sine' as OscillatorType, nf: 3400, q: 2.4, nv: 0.45, over: 1.51 },
        metal: { base: 520, end: 260, dur: 0.19, type: 'triangle' as OscillatorType, nf: 2400, q: 3.2, nv: 0.38, over: 2.41 },
        wood: { base: 215, end: 95, dur: 0.075, type: 'triangle' as OscillatorType, nf: 680, q: 1.1, nv: 0.55, over: 1.0 },
        rubber: { base: 160, end: 68, dur: 0.06, type: 'sine' as OscillatorType, nf: 420, q: 0.7, nv: 0.22, over: 1.0 },
        stone: { base: 310, end: 120, dur: 0.09, type: 'sine' as OscillatorType, nf: 1300, q: 1.3, nv: 0.5, over: 1.0 }
      }[material]
      tone(m.base * (0.85 + 0.3 * s), m.end, m.dur, m.type, 0.75)
      if (m.over !== 1) tone(m.base * m.over, m.end * m.over, m.dur * 0.6, 'sine', 0.22)
      noise(Math.min(0.08, m.dur), m.nf, m.q, m.nv)
      break
    }
    case 'friction':
      noise(0.14, 1800, 0.9, 0.18)
      break
    case 'slosh':
      noise(0.22, 420, 0.7, 0.22)
      tone(260, 180, 0.12, 'sine', 0.16)
      break
    case 'snap':
      tone(1400, 620, 0.03, 'triangle', 0.5)
      break
    case 'tick':
      tone(1000, 760, 0.02, 'sine', 0.35)
      break
    case 'drop':
      tone(920, 480, 0.065, 'sine', 0.55)
      break
    case 'pour':
      noise(0.32, 650, 0.8, 0.28)
      break
    case 'boil':
      noise(0.09, 320, 1.4, 0.24)
      tone(240, 420, 0.08, 'sine', 0.22)
      break
    case 'ignite':
      noise(0.26, 1200, 0.6, 0.4)
      break
    case 'pop':
      noise(0.09, 700, 0.7, 0.75)
      tone(320, 90, 0.11, 'sine', 0.6)
      break
    case 'explosion':
      noise(0.45, 260, 0.5, 0.85)
      tone(110, 35, 0.38, 'sine', 0.8)
      break
    case 'crack':
      noise(0.16, 3200, 1.6, 0.7)
      tone(2400, 900, 0.07, 'triangle', 0.35)
      break
  }
}

/** Shared feedback engine: one AudioContext, per-kind throttling, settings-aware. */
export class FeedbackEngine {
  private ctx: AudioContext | null = null
  private last = new Map<FeedbackKind, number>()
  /** Whether WebAudio has been unlocked by a user gesture. */
  private unlocked = false
  /** Continuous sound beds (friction, boiling, pouring), each a looping filtered noise source. */
  private ambient = new Map<'friction' | 'boil' | 'pour', { src: AudioBufferSourceNode; gain: GainNode }>()

  /** Call on the first pointer/key gesture so mobile browsers allow audio. */
  unlock() {
    if (!audioCtor()) return
    if (!this.ctx) {
      try { this.ctx = new (audioCtor()!)() } catch { return }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    this.unlocked = true
  }

  /** True when haptics are enabled (touch devices by default). */
  get hapticsOn(): boolean { return settings.effects.haptics }
  /** True when sound is enabled (touch devices by default). */
  get soundOn(): boolean { return settings.effects.sound }

  /**
   * Fire one event through the enabled channels. `intensity` (0 … 1) scales both vibration and volume.
   * `at` is an optional monotonic clock (ms) for deterministic throttling in tests.
   */
  fire(kind: FeedbackKind, intensity = 1, at = typeof performance !== 'undefined' ? performance.now() : 0, material: ImpactMaterial = 'stone'): void {
    const s = strengthOf(intensity)
    if (s <= 0) return
    const last = this.last.get(kind)
    if (last !== undefined && at - last < PROFILES[kind].gap) return
    this.last.set(kind, at)
    if (this.hapticsOn) this.vibrate(kind, s)
    if (this.soundOn && this.unlocked && this.ctx) {
      try { playSound(this.ctx, kind, s, material) } catch { /* An audio device may be unavailable */ }
    }
  }

  /** Trigger only the vibration channel, using a waveform envelope when the Android bridge supports it. */
  vibrate(kind: FeedbackKind, intensity = 1): void {
    const { ms, amp } = hapticOf(kind, intensity)
    const b = bridge()
    if (b) {
      try {
        if (b.hapticPattern) { const p = hapticPattern(kind, intensity); b.hapticPattern(p.timings, p.amplitudes); return }
        b.haptic(ms, amp); return
      } catch { /* Fall through to the web API */ }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(ms) } catch { /* Unsupported or blocked */ }
    }
  }

  /** Start or update a continuous sound bed (sliding friction, boiling, pouring). */
  startAmbient(kind: 'friction' | 'boil' | 'pour', intensity = 0.5): void {
    if (!this.soundOn || !this.unlocked || !this.ctx) return
    const s = strengthOf(intensity)
    if (s <= 0.01) { this.stopAmbient(kind); return }
    const ctx = this.ctx
    let voice = this.ambient.get(kind)
    if (!voice) {
      const n = ctx.sampleRate * 2
      const buf = ctx.createBuffer(1, n, ctx.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
      const src = ctx.createBufferSource()
      src.buffer = buf; src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = kind === 'friction' ? 'bandpass' : 'lowpass'
      filter.frequency.value = kind === 'friction' ? 1750 : kind === 'boil' ? 620 : 900
      filter.Q.value = kind === 'friction' ? 1.4 : 0.7
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      src.connect(filter); filter.connect(gain); gain.connect(ctx.destination)
      src.start()
      voice = { src, gain }
      this.ambient.set(kind, voice)
    }
    const vol = (kind === 'friction' ? 0.055 : kind === 'boil' ? 0.045 : 0.06) * s
    voice.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.06)
  }

  /** Fade out and stop one continuous sound bed. */
  stopAmbient(kind: 'friction' | 'boil' | 'pour'): void {
    const voice = this.ambient.get(kind)
    if (!voice || !this.ctx) return
    this.ambient.delete(kind)
    voice.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04)
    try { voice.src.stop(this.ctx.currentTime + 0.2) } catch { /* Already stopped */ }
  }

  /** Stop every continuous bed (pause, page hidden, settings off). */
  stopAllAmbient() {
    for (const k of [...this.ambient.keys()]) this.stopAmbient(k)
  }

  /** Clear throttling (e.g. after a scene reset). */
  reset() { this.last.clear(); this.stopAllAmbient() }
}

export const feedback = new FeedbackEngine()
