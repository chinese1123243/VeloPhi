/**
 * Photoreal presentation layer for the chemistry bench (26.66).
 *
 * Purely visual: it never reads or writes the chemical state. Glass gets refraction bands and a
 * Fresnel rim, liquids get Beer–Lambert depth absorption, a meniscus sheen and a caustic light
 * column, and the bench becomes a lit lab surface with soft contact shadows. All effects are
 * feature-detected so headless/test canvas stubs keep the original flat drawing.
 */
import type { VesselShape, VesselData } from '../../chem/apparatus'
import type { ChemPalette } from './palette'
import { rgb } from './palette'
import type { Frame } from './glass'
import { settings } from '../../app/settings'
import { adaptiveQuality } from '../../platform/adaptiveQuality'

const fx = (f: Frame, r: number) => f.cx + r * f.ppc
const fy = (f: Frame, h: number) => (f.flip ? f.base + h * f.ppc : f.base - h * f.ppc)

export const realisticOn = () => settings.effects.realistic
export const quality = () => adaptiveQuality.tier
export const canGradient = (ctx: CanvasRenderingContext2D) =>
  typeof ctx.createLinearGradient === 'function' && typeof ctx.createRadialGradient === 'function'

/** Parse a CSS colour into [r, g, b, a], or null. */
function rgba(c: string): [number, number, number, number] | null {
  if (!c) return null
  if (c[0] === '#') {
    const h = c.slice(1)
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), 1]
    if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]
    return null
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/.exec(c)
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null
}

const mix = (c: string, towards: [number, number, number], k: number, alpha?: number): string | null => {
  const p = rgba(c)
  if (!p) return null
  const v = (i: number) => Math.round(Math.max(0, Math.min(255, p[i] + (towards[i] - p[i]) * k)))
  const a = alpha ?? p[3]
  return `rgba(${v(0)},${v(1)},${v(2)},${a.toFixed(3)})`
}

/**
 * Wall gradient across the vessel: bright glass on the left where the key light hits, a clear
 * centre so the contents stay readable, a dark refraction band on the right, and a Fresnel lip.
 */
export function glassFill(ctx: CanvasRenderingContext2D, P: ChemPalette, x0: number, x1: number): CanvasGradient | null {
  const g = ctx.createLinearGradient(x0, 0, x1, 0)
  if (!g) return null
  if (P.dark) {
    g.addColorStop(0, 'rgba(215,235,255,0.24)')
    g.addColorStop(0.09, 'rgba(170,205,245,0.07)')
    g.addColorStop(0.36, 'rgba(255,255,255,0.015)')
    g.addColorStop(0.72, 'rgba(130,165,210,0.03)')
    g.addColorStop(0.91, 'rgba(195,220,250,0.14)')
    g.addColorStop(1, 'rgba(235,245,255,0.26)')
  } else {
    g.addColorStop(0, 'rgba(140,180,220,0.34)')
    g.addColorStop(0.08, 'rgba(190,220,245,0.14)')
    g.addColorStop(0.32, 'rgba(255,255,255,0.06)')
    g.addColorStop(0.72, 'rgba(110,150,195,0.07)')
    g.addColorStop(0.92, 'rgba(200,225,248,0.22)')
    g.addColorStop(1, 'rgba(120,160,205,0.36)')
  }
  return g
}

