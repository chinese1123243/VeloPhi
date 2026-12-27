/**
 * Gases as volumes (26.67).
 *
 * A gas is not a tint or a dot: in a vessel it is a tinted body that fills the head space from the top
 * (lighter than air) or from the bottom (heavier than air), with a diffuse boundary, slow internal
 * billows and the deeper colour of a thicker light path through the middle. Leaving an open mouth it
 * behaves by its density: light gases (H₂, NH₃) rise and thin out, heavy ones (Cl₂, NO₂, SO₂, CO₂)
 * pour down the side of the vessel and pool along the bench. Colourless gases are not painted — the
 * core only gives a colour when the gas absorbs visible light.
 */
import type { ChemPalette } from './palette'
import { drawPuff, parseCss, cssRgb, mixRgb } from './fire'
import type { RGB } from './fire'

const ATOMIC: Record<string, number> = {
  H: 1.008, He: 4.003, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305,
  Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Fe: 55.845,
  Cu: 63.546, Zn: 65.38, Br: 79.904, Ag: 107.87, I: 126.9, Ba: 137.33, Hg: 200.59, Pb: 207.2
}
const AIR = 28.97

/** Molar mass (g/mol) of a species id such as `Cl2(g)`, `NO2`, `H2S(g)`; null when it cannot be read. */
export function molarMass(id: string): number | null {
  const f = id.replace(/\(g\)$/i, '').replace(/\(s\)$/i, '').replace(/\(l\)$/i, '').replace(/\(aq\)$/i, '')
  if (!/^[A-Z]/.test(f)) return null
  const parts = f.match(/[A-Z][a-z]?\d*/g)
  if (!parts) return null
  let m = 0
  for (const p of parts) {
    const mm = /^([A-Z][a-z]?)(\d*)$/.exec(p)
    if (!mm) return null
    const a = ATOMIC[mm[1]]
    if (a === undefined) return null
    m += a * (mm[2] ? +mm[2] : 1)
  }
  return m > 0 ? m : null
}

/** Density relative to air (1 = air). Unknown or colourless tokens fall back to air. */
export function relativeDensity(id: string | null | undefined): number {
  if (!id) return 1
  const m = molarMass(id)
  return m ? m / AIR : 1
}

/** Weighted density (relative to air) of a mixture of gases: `{ 'NO2(g)': 0.01, ... }`. */
export function mixtureDensity(gases: ReadonlyArray<{ id: string; n: number }> | undefined): number {
  if (!gases || !gases.length) return 1
  let num = 0, den = 0
  for (const g of gases) {
    if (!(g.n > 0)) continue
    num += relativeDensity(g.id) * g.n
    den += g.n
  }
  return den > 0 ? num / den : 1
}

export interface GasVolumeOpts {
  /** Inner span of the vessel at the head space (px). */
  x0: number
  x1: number
  /** Top and bottom of the head space (px, y down). */
  yTop: number
  yBottom: number
  colour: RGB
  /** Density relative to air minus one: > 0 sinks and fills from the bottom, < 0 rises and fills from the top. */
  heavy: number
  /** 0 … 1: how much of the head space the gas fills (from its density side). */
  fill: number
  time: number
  calm: boolean
  q: 0 | 1 | 2
}

/**
 * Paint the body of a gas in a vessel's head space. The caller has already clipped to the vessel cavity.
 */
