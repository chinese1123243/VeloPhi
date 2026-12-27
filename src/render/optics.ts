/**
 * Camera optics for the canvas renderers (26.66): a light bloom on bright areas, a gentle lens
 * vignette and (desktop only) a fine film grain.
 *
 * Performance first: no `ctx.filter` anywhere. A blur filter over a full phone frame is the single
 * most expensive canvas operation in Android's WebView (tens of milliseconds per frame); the bloom
 * here is a tiny downsampled copy of the frame screened back at full size, which is visually close
 * and costs a fraction of a millisecond. Buffers are reused; a tier-0 device skips the pass.
 *
 * The scene underneath is untouched: `applyOptics` only composites over the finished frame.
 */
import { adaptiveQuality } from '../platform/adaptiveQuality'
import { coarsePointer } from '../platform/device'

type C2D = CanvasRenderingContext2D

let mid: HTMLCanvasElement | null = null
let midCtx: C2D | null = null
let bloom: HTMLCanvasElement | null = null
let bloomCtx: C2D | null = null
let grain: HTMLCanvasElement | null = null
let grainPattern: CanvasPattern | null = null
let grainKey = ''

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  try {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  } catch {
    return null
  }
}

/** Deterministic fine grain tile (built once, desktop only). */
function grainTile(): HTMLCanvasElement | null {
  if (grain) return grain
  const tile = makeCanvas(96, 96)
  if (!tile) return null
  const g = tile.getContext('2d')
  if (!g || typeof g.createImageData !== 'function') return null
  const img = g.createImageData(96, 96)
  let s = 0x9e3779b9
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0
    const v = 110 + ((s >>> 24) % 40)
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  grain = tile
  return tile
}

export interface OpticsOptions {
  /** Heavier vignette for the dark theme. */
  dark?: boolean
  /** 0: off, 1: bloom + vignette, 2: the same + grain on desktop. Defaults to the adaptive tier. */
  quality?: 0 | 1 | 2
  /** 0 … 1 multiplier of the overall strength (the calm / reduced-motion path passes 0). */
  strength?: number
}

/**
 * Add camera optics over the finished frame. `w`/`h` are CSS pixels; the backing store may be at a
 * higher device pixel ratio (`ctx.canvas.width / w`), and the pass runs in device pixels.
 */
export function applyOptics(ctx: C2D, w: number, h: number, o: OpticsOptions = {}): void {
  const q = o.quality ?? adaptiveQuality.tier
  if (q <= 0 || !(w > 0) || !(h > 0)) return
  if (typeof ctx.drawImage !== 'function' || typeof ctx.createRadialGradient !== 'function') return
  const strength = Math.max(0, Math.min(1, o.strength ?? 1))
  if (strength <= 0) return
  const src = ctx.canvas as HTMLCanvasElement | undefined
  if (!src) return
  const cw = src.width, ch = src.height
  if (!(cw > 0) || !(ch > 0)) return
  const touch = coarsePointer()
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  // ---- bloom: two downsample steps (no filter). The screen operator saturates at white, so a
  // white backdrop stays white while lights, glass highlights and flames bleed into their
  // neighbours. The buffers are 1/6 and 1/14 of the frame — cheap at any resolution.
  try {
    const mw = Math.max(8, Math.round(cw / 6)), mh = Math.max(8, Math.round(ch / 6))
    const bw = Math.max(6, Math.round(cw / (q >= 2 ? 14 : 16))), bh = Math.max(6, Math.round(ch / (q >= 2 ? 14 : 16)))
    if (!mid) mid = makeCanvas(mw, mh)
    if (!bloom) bloom = makeCanvas(bw, bh)
    if (mid && bloom) {
      if (mid.width !== mw || mid.height !== mh) { mid.width = mw; mid.height = mh; midCtx = null }
      if (bloom.width !== bw || bloom.height !== bh) { bloom.width = bw; bloom.height = bh; bloomCtx = null }
      midCtx ??= mid.getContext('2d')
      bloomCtx ??= bloom.getContext('2d')
      const m = midCtx, b = bloomCtx
      if (m && b) {
        m.setTransform(1, 0, 0, 1, 0, 0)
        m.globalCompositeOperation = 'source-over'
        m.globalAlpha = 1
        m.clearRect(0, 0, mw, mh)
        m.imageSmoothingEnabled = true
        m.imageSmoothingQuality = 'low'
        m.drawImage(src, 0, 0, mw, mh)
        b.setTransform(1, 0, 0, 1, 0, 0)
        b.globalCompositeOperation = 'source-over'
        b.globalAlpha = 1
        b.clearRect(0, 0, bw, bh)
        b.imageSmoothingEnabled = true
        b.imageSmoothingQuality = 'low'
        b.drawImage(mid, 0, 0, bw, bh)
        // Two screening passes: the first bleeds the light, the second warms its core a little more.
        ctx.globalCompositeOperation = 'screen'
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'low'
        if (touch) {
          // one full-screen pass on a phone: the smaller copy alone carries the glow
          ctx.globalAlpha = 0.42 * strength
          ctx.drawImage(bloom, 0, 0, cw, ch)
        } else {
          ctx.globalAlpha = (q >= 2 ? 0.34 : 0.28) * strength
          ctx.drawImage(bloom, 0, 0, cw, ch)
          ctx.globalAlpha = (q >= 2 ? 0.26 : 0.18) * strength
          ctx.drawImage(mid, 0, 0, cw, ch)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  } catch {
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  // ---- lens vignette: the corners fall off gently, keeping the eye on the bench
  try {
    const g = ctx.createRadialGradient(cw * 0.5, ch * 0.46, Math.min(cw, ch) * 0.30, cw * 0.5, ch * 0.5, Math.hypot(cw, ch) * 0.62)
    if (g && typeof g.addColorStop === 'function') {
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(0.62, 'rgba(0,0,0,0)')
      g.addColorStop(1, o.dark ? 'rgba(0,0,0,0.42)' : 'rgba(16,26,46,0.13)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, cw, ch)
    }
  } catch { /* no gradients: no vignette */ }

  // ---- film grain: desktop only (full-screen pattern fills are not worth it on a phone battery)
  if (q >= 2 && !touch) {
    try {
      const tile = grainTile()
      if (tile && typeof ctx.createPattern === 'function') {
        const key = o.dark ? 'd' : 'l'
        if (!grainPattern || grainKey !== key) {
          grainPattern = ctx.createPattern(tile, 'repeat')
          grainKey = key
        }
        if (grainPattern) {
          const k = Math.floor((typeof performance !== 'undefined' ? performance.now() : 0) / 33)
          const ox = (k * 37) % 96, oy = (k * 53) % 96
          ctx.globalCompositeOperation = 'overlay'
          ctx.globalAlpha = (o.dark ? 0.07 : 0.055) * strength
          ctx.fillStyle = grainPattern
          ctx.translate(ox, oy)
          ctx.fillRect(-ox, -oy, cw, ch)
          ctx.translate(-ox, -oy)
          ctx.globalAlpha = 1
          ctx.globalCompositeOperation = 'source-over'
        }
      }
    } catch { /* grain is optional */ }
  }

  ctx.restore()
}