/** Lit laboratory backdrop and bench top. */
export function paintBenchBackdrop(ctx: CanvasRenderingContext2D, P: ChemPalette, w: number, h: number, yBench: number, q: 0 | 1 | 2) {
  if (!canGradient(ctx)) return
  // Wall: a studio cyclorama, lit from the upper left and falling into shade toward the bench
  const wall = ctx.createLinearGradient(0, 0, w * 0.85, Math.max(1, yBench))
  wall.addColorStop(0, P.dark ? '#262e3d' : '#f3f6fb')
  wall.addColorStop(0.45, P.dark ? '#1b212d' : '#e9eff7')
  wall.addColorStop(1, P.dark ? '#11151d' : '#d5deec')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, w, Math.max(0, yBench))
  // 26.68: a laboratory wall behind the bench — faint panel joints and a band of tiles just above the worktop
  if (q > 0 && yBench > 80) {
    const panel = Math.max(110, Math.min(190, w / 7))
    ctx.save()
    ctx.strokeStyle = P.dark ? 'rgba(210,225,255,0.035)' : 'rgba(50,72,104,0.045)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = panel * 0.5; x < w; x += panel) { ctx.moveTo(x, 0); ctx.lineTo(x, yBench - 34) }
    ctx.stroke()
    const bandTop = Math.max(24, yBench - Math.min(120, yBench * 0.22))
    const band = ctx.createLinearGradient(0, bandTop, 0, yBench)
    band.addColorStop(0, P.dark ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,0.16)')
    band.addColorStop(0.15, P.dark ? 'rgba(190,210,245,0.05)' : 'rgba(255,255,255,0.3)')
    band.addColorStop(1, P.dark ? 'rgba(190,210,245,0.02)' : 'rgba(120,146,182,0.07)')
    ctx.fillStyle = band
    ctx.fillRect(0, bandTop, w, yBench - bandTop)
    // tile joints in the band: light grid, only at full detail
    if (q >= 1) {
      ctx.strokeStyle = P.dark ? 'rgba(210,225,255,0.035)' : 'rgba(50,72,104,0.05)'
      ctx.beginPath()
      for (let x = 0; x < w; x += 74) { ctx.moveTo(x + 0.5, bandTop); ctx.lineTo(x + 0.5, yBench) }
      for (let y = bandTop + 46; y < yBench; y += 46) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5) }
      ctx.stroke()
    }
    ctx.restore()
  }
  if (q > 0) {
    const glow = ctx.createRadialGradient(w * 0.3, h * 0.04, 12, w * 0.3, h * 0.04, Math.max(w, h) * 0.82)
    glow.addColorStop(0, P.dark ? 'rgba(170,200,255,0.12)' : 'rgba(255,255,255,0.92)')
    glow.addColorStop(0.45, P.dark ? 'rgba(150,180,235,0.03)' : 'rgba(255,255,255,0.25)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, Math.max(0, yBench))
  }
  // Wall meets bench: a soft ambient-occlusion line where the two surfaces join
  if (yBench > 10) {
    const ao = ctx.createLinearGradient(0, yBench - Math.min(34, yBench), 0, yBench)
    ao.addColorStop(0, 'rgba(0,0,0,0)')
    ao.addColorStop(1, P.dark ? 'rgba(0,0,0,0.42)' : 'rgba(38,56,86,0.11)')
    ctx.fillStyle = ao
    ctx.fillRect(0, yBench - Math.min(34, yBench), w, Math.min(34, yBench))
  }
  // Bench top: a polished dark epoxy/stone worktop. Its deep tone makes the clear glass, the
  // solution colours and their mirror reflections read like a real laboratory photograph.
  const bh = Math.max(0, h - yBench)
  if (bh > 0) {
    const top = ctx.createLinearGradient(0, yBench, 0, h)
    top.addColorStop(0, '#343e4d')
    top.addColorStop(0.05, '#2a3340')
    top.addColorStop(0.55, '#202833')
    top.addColorStop(1, '#131920')
    ctx.fillStyle = top
    ctx.fillRect(0, yBench, w, bh)
    if (q > 0) {
      ctx.save()
      // Reflected ceiling light: a long soft sheen across the polished top
      const sheen = ctx.createLinearGradient(0, yBench, 0, yBench + Math.min(bh, 140))
      sheen.addColorStop(0, 'rgba(200,222,255,0.16)')
      sheen.addColorStop(0.5, 'rgba(200,222,255,0.02)')
      sheen.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = sheen
      ctx.fillRect(w * 0.08, yBench + 2, w * 0.6, Math.min(bh, 140))
      // Fine worktop grain
      ctx.strokeStyle = 'rgba(255,255,255,0.032)'
      ctx.lineWidth = 1
      for (let y = yBench + 10; y < h; y += q === 2 ? 9 : 16) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke()
      }
      ctx.restore()
    }
    // Lit front edge of the bench
    const lip = ctx.createLinearGradient(0, yBench, 0, yBench + 8)
    lip.addColorStop(0, 'rgba(220,236,255,0.42)')
    lip.addColorStop(0.4, 'rgba(190,215,250,0.10)')
    lip.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = lip
    ctx.fillRect(0, yBench, w, Math.max(3, Math.min(10, bh)))
  }
}

