/**
 * Volumetric fire (26.67).
 *
 * A flame is not a flat teardrop: it is a buoyant reacting plume with depth, a hot inner cone, a blue
 * anchoring base, turbulent tongues that pinch off the tip, embers, smoke and a pool of light on the
 * bench around it. This module paints that — as a pure function of (time, seed), so a paused bench,
 * an export frame and a reduced-motion still all agree, and with no state to update each frame.
 *
 * Cost: a handful of gradient fills and cached soft sprites per flame; the phone's adaptive quality tier
 * thins the layers and puffs. When a canvas has no gradients (test stubs) it falls back to flat shapes.
 */
import type { ChemPalette } from './palette'
import { adaptiveQuality } from '../../platform/adaptiveQuality'

export type RGB = [number, number, number]
export type RGBA = [number, number, number, number]

/** Parse a CSS colour (`rgb()`, `rgba()`, `#rgb`, `#rrggbb`) into components. */
export function parseCss(c: string | null | undefined): RGBA | null {
  if (!c) return null
  const s = c.trim()
  if (s[0] === '#') {
    const h = s.slice(1)
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), 1]
    if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]
    return null
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(s)
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null
}

export function mixRgb(a: RGB, b: RGB, k: number): RGB {
  const u = Math.max(0, Math.min(1, k))
  return [Math.round(a[0] + (b[0] - a[0]) * u), Math.round(a[1] + (b[1] - a[1]) * u), Math.round(a[2] + (b[2] - a[2]) * u)]
}

