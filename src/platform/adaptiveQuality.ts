/**
 * Adaptive quality for touch devices (26.66): the phone's WebView has far less canvas budget than a desktop, and
 * a 3× screen with 3× backing pixels paints 2.25 times the pixels of a 2× canvas every frame. The existing
 * `canvasDpr()` caps the base ratio at 2; this module watches the real frame cost and steps the backing resolution
 * and the density of decorative effects down when a frame runs long, then back up when the device has headroom.
 *
 * Only touch-first devices step down: desktop rendering (and every exported image or video) stays bit-identical.
 * Nothing here changes a number the core computes — it only chooses how many pixels and particles to paint.
 */
import { coarsePointer } from './device'

/** 2 = full detail, 1 = balanced, 0 = battery / low-end phone. */
export type QualityTier = 2 | 1 | 0

/** EMA weight of a frame duration. */
const SMOOTH = 0.15
/** Sustained frame cost above which a tier steps down (≈45 fps). */
const SLOW_MS = 22
/** Sustained frame cost below which a tier steps back up (≈75 fps). */
const FAST_MS = 13
/** How many consecutive slow/fast frames must pass before changing tier (≈0.27 s / ≈2 s at 60 fps). */
const SLOW_FRAMES = 16
const FAST_FRAMES = 120

export class AdaptiveQuality {
  private ema = 16.7
  private slowFrames = 0
  private fastFrames = 0
  private current: QualityTier = 2
  /** True when this device may step down (touch-first only). */
  readonly enabled: boolean

  constructor(enabled: boolean = coarsePointer()) { this.enabled = enabled }

  /** Current tier: 2 on desktop always. */
  get tier(): QualityTier { return this.current }

  /** Fraction of decorative detail (particles, ripples, glow layers) to draw. */
  get detail(): number { return this.current === 2 ? 1 : this.current === 1 ? 0.7 : 0.45 }

  /**
   * Feed one frame's draw duration in milliseconds. Returns the tier after the sample.
   * Durations over 100 ms (a background tab or a debugger pause) are ignored so they never cause a spurious drop.
   */
  sample(ms: number): QualityTier {
    if (!this.enabled || !(ms >= 0) || ms > 100) return this.current
    this.ema += SMOOTH * (ms - this.ema)
    if (this.ema > SLOW_MS) {
      this.slowFrames++
      this.fastFrames = 0
      if (this.slowFrames >= SLOW_FRAMES && this.current > 0) { this.current = (this.current - 1) as QualityTier; this.slowFrames = 0; this.ema = 16.7 }
    } else if (this.ema < FAST_MS) {
      this.fastFrames++
      this.slowFrames = 0
      if (this.fastFrames >= FAST_FRAMES && this.current < 2) { this.current = (this.current + 1) as QualityTier; this.fastFrames = 0; this.ema = 16.7 }
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1)
      this.fastFrames = Math.max(0, this.fastFrames - 1)
    }
    return this.current
  }

  /** Backing pixel ratio to use for a canvas whose base ratio is `base` (already capped by `canvasDpr()`). */
  dpr(base: number): number {
    if (!this.enabled || this.current === 2) return base
    return Math.max(1, Math.min(base, this.current === 1 ? 1.5 : 1))
  }

  /** Reset after a page becomes visible again (a hidden tab must not look slow). */
  reset() { this.ema = 16.7; this.slowFrames = 0; this.fastFrames = 0 }
}

/** Shared across the scene viewport and the lab canvases; one slow page lowers the load for all of them. */
export const adaptiveQuality = new AdaptiveQuality()
// 26.66: a touch device starts on the balanced tier (1.5× backing pixels, lighter effects) instead of
// discovering the phone's budget frame by frame; it steps up again once frames are comfortably fast.
if (coarsePointer()) { for (let i = 0; i < SLOW_FRAMES; i++) adaptiveQuality.sample(40) }

/** Backing pixel ratio for a canvas: `canvasDpr()` stepped down by the current quality tier. */
export function adaptiveDpr(): number {
  const d = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
  return adaptiveQuality.dpr(Math.min(d, coarsePointer() ? 2 : d))
}