/**
 * Cylindrical glass body inside the cavity, painted *before* the contents so the liquid sits in a
 * lit vessel: a dark refraction line at each wall, a bright column left of centre, a clear middle
 * and a soft Fresnel rim on the right. Without it an empty beaker reads as a thin outline.
 */
export function paintGlassInterior(ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame, q: 0 | 1 | 2) {
  if (!canGradient(ctx) || f.flip || q < 1) return
  const r = shape.rMax * f.ppc
  if (r < 4) return
  ctx.save()
  ctx.beginPath()
  const h0 = shape.h[0], top = shape.top
  ctx.rect(fx(f, -shape.rMax) - 1, fy(f, top), r * 2 + 2, (top - h0) * f.ppc + 2)
  ctx.clip()
  const g = ctx.createLinearGradient(fx(f, -shape.rMax), 0, fx(f, shape.rMax), 0)
  if (P.dark) {
    g.addColorStop(0, 'rgba(190,220,255,0.20)')
    g.addColorStop(0.055, 'rgba(255,255,255,0.16)')
    g.addColorStop(0.2, 'rgba(255,255,255,0.03)')
    g.addColorStop(0.72, 'rgba(255,255,255,0)')
    g.addColorStop(0.93, 'rgba(150,190,240,0.08)')
    g.addColorStop(1, 'rgba(225,242,255,0.20)')
  } else {
    g.addColorStop(0, 'rgba(92,132,172,0.22)')
    g.addColorStop(0.055, 'rgba(255,255,255,0.62)')
    g.addColorStop(0.17, 'rgba(255,255,255,0.22)')
    g.addColorStop(0.36, 'rgba(255,255,255,0.02)')
    g.addColorStop(0.72, 'rgba(255,255,255,0)')
    g.addColorStop(0.92, 'rgba(72,112,152,0.13)')
    g.addColorStop(1, 'rgba(255,255,255,0.34)')
  }
  ctx.fillStyle = g
  ctx.fillRect(fx(f, -shape.rMax) - 1, fy(f, top), r * 2 + 2, (top - h0) * f.ppc + 2)
  ctx.restore()
}