export function drawGasVolume(ctx: CanvasRenderingContext2D, P: ChemPalette, o: GasVolumeOpts) {
  const { x0, x1, yTop, yBottom, colour, time, calm, q } = o
  const w = x1 - x0, h = yBottom - yTop
  if (!(w > 2) || !(h > 2)) return
  const fill = Math.max(0, Math.min(1, o.fill))
  if (fill < 0.02) return
  const t = calm ? 0 : time
  const sinks = o.heavy > 0.04
  const rises = o.heavy < -0.04
  // Occupied band
  let gTop = yTop, gBot = yBottom
  if (sinks) gTop = yBottom - h * fill
  else if (rises) gBot = yTop + h * fill
  const gh = Math.max(1, gBot - gTop)
  const c = colour
  const maxA = P.dark ? 0.48 : 0.40
  const grad = typeof ctx.createLinearGradient === 'function'
  ctx.save()
  if (grad) {
    // Vertical density gradient: denser toward the side the gas settles on
    const g = ctx.createLinearGradient(0, sinks ? gTop : gBot, 0, sinks ? gBot : gTop)
    g.addColorStop(0, cssRgb(c, 0))
    g.addColorStop(0.18, cssRgb(c, maxA * 0.34))
    g.addColorStop(0.62, cssRgb(c, maxA * 0.72))
    g.addColorStop(1, cssRgb(c, maxA))
    ctx.fillStyle = g
    ctx.fillRect(x0, gTop, w, gh)
    // Thicker light path through the middle of a cylinder: the gas reads deeper in the centre
    const hg = ctx.createLinearGradient(x0, 0, x1, 0)
    hg.addColorStop(0, cssRgb(c, 0))
    hg.addColorStop(0.16, cssRgb(c, 0.10))
    hg.addColorStop(0.42, cssRgb(mixRgb(c, [255, 255, 255], 0.16), 0.16))
    hg.addColorStop(0.7, cssRgb(c, 0.06))
    hg.addColorStop(1, cssRgb(c, 0))
    ctx.fillStyle = hg
    ctx.fillRect(x0, gTop, w, gh)
  } else {
    ctx.fillStyle = cssRgb(c, maxA * 0.7)
    ctx.fillRect(x0, gTop, w, gh)
  }
  // Diffuse boundary against air (only when the head space is not completely filled)
  if (fill < 0.96 && grad) {
    const edgeY = sinks ? gTop : gBot
    const span = Math.min(gh * 0.5, Math.max(5, h * 0.22))
    const bg = ctx.createLinearGradient(0, sinks ? edgeY : edgeY + span, 0, sinks ? edgeY + span : edgeY)
    bg.addColorStop(0, cssRgb(c, maxA * 0.55))
    bg.addColorStop(1, cssRgb(c, 0))
    ctx.fillStyle = bg
    ctx.fillRect(x0, Math.min(edgeY, edgeY + (sinks ? span : -span)), w, span)
  }
  // Slow internal billows: swirling rolls of differing concentration give the gas visible depth
  const n = q >= 2 ? 6 : q >= 1 ? 4 : 2
  for (let i = 0; i < n; i++) {
    const ph = i * 0.6180339887
    const u = ((t * (0.045 + 0.012 * (i % 3)) + ph) % 1 + 1) % 1
    const cx = x0 + w * (0.18 + 0.64 * ((ph * 7.13) % 1))
    const cy = sinks ? gBot - gh * (0.15 + 0.7 * u) : gTop + gh * (0.15 + 0.7 * u)
    const wob = Math.sin(t * 0.7 + i * 2.1) * w * 0.08
    const r = Math.max(4, w * (0.24 + 0.12 * (i % 3)) * (sinks ? 0.8 : 1))
    const a = 0.13 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) + 0.04
    drawPuff(ctx, mixRgb(c, [255, 255, 255], 0.22), cx + wob, cy, r, a, 0.72)
  }
  // Denser wisps just above a liquid surface (gas leaving the liquid collects there first)
  if (sinks && fill < 0.9) {
    for (let i = 0; i < 2; i++) {
      drawPuff(ctx, mixRgb(c, [255, 255, 255], 0.1), x0 + w * (0.3 + 0.4 * i), gBot - 2, w * 0.26, 0.14, 0.45)
    }
  }
  ctx.restore()
}

/** A wisp of gas leaving a mouth: helper for tests and for callers that want one standalone puff. */
export function gasPuffColour(css: string | undefined | null, fallback: string): RGB | null {
  const c = parseCss(css) ?? parseCss(fallback)
  return c ? [c[0], c[1], c[2]] : null
}
