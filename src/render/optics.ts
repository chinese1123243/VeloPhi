/**
 * Camera optics for the canvas renderers (26.66): a light bloom on bright areas, a gentle lens
 * vignette and a fine film grain. Everything is drawn with Canvas 2D primitives (no WebGL), so it
 * runs in every WebView, and every step is feature-detected: headless test canvas stubs keep their
 * plain output. All buffers are reused across frames; a tier-0 device skips the pass entirely.
 *
 * The scene underneath is untouched: `applyOptics` only composites over the finished frame.
 */
import { adaptiveQuality } from '../platform/adaptiveQuality'

type C2D = CanvasRenderingContext2D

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

/** Deterministic fine grain tile (built once, reused for every frame). */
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
  /** 'dark' selects a slightly heavier vignette for the dark theme. */
  dark?: boolean
  /** 0: off, 1: bloom only, 2: full (bloom + vignette + grain). Defaults to the adaptive tier. */
  quality?: 0 | 1 | 2
  /** 0 … 1 multiplier of the overall strength (used by the calm / reduced-motion path). */
  strength?: number
}

/**
 * Add camera optics over the finished frame. `w`/`h` are CSS pixels; the backing store may be at a
 * higher device pixel ratio (`ctx.canvas.width / w`), and the pass runs in device pixels so the
 * blur radius stays proportional at every DPR.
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
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  // ---- bloom: a soft, slightly saturated copy of the frame screened back over it. The screen
  // operator saturates at white (a white backdrop stays white), while coloured lights, glass
  // highlights and flames bleed into their neighbours like light through a real lens.
  try {
    if (typeof ctx.filter === 'string') {
      const scale = q >= 2 ? 0.5 : 0.34
      const bw = Math.max(2, Math.round(cw * scale)), bh = Math.max(2, Math.round(ch * scale))
      if (!bloom) bloom = makeCanvas(bw, bh)
      if (bloom) {
        if (bloom.width !== bw || bloom.height !== bh) { bloom.width = bw; bloom.height = bh; bloomCtx = null }
        bloomCtx ??= bloom.getContext('2d')
        const b = bloomCtx
        if (b && typeof b.filter === 'string') {
          b.setTransform(1, 0, 0, 1, 0, 0)
          b.globalCompositeOperation = 'source-over'
          b.globalAlpha = 1
          b.clearRect(0, 0, bw, bh)
          // Blur radius in the small buffer's pixels: about one percent of its short side
          const blurPx = Math.max(1.5, Math.min(bw, bh) * 0.024)
          b.filter = `saturate(1.45) brightness(1.06) blur(${blurPx.toFixed(2)}px)`
          b.drawImage(src, 0, 0, bw, bh)
          b.filter = 'none'
          ctx.globalCompositeOperation = 'screen'
          ctx.globalAlpha = (q >= 2 ? 0.46 : 0.30) * strength
          if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(bloom, 0, 0, cw, ch)
          ctx.globalAlpha = 1
          ctx.globalCompositeOperation = 'source-over'
        }
      }
    }
  } catch {
    // A canvas without filters (or a tainted source) simply gets no bloom
    bloomCtx = null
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

  // ---- film grain: breaks the flat vector look of large gradients
  if (q >= 2) {
    try {
      const tile = grainTile()
      if (tile && typeof ctx.createPattern === 'function') {
        const key = o.dark ? 'd' : 'l'
        if (!grainPattern || grainKey !== key) {
          grainPattern = ctx.createPattern(tile, 'repeat')
          grainKey = key
        }
        if (grainPattern) {
          // shift the tile deterministically per frame so the grain moves like film, not like dirt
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