/** Soft contact shadow and a refracted caustic pool under a standing vessel. */
export function paintVesselShadow(ctx: CanvasRenderingContext2D, P: ChemPalette, f: Frame, shape: VesselShape, v: VesselData | undefined, yBench: number, q: 0 | 1 | 2) {
  if (!canGradient(ctx) || f.flip) return
  const r = Math.max(6, shape.rMax * f.ppc * (v?.draw.foot ? 1.85 : 1.05))
  const y = yBench + Math.max(1, 0.12 * f.ppc)
  ctx.save()
  // Ambient occlusion under the base
  const sh = ctx.createRadialGradient(f.cx + r * 0.18, y, r * 0.1, f.cx + r * 0.18, y, r * 1.55)
  sh.addColorStop(0, 'rgba(0,0,0,0.52)')
  sh.addColorStop(0.55, 'rgba(0,0,0,0.20)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.beginPath(); ctx.ellipse(f.cx + r * 0.18, y, r * 1.55, Math.max(3, r * 0.22), 0, 0, Math.PI * 2); ctx.fill()
  // Caustic light focused through the glass
  if (q > 0 && !v?.draw.opaque) {
    const ca = ctx.createRadialGradient(f.cx - r * 0.32, y + 1, 0, f.cx - r * 0.32, y + 1, r * 0.85)
    ca.addColorStop(0, P.dark ? 'rgba(205,230,255,0.42)' : 'rgba(215,238,255,0.50)')
    ca.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = ca
    ctx.beginPath(); ctx.ellipse(f.cx - r * 0.32, y + 1, r * 0.85, Math.max(2, r * 0.14), 0, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
}

/**
 * Depth absorption and internal light in a liquid layer (called inside the vessel's clip).
 * The top of the liquid is lighter where light enters; the bottom is richer (Beer–Lambert), and a
 * vertical caustic column makes the liquid read as a volume rather than a flat swatch.
 */
export function paintLiquidDepth(
  ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame,
  ya: number, yb: number, colour: readonly [number, number, number] | null, a: number, q: 0 | 1 | 2
) {
  if (!canGradient(ctx)) return
  const yTop = Math.min(ya, yb), yBot = Math.max(ya, yb)
  if (yBot - yTop < 2) return
  const c = colour ? rgb(colour) : P.water
  const g = ctx.createLinearGradient(0, yTop, 0, yBot)
  if (!g) return
  g.addColorStop(0, mix(c, [255, 255, 255], 0.30 + (1 - a) * 0.18, 0.34) ?? 'rgba(255,255,255,0.2)')
  g.addColorStop(0.42, mix(c, [255, 255, 255], 0.06, 0.08) ?? 'rgba(255,255,255,0.05)')
  g.addColorStop(1, mix(c, [0, 0, 0], 0.26 + a * 0.20, 0.30) ?? 'rgba(0,0,0,0.2)')
  ctx.fillStyle = g
  ctx.fillRect(f.cx - shape.rMax * f.ppc - 4, yTop, shape.rMax * f.ppc * 2 + 8, yBot - yTop)

  if (q > 0) {
    // Vertical caustic column from the left glass wall
    const cx = f.cx - shape.rMax * 0.42 * f.ppc
    const w = Math.max(3, shape.rMax * f.ppc * 0.24)
    const ca = ctx.createLinearGradient(cx - w, 0, cx + w, 0)
    if (!ca) return
    ca.addColorStop(0, 'rgba(255,255,255,0)')
    ca.addColorStop(0.5, `rgba(255,255,255,${P.dark ? 0.14 : 0.28})`)
    ca.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = ca
    ctx.fillRect(cx - w, yTop, w * 2, yBot - yTop)
    // Bright rim reflection just under the surface
    const sheen = ctx.createLinearGradient(0, yTop, 0, yTop + Math.min(10, (yBot - yTop) * 0.4))
    if (!sheen) return
    sheen.addColorStop(0, `rgba(255,255,255,${P.dark ? 0.22 : 0.42})`)
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sheen
    ctx.fillRect(f.cx - shape.rMax * f.ppc - 4, yTop, shape.rMax * f.ppc * 2 + 8, Math.min(10, (yBot - yTop) * 0.4))
  }
  // Cylindrical body shading: dark refracted edges, a bright vertical caustic on the left third and
  // a thin rim light on the right — the liquid now reads as a cylinder of coloured solution.
  if (q > 0) {
    const L = f.cx - shape.rMax * f.ppc, R = f.cx + shape.rMax * f.ppc
    const xg = ctx.createLinearGradient(L, 0, R, 0)
    if (xg) {
      xg.addColorStop(0, P.dark ? 'rgba(0,0,0,0.34)' : 'rgba(10,30,60,0.20)')
      xg.addColorStop(0.07, P.dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.40)')
      xg.addColorStop(0.16, 'rgba(255,255,255,0.03)')
      xg.addColorStop(0.55, 'rgba(0,0,0,0)')
      xg.addColorStop(0.86, 'rgba(0,0,0,0.14)')
      xg.addColorStop(0.95, P.dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.26)')
      xg.addColorStop(1, 'rgba(0,0,0,0.26)')
      ctx.fillStyle = xg
      ctx.fillRect(L - 2, yTop, (R - L) + 4, yBot - yTop)
    }
  }
}