export const cssRgb = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`)

/** Deterministic hash → [0, 1). */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Smooth 1-D value noise → [0, 1). */
function noise1(x: number): number {
  const i = Math.floor(x), f = x - i
  const u = f * f * (3 - 2 * f)
  return hash(i) * (1 - u) + hash(i + 1) * u
}

/* ---------------------------------------------------------------------------------------------
 * Soft sprites: one 64 px radial puff per colour, reused for fire tongues, smoke, gas and steam.
 * A sprite is a few times faster than building a radial gradient for every puff every frame.
 * ------------------------------------------------------------------------------------------- */
const spriteCache = new Map<string, HTMLCanvasElement | null>()

function softSprite(r: number, g: number, b: number): HTMLCanvasElement | null {
  const key = `${Math.round(r)},${Math.round(g)},${Math.round(b)}`
  const hit = spriteCache.get(key)
  if (hit !== undefined) return hit
  if (typeof document === 'undefined') { spriteCache.set(key, null); return null }
  let cv: HTMLCanvasElement | null = null
  try {
    cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 64
    const c = cv.getContext('2d')
    if (c && typeof c.createRadialGradient === 'function') {
      // The lit side sits slightly up-left so overlapping puffs read as rounded volumes, not flat discs
      const gr = c.createRadialGradient(25, 24, 1, 32, 32, 32)
      gr.addColorStop(0, `rgba(${key},1)`)
      gr.addColorStop(0.38, `rgba(${key},0.72)`)
      gr.addColorStop(0.72, `rgba(${key},0.24)`)
      gr.addColorStop(1, `rgba(${key},0)`)
      c.fillStyle = gr
      c.fillRect(0, 0, 64, 64)
    } else cv = null
  } catch { cv = null }
  spriteCache.set(key, cv)
  return cv
}

/** Paint one soft rounded volume (fire tongue, smoke billow, gas cloud, steam puff). */
export function drawPuff(ctx: CanvasRenderingContext2D, c: RGB, x: number, y: number, r: number, alpha: number, squash = 1) {
  if (!(r > 0.25) || !(alpha > 0.004)) return
  const a = Math.min(1, alpha)
  const sp = softSprite(c[0], c[1], c[2])
  if (sp && typeof ctx.drawImage === 'function') {
    ctx.globalAlpha = a
    ctx.drawImage(sp, x - r, y - r * squash, r * 2, r * 2 * squash)
    ctx.globalAlpha = 1
    return
  }
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.22 * squash, 0, x, y, r)
    g.addColorStop(0, cssRgb(c, 1))
    g.addColorStop(0.45, cssRgb(c, 0.62))
    g.addColorStop(1, cssRgb(c, 0))
    ctx.save()
    ctx.globalAlpha = a
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    return
  }
  ctx.save()
  ctx.globalAlpha = a * 0.7
  ctx.fillStyle = cssRgb(c)
  ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

export type FlameKind = 'soft' | 'blast'

interface Ramp {
  /** Anchor / base colour (blue cone). */
  blue: RGB
  /** Luminous outer body. */
  outer: RGB
  /** Bright inner zone. */
  inner: RGB
  /** White-hot core. */
  hot: RGB
  /** Cooling tip / smoke. */
  tip: RGB
  /** Opacity multiplier from the catalogue colour's own alpha. */
  gain: number
}

function rampOf(P: ChemPalette, kind: FlameKind, colour?: string): Ramp {
  const po = parseCss(P.flameOuter) ?? [232, 138, 30, 0.9]
  const pi = parseCss(P.flameInner) ?? [250, 212, 96, 0.95]
  const pb = parseCss(P.flameBlue) ?? [58, 116, 222, 0.85]
  const blue: RGB = [pb[0], pb[1], pb[2]]
  if (colour) {
    const t = parseCss(colour)
    if (t) {
      const body: RGB = [t[0], t[1], t[2]]
      return {
        blue,
        outer: body,
        inner: mixRgb(body, [255, 250, 230], 0.55),
        hot: mixRgb(body, [255, 255, 252], 0.88),
        tip: mixRgb(body, [120, 60, 40], 0.35),
        gain: Math.max(0.55, t[3])
      }
    }
  }
  if (kind === 'blast') {
    return {
      blue,
      outer: blue,
      inner: mixRgb(blue, [235, 244, 255], 0.62),
      hot: [246, 250, 255],
      tip: mixRgb(blue, [150, 120, 255], 0.45),
      gain: 1
    }
  }
  return {
    blue,
    outer: [po[0], po[1], po[2]],
    inner: [pi[0], pi[1], pi[2]],
    hot: [255, 246, 206],
    tip: [208, 66, 20],
    gain: 1
  }
}

/**
 * Draw a volumetric flame with its base centred at (x, y) (screen px). `size` is the scale in px (the
 * flame is ~2.35 `size` tall for a soft flame, ~3.1 for a blast flame).
 */
export function drawFlame(
  ctx: CanvasRenderingContext2D,
  P: ChemPalette,
  x: number,
  y: number,
  size: number,
  kind: FlameKind,
  calm: boolean,
  colour: string | undefined,
  time: number,
  quality: 0 | 1 | 2 = adaptiveQuality.tier
) {
  if (!(size > 0.5)) return
  const blast = kind === 'blast'
  const H = size * (blast ? 3.1 : 2.45)
  const t = calm ? 0.63 : time
  const R = rampOf(P, kind, colour)
  const tinted = !!colour
  const grad = typeof ctx.createLinearGradient === 'function'
  const rad = typeof ctx.createRadialGradient === 'function'
  const smokeSrc = parseCss(P.smoke)
  const smokeC: RGB = smokeSrc ? [smokeSrc[0], smokeSrc[1], smokeSrc[2]] : [140, 140, 148]
  const sparkSrc = parseCss(P.spark)
  const sparkC: RGB = sparkSrc ? [sparkSrc[0], sparkSrc[1], sparkSrc[2]] : [255, 176, 40]
  const deep: RGB = tinted ? mixRgb(R.outer, [30, 10, 10], 0.35) : blast ? mixRgb(R.outer, [30, 60, 200], 0.45) : [204, 62, 12]

  // Geometry: how far the centre line sways and how wide the plume is at height fraction s (0 base, 1 tip)
  const swayAt = (s: number, lag = 0) => {
    const amp = size * (blast ? 0.04 : 0.12) * Math.pow(s, 1.45)
    const tt = t + lag
    return amp * (0.62 * Math.sin(tt * 5.2 - s * 4.2) + 0.24 * Math.sin(tt * 9.3 - s * 7.4 + 1.3) + 0.38 * (noise1(tt * 3.3 + s * 2.7) - 0.5))
  }
  // Teardrop profile: narrow at the wick, fullest a quarter of the way up, pointed at the tip
  const halfAt = (s: number, lag = 0, lean = 0) => {
    const swell = 0.46 + 0.54 * Math.pow(Math.sin(Math.min(1, s / 0.62) * Math.PI * 0.5), 0.9)
    const taper = Math.pow(Math.max(0, 1 - s), blast ? 0.7 : 0.82)
    const turb = 1 + (blast ? 0.06 : 0.13) * (noise1((t + lag) * 2.4 + s * 5.2) - 0.5) * Math.min(1, s * 3)
    return size * (0.44 - Math.abs(lean) * 0.12) * swell * taper * turb
  }

  const silhouette = (lag: number, lean: number, hScale: number, wScale: number) => {
    const N = 14
    ctx.beginPath()
    for (let i = 0; i <= N; i++) {
      const s = i / N
      const px = x + lean * size + swayAt(s, lag) - halfAt(s, lag, lean) * wScale
      const py = y - H * hScale * s
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py)
    }
    for (let i = N; i >= 0; i--) {
      const s = i / N
      ctx.lineTo(x + lean * size + swayAt(s, lag) + halfAt(s, lag, lean) * wScale, y - H * hScale * s)
    }
    ctx.closePath()
  }

  ctx.save()
  ctx.lineJoin = 'round'

  // ---------- 1. A modest pool of light on the bench around the base ----------
  if (rad) {
    const lx = x + swayAt(0.4) * 0.3, ly = y - H * 0.34
    const lr = Math.max(size * 2.1, H * 0.98)
    const lg = ctx.createRadialGradient(lx, ly, size * 0.12, lx, ly, lr)
    const k = P.dark ? 0.26 : 0.12
    lg.addColorStop(0, cssRgb(R.outer, k))
    lg.addColorStop(0.42, cssRgb(R.outer, k * 0.35))
    lg.addColorStop(1, cssRgb(R.outer, 0))
    ctx.fillStyle = lg
    ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.fill()
  }

  // ---------- 2. Blue anchoring base: where the fuel meets air it burns blue ----------
  if (!blast && !tinted) {
    const bw = size * (quality >= 1 ? 0.36 : 0.32), bh = H * 0.3
    if (grad) {
      const bg = ctx.createLinearGradient(0, y + size * 0.04, 0, y - bh)
      bg.addColorStop(0, cssRgb(mixRgb(R.blue, [20, 40, 120], 0.2), 0.9))
      bg.addColorStop(0.45, cssRgb(mixRgb(R.blue, [110, 175, 255], 0.42), 0.62))
      bg.addColorStop(1, cssRgb(R.blue, 0))
      ctx.fillStyle = bg
    } else ctx.fillStyle = P.flameBlue
    ctx.beginPath()
    ctx.moveTo(x - bw, y + size * 0.02)
    ctx.quadraticCurveTo(x - bw * 0.92, y - bh * 0.4, x + swayAt(0.15) * 0.4, y - bh)
    ctx.quadraticCurveTo(x + bw * 0.92, y - bh * 0.4, x + bw, y + size * 0.02)
    ctx.quadraticCurveTo(x, y + size * 0.14, x - bw, y + size * 0.02)
    ctx.closePath()
    ctx.fill()
  }

  // ---------- 3. Back tongues: translucent lobes behind the main body (depth) ----------
  if (!blast && quality >= 1) {
    const back = tinted ? mixRgb(R.outer, [40, 20, 20], 0.3) : deep
    for (const [lean, lag, hs] of [[-0.22, 0.13, 0.8], [0.2, 0.31, 0.88]] as const) {
      silhouette(lag, lean, hs, 0.62)
      if (grad) {
        const g = ctx.createLinearGradient(0, y, 0, y - H * hs)
        g.addColorStop(0, cssRgb(back, 0.36))
        g.addColorStop(0.35, cssRgb(back, 0.56))
        g.addColorStop(0.75, cssRgb(mixRgb(back, R.tip, 0.5), 0.32))
        g.addColorStop(1, cssRgb(R.tip, 0))
        ctx.fillStyle = g
      } else ctx.fillStyle = cssRgb(back)
      ctx.fill()
    }
  }

  // ---------- 4. Main outer plume (saturated body with a crisp silhouette) ----------
  silhouette(0, 0, 1, 1)
  if (grad) {
    const g = ctx.createLinearGradient(0, y + size * 0.05, 0, y - H)
    if (blast) {
      g.addColorStop(0, cssRgb(mixRgb(R.blue, [70, 110, 255], 0.3), 0.72 * R.gain))
      g.addColorStop(0.22, cssRgb(R.outer, 0.62 * R.gain))
      g.addColorStop(0.62, cssRgb(mixRgb(R.outer, R.tip, 0.35), 0.46 * R.gain))
      g.addColorStop(0.9, cssRgb(R.tip, 0.16 * R.gain))
      g.addColorStop(1, cssRgb(R.tip, 0))
    } else if (tinted) {
      g.addColorStop(0, cssRgb(mixRgb(R.blue, R.outer, 0.55), 0.82 * R.gain))
      g.addColorStop(0.14, cssRgb(R.outer, 0.92 * R.gain))
      g.addColorStop(0.55, cssRgb(mixRgb(R.outer, R.inner, 0.25), 0.88 * R.gain))
      g.addColorStop(0.86, cssRgb(mixRgb(R.outer, R.tip, 0.45), 0.55 * R.gain))
      g.addColorStop(1, cssRgb(R.tip, 0))
    } else {
      g.addColorStop(0, cssRgb(mixRgb(R.blue, deep, 0.5), 0.8))
      g.addColorStop(0.13, cssRgb(deep, 0.92))
      g.addColorStop(0.32, cssRgb(mixRgb(deep, R.outer, 0.62), 0.96))
      g.addColorStop(0.62, cssRgb(R.outer, 0.9))
      g.addColorStop(0.84, cssRgb(mixRgb(R.outer, R.tip, 0.55), 0.6))
      g.addColorStop(1, cssRgb(R.tip, 0))
    }
    ctx.fillStyle = g
  } else ctx.fillStyle = tinted ? cssRgb(R.outer) : blast ? P.flameBlue : P.flameOuter
  ctx.fill()

  // ---------- 5. Luminous inner body: the bright zone inside the outer mantle ----------
  if (quality >= 1 || blast) {
    silhouette(0.05, 0, blast ? 0.62 : 0.72, blast ? 0.56 : 0.62)
    if (grad) {
      const g = ctx.createLinearGradient(0, y, 0, y - H * (blast ? 0.62 : 0.72))
      if (blast) {
        g.addColorStop(0, cssRgb(R.hot, 0.8 * R.gain))
        g.addColorStop(0.42, cssRgb(R.inner, 0.72 * R.gain))
        g.addColorStop(0.8, cssRgb(R.outer, 0.3 * R.gain))
        g.addColorStop(1, cssRgb(R.outer, 0))
      } else {
        g.addColorStop(0, cssRgb(R.inner, 0.92 * R.gain))
        g.addColorStop(0.32, cssRgb(mixRgb(R.hot, R.inner, 0.45), 0.88 * R.gain))
        g.addColorStop(0.68, cssRgb(R.inner, 0.7 * R.gain))
        g.addColorStop(1, cssRgb(R.outer, 0))
      }
      ctx.fillStyle = g
    } else ctx.fillStyle = blast ? P.glassLight : P.flameInner
    ctx.fill()
  }

  // ---------- 6. White-hot heart just above the base ----------
  if (quality >= 1) {
    const hc = H * (blast ? 0.3 : 0.22)
    const hw = size * (blast ? 0.13 : 0.135)
    const y0 = y - H * 0.05
    ctx.beginPath()
    ctx.moveTo(x - hw, y0)
    ctx.quadraticCurveTo(x - hw * 0.86, y0 - hc * 0.55, x + swayAt(0.1) * 0.4, y0 - hc)
    ctx.quadraticCurveTo(x + hw * 0.86, y0 - hc * 0.55, x + hw, y0)
    ctx.quadraticCurveTo(x, y0 + size * 0.06, x - hw, y0)
    ctx.closePath()
    ctx.fillStyle = cssRgb(R.hot, (blast ? 0.8 : 0.82) * R.gain)
    ctx.fill()
  }

  // ---------- 7. Turbulent tongues that pinch off the tip ----------
  const puffs = quality >= 2 ? 10 : quality >= 1 ? 6 : 3
  const speed = blast ? 1.35 : 0.95
  for (let i = 0; i < puffs; i++) {
    const seed = i * 0.6180339887 + hash(i * 3.1) * 0.4
    const p = ((t * speed + seed) % 1 + 1) % 1
    const s = (blast ? 0.18 : 0.26) + p * (blast ? 0.8 : 0.72)
    const px = x + swayAt(s, i * 0.06) + size * 0.15 * (noise1(i * 7.3 + t * 1.4) - 0.5) * s
    const py = y - H * s
    const r = size * (blast ? 0.17 : 0.2) * (0.55 + 0.85 * s) * (0.82 + 0.3 * hash(i * 5.7))
    const c: RGB = s < 0.42 ? (blast ? R.inner : mixRgb(R.outer, R.inner, 0.35)) : s < 0.74 ? (blast ? R.outer : R.outer) : (blast ? mixRgb(R.outer, R.tip, 0.4) : mixRgb(deep, R.tip, 0.35))
    const env = Math.min(1, (s - 0.12) / 0.14) * Math.pow(Math.max(0, 1 - s), 0.9)
    const alpha = env * (blast ? 0.3 : 0.44) * R.gain * (0.72 + 0.28 * hash(i * 9.3))
    drawPuff(ctx, c, px, py, r, alpha, blast ? 1.25 : 1.45)
  }

  // ---------- 8. Embers and the smoke wisp a luminous flame leaves behind ----------
  if (!calm && quality >= 1) {
    const n = quality >= 2 ? 5 : 3
    for (let k = 0; k < n; k++) {
      const u = ((t * (0.52 + k * 0.11) + k * 0.37) % 1 + 1) % 1
      const ex = x + swayAt(0.9, k * 0.2) + Math.sin(t * 3.4 + k * 2.3) * size * (0.14 + 0.3 * u)
      const ey = y - H * (0.78 + 0.85 * u)
      const fade = Math.pow(1 - u, 1.6) * Math.min(1, u * 7)
      ctx.save()
      ctx.globalAlpha = 0.9 * fade
      ctx.fillStyle = blast ? cssRgb(R.hot) : cssRgb(sparkC)
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(0.7, size * 0.05 * (1 - u * 0.45)), 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
    if (quality >= 2 && !blast) {
      for (let k = 0; k < 2; k++) {
        const u = ((t * 0.3 + k * 0.5) % 1 + 1) % 1
        const sx = x + swayAt(0.99, k * 0.4) * 1.5 + Math.sin(t * 1.6 + k * 2) * size * 0.14 * u
        const sy = y - H * (1.0 + 0.55 * u)
        drawPuff(ctx, smokeC, sx, sy, size * (0.16 + 0.34 * u), 0.07 * (1 - u) * Math.min(1, u * 5), 1.4)
      }
    }
  }

  ctx.restore()
}
