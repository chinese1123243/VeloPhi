/**
 * Continuum presentation layer for the chemistry bench (26.66). The Rust core is the only source of chemical
 * truth: amounts, temperature, colour and pH come straight from it. This module adds the *time evolution* the
 * core's discrete steps cannot show on a phone screen — a colour that spreads through the liquid instead of
 * snapping, a precipitate that clouds the solution and settles into a bed, convection currents over a burner,
 * condensation on the wall, and a sloshing surface that rings down after a pour.
 *
 * All state here is visual only. `calm` (exports, still snapshots) snaps straight to the core's values so a saved
 * picture is identical to the underlying state.
 */
import type { BenchState, VesselState } from '../engine/chem'
import type { Activity } from './bench'
import type { VesselShape } from './apparatus'
import { levelOf, radiusAt, shapeOf } from './apparatus'
import type { ChemPalette } from '../render/chem/palette'
import type { Frame } from '../render/chem/glass'
import { cavityPath, fx, fy } from '../render/chem/glass'
import { adaptiveQuality } from '../platform/adaptiveQuality'

type Rgb = readonly [number, number, number]

interface Plume {
  /** Horizontal position relative to the vessel axis (cm). */
  x: number
  /** Height above the vessel bottom (cm); drifts down as it mixes. */
  h: number
  /** Spread radius (cm). */
  r: number
  age: number
  life: number
  colour: Rgb
  strength: number
}

interface Droplet {
  x: number
  h: number
  r: number
  speed: number
}

/** Continuous visual state of one vessel. */
export interface ContinuumCell {
  id: string
  /** Smoothed transmitted colour (sRGB 0–255), null when clear. */
  colour: Rgb | null
  /** Smoothed temperature (K). */
  T: number
  /** Turbidity of suspended solids / precipitate (0…1). */
  turbidity: number
  /** Fraction of turbidity that has settled into a bed (0…1). */
  settled: number
  /** Convective circulation strength (0…1). */
  convection: number
  /** Surface disturbance (0…1), decays exponentially. */
  slosh: number
  /** Phase of the surface wave. */
  phase: number
  /** Last core values, to detect changes. */
  lastVolume: number
  lastColour: string
  lastT: number
  lastSolids: string
  plumes: Plume[]
  droplets: Droplet[]
  seed: number
}

function rgbKey(c: Rgb | null | undefined): string { return c ? `${c[0] | 0},${c[1] | 0},${c[2] | 0}` : '' }
function clamp01(x: number): number { return x < 0 ? 0 : x > 1 ? 1 : x }
function approach(cur: number, target: number, dt: number, tau: number): number {
  return cur + (target - cur) * (1 - Math.exp(-dt / Math.max(0.01, tau)))
}

/** Mixing / settling time constants (s of wall-clock interaction, not bench time). */
const COLOUR_TAU = 0.42
const TEMP_TAU = 0.55
const TURBIDITY_TAU = 0.65
const SLOSH_TAU = 0.75
const MAX_PLUMES = 12
const MAX_DROPLETS = 18

export class Continuum {
  private cells = new Map<string, ContinuumCell>()

  /** All current cells (for tests and diagnostics). */
  get size(): number { return this.cells.size }

  cell(id: string): ContinuumCell | undefined { return this.cells.get(id) }

  /** True while a visible continuous process still needs animation frames. */
  busy(): boolean {
    for (const c of this.cells.values()) {
      if (c.slosh > 0.025 || c.plumes.length || c.droplets.length || c.convection > 0.06) return true
    }
    return false
  }

  /** Discard vessels that no longer exist. */
  prune(state: BenchState | null) {
    if (!state) { this.cells.clear(); return }
    const ids = new Set(state.vessels.map(v => v.id))
    for (const id of this.cells.keys()) if (!ids.has(id)) this.cells.delete(id)
  }

  private ensure(v: VesselState): ContinuumCell {
    let c = this.cells.get(v.id)
    if (!c) {
      c = {
        id: v.id, colour: v.colour ? [...v.colour] : null, T: v.T, turbidity: 0, settled: 0,
        convection: 0, slosh: 0, phase: 0, lastVolume: v.volume_mL, lastColour: rgbKey(v.colour),
        lastT: v.T, lastSolids: '', plumes: [], droplets: [], seed: (v.id.length * 2654435761) >>> 0
      }
      this.cells.set(v.id, c)
    }
    return c
  }

  private rand(c: ContinuumCell): number {
    c.seed = (Math.imul(c.seed, 1664525) + 1013904223) >>> 0
    return c.seed / 4294967296
  }

  /**
   * Advance the visual fields by `dt` wall-clock seconds. `dt <= 0` or `calm` snaps to the core's values.
   */
  update(state: BenchState | null, activity: Map<string, Activity> | null, dt: number, calm: boolean, pourTo?: string | null): void {
    this.prune(state)
    if (!state) return
    const step = Math.max(0, Math.min(0.06, dt))
    for (const v of state.vessels) {
      const c = this.ensure(v)
      const act = activity?.get(v.id)
      const key = rgbKey(v.colour)
      const solidsKey = v.solids.map(s => `${s.id}:${s.form}:${Math.round(s.g * 100)}`).join('|')
      const dVol = v.volume_mL - c.lastVolume
      if (calm || step <= 0) {
        c.colour = v.colour ? [...v.colour] : null
        c.T = v.T
        c.turbidity = 0
        c.settled = 0
        c.convection = 0
        c.slosh = 0
        c.plumes.length = 0
        c.droplets.length = 0
      } else {
        // 1. Colour arrives by diffusion, not by teleportation
        if (c.colour && v.colour) {
          const k = 1 - Math.exp(-step / COLOUR_TAU)
          c.colour = [
            c.colour[0] + (v.colour[0] - c.colour[0]) * k,
            c.colour[1] + (v.colour[1] - c.colour[1]) * k,
            c.colour[2] + (v.colour[2] - c.colour[2]) * k
          ] as Rgb
        } else c.colour = v.colour ? [...v.colour] : null

        // A new colour or an incoming pour releases a concentrated plume that spreads and fades
        const colourChanged = key !== c.lastColour && v.colour && c.lastColour !== ''
        const pouring = pourTo === v.id || (act?.inflow ?? 0) > 0.01
        if ((colourChanged || pouring || Math.abs(dVol) > 0.02) && v.colour && v.volume_mL > 0.1) {
          const level = levelOf(shapeOf(v.kind, v.capacity_mL), v.volume_mL)
          if (c.plumes.length < MAX_PLUMES) {
            c.plumes.push({
              x: (this.rand(c) - 0.5) * 0.5,
              h: level,
              r: 0.22 + this.rand(c) * 0.18,
              age: 0,
              life: 1.1 + this.rand(c) * 0.9,
              colour: [...v.colour] as Rgb,
              strength: pouring ? 0.5 : 0.38
            })
          }
        }
        for (let i = c.plumes.length - 1; i >= 0; i--) {
          const p = c.plumes[i]
          p.age += step
          p.r += step * 0.34
          p.h -= step * (0.35 + 0.25 * p.age)
          if (p.age >= p.life) c.plumes.splice(i, 1)
        }

        // 2. Temperature and convection: a hot base drives rising currents
        c.T = approach(c.T, v.T, step, TEMP_TAU)
        const heating = Math.max(0, v.heater, v.bath !== null ? Math.min(1, Math.abs(v.T - 293.15) / 60) : 0)
        const boil = act?.boil ?? 0
        const targetConv = clamp01(heating * 0.55 + boil * 0.85 + Math.max(0, (c.T - 310) / 70))
        c.convection = approach(c.convection, targetConv, step, 0.8)

        // 3. Precipitation and settling: turbidity rises with new solids, then settles by Stokes' law
        const formTurbidity = v.solids.reduce((s, x) => s + (x.form === 'powder' || x.form === 'precipitate' ? Math.min(1, x.g / 3) : 0), 0)
        const targetTurb = clamp01(formTurbidity * 0.75 + (act?.gas ?? 0) * 0.04)
        if (targetTurb > c.turbidity) c.turbidity = approach(c.turbidity, targetTurb, step, TURBIDITY_TAU)
        else {
          // Stokes settling: warm liquid is less viscous, so it clears faster
          const viscosity = Math.exp(-Math.max(0, c.T - 293.15) / 38)
          c.turbidity = Math.max(targetTurb, c.turbidity - step * (0.11 / viscosity) * (1 + c.settled * 0.3))
        }
        if (c.turbidity > 0.02) {
          const viscosity = Math.exp(-Math.max(0, c.T - 293.15) / 38)
          c.settled = clamp01(c.settled + step * 0.09 / viscosity)
        }

        // 4. Sloshing after a pour or a level change
        const impulse = Math.min(1, Math.abs(dVol) * 0.22 + (pouring ? 0.035 : 0) + (act?.boil ?? 0) * 0.04)
        c.slosh = Math.min(1, c.slosh * Math.exp(-step / SLOSH_TAU) + impulse)
        c.phase += step * (7.4 + c.convection * 3)

        // 5. Condensation droplets on the wall above the liquid during boiling / heating
        if (boil > 0 || (v.T > 330 && v.volume_mL > 0)) {
          const rate = (boil * 7 + Math.max(0, (v.T - 320) / 30)) * step
          if (c.droplets.length < MAX_DROPLETS && this.rand(c) < rate) {
            c.droplets.push({ x: (this.rand(c) * 2 - 1) * 0.72, h: 2 + this.rand(c) * 4, r: 0.6 + this.rand(c) * 0.8, speed: 0.35 + this.rand(c) * 0.5 })
          }
        }
        const surfaceH = v.volume_mL > 0 ? levelOf(shapeOf(v.kind, v.capacity_mL), v.volume_mL) : 0
        for (let i = c.droplets.length - 1; i >= 0; i--) {
          const d = c.droplets[i]
          d.h -= d.speed * step
          if (d.h <= surfaceH + 0.1) c.droplets.splice(i, 1)
        }
      }
      c.lastVolume = v.volume_mL
      c.lastColour = key
      c.lastT = v.T
      c.lastSolids = solidsKey
    }
  }

  /** Smoothed colour to use in place of the core's instantaneous colour. */
  colourOf(v: VesselState, calm: boolean): Rgb | null {
    if (calm) return v.colour ?? null
    return this.cell(v.id)?.colour ?? v.colour ?? null
  }

  /** Extra surface agitation from a recent pour, on top of the core's activity-driven agitation. */
  agitationOf(v: VesselState, base: number): number {
    return clamp01(Math.max(base, this.cell(v.id)?.slosh ?? 0))
  }
}

/** Parse a CSS colour (catalogue solid colour) into [r, g, b], or null. */
export function parseRgbColour(c: string | null | undefined): [number, number, number] | null {
  if (!c) return null
  const s = c.trim()
  if (s[0] === '#') {
    const h = s.slice(1)
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
    if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
    return null
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(s)
  return m ? [+m[1], +m[2], +m[3]] : null
}

/** Draw the continuous interior phenomena (convection, mixing plumes, turbidity, sediment, condensation). */
export function drawContinuumInside(
  ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame, cell: ContinuumCell,
  surface: number | null, floor: number, ppc: number, line: number, time: number, calm: boolean,
  tint?: readonly [number, number, number] | null
) {
  if (calm) return
  const radius = (h: number) => (shape.r[0] > 0 && shape.r[1] === shape.r[0] ? shape.r[0] : radiusAt(shape, h))
  ctx.save()
  cavityPath(ctx, shape, f)
  ctx.clip()
  const half = Math.max(2, (shape.rMax + 0.5) * ppc)
  const yFloor = fy(f, floor), ySurf = surface !== null ? fy(f, surface) : yFloor
  const hLiquid = yFloor - ySurf

  // 1. Convection cells: two slow counter-rotating circulation loops rising from the hot base
  if (cell.convection > 0.08 && hLiquid > 14) {
    ctx.save()
    ctx.globalAlpha = Math.min(0.36, cell.convection * 0.34)
    ctx.strokeStyle = P.waterLine
    ctx.lineWidth = Math.max(0.8, line * 0.9)
    for (const side of [-1, 1]) {
      const cx = f.cx + side * half * 0.36
      const cy = (yFloor + ySurf) / 2
      const rx = half * 0.22, ry = hLiquid * 0.3
      const drift = Math.sin(time * (1.4 + cell.convection * 2) + side) * 2
      ctx.beginPath()
      ctx.ellipse(cx + drift, cy, rx, ry, 0, 0.25, Math.PI * 1.75)
      ctx.stroke()
      // tiny rising arrows along the centre
      const ax = f.cx + side * half * 0.08
      const ay = yFloor - ((time * (14 + cell.convection * 26) + (side > 0 ? 0 : 18)) % Math.max(10, hLiquid * 0.75))
      ctx.beginPath(); ctx.moveTo(ax, ay + 4); ctx.lineTo(ax, ay - 3); ctx.lineTo(ax - 2, ay); ctx.moveTo(ax, ay - 3); ctx.lineTo(ax + 2, ay); ctx.stroke()
    }
    ctx.restore()
  }

  // 2. Mixing plumes: a concentrated colour that curls downward and spreads through the solution
  for (const p of cell.plumes) {
    const a = Math.max(0, 1 - p.age / p.life) * p.strength
    if (a < 0.02) continue
    const x = fx(f, p.x), y = fy(f, Math.min(p.h, (surface ?? shape.top) + 0.1))
    const r = p.r * ppc
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
    const col = `${p.colour[0] | 0},${p.colour[1] | 0},${p.colour[2] | 0}`
    grad.addColorStop(0, `rgba(${col},${a.toFixed(3)})`)
    grad.addColorStop(0.65, `rgba(${col},${(a * 0.45).toFixed(3)})`)
    grad.addColorStop(1, `rgba(${col},0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(x + Math.sin(time * 2.4 + p.age * 3) * 2, y, r, r * 0.7, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // 3. Turbidity + gravitational sediment bed
  if (cell.turbidity > 0.015 && hLiquid > 4) {
    const turb = Math.min(0.62, cell.turbidity * 0.66)
    const tr = tint ? Math.round(tint[0] * 0.78 + 255 * 0.22) : 220
    const tg = tint ? Math.round(tint[1] * 0.78 + 255 * 0.22) : 214
    const tb = tint ? Math.round(tint[2] * 0.78 + 255 * 0.22) : 196
    const grad = ctx.createLinearGradient(0, ySurf, 0, yFloor)
    grad.addColorStop(0, `rgba(${tr},${tg},${tb},${(turb * 0.7).toFixed(3)})`)
    grad.addColorStop(1, `rgba(${tr},${tg},${tb},${Math.min(0.8, turb * 1.55).toFixed(3)})`)
    ctx.fillStyle = grad
    ctx.fillRect(f.cx - half, ySurf, half * 2, hLiquid)
    // suspended specks drifting slowly downward
    const q = adaptiveQuality.tier
    const specks = Math.min(q >= 2 ? 36 : 16, Math.round(cell.turbidity * (q >= 2 ? 40 : 20)))
    ctx.fillStyle = P.ink3 ?? P.ink2
    ctx.globalAlpha = Math.min(0.5, cell.turbidity * 0.6)
    for (let i = 0; i < specks; i++) {
      const u = ((i * 0.6180339887) % 1) * 2 - 1
      const fall = ((time * (0.16 + (i % 5) * 0.03) + i * 0.37) % 1)
      const y = ySurf + fall * hLiquid
      const x = f.cx + u * half * 0.82 * Math.min(1, radius((f.base - y) / ppc) / Math.max(0.01, shape.rMax))
      ctx.beginPath(); ctx.arc(x, y, 0.7 + (i % 3) * 0.35, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
    // Floc clouds: soft clumps of the precipitate forming, then sinking to the floor as they settle.
    if (tint) {
      // 26.66: flat translucent clumps instead of a radial gradient per cloud (a radial fill per clump
      // was one of the costliest parts of a phone frame); fewer still on the lower tiers
      const n = Math.min(q >= 2 ? 14 : 8, Math.max(3, Math.round(cell.turbidity * (q >= 2 ? 20 : 12))))
      const settle = 1 - cell.settled * 0.8
      const a = Math.min(0.50, 0.24 + cell.turbidity * 0.38) * (1 - cell.settled * 0.35) * (0.5 + 0.5 * settle)
      ctx.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`
      for (let i = 0; i < n; i++) {
        const u = ((i * 0.6180339887) % 1) * 1.62 - 0.81
        const phase = (time * 0.10 + i * 0.37) % 1
        const y = ySurf + (0.14 + 0.72 * phase * (1 - cell.settled * 0.6)) * hLiquid
        const x = f.cx + u * half * 0.78
        const rr = Math.max(4, (0.14 + 0.055 * (i % 3)) * half * (0.8 + 0.4 * Math.sin(time * 1.7 + i)))
        ctx.globalAlpha = a * (i % 2 ? 0.75 : 1)
        ctx.beginPath()
        ctx.ellipse(x, y, rr, rr * 0.82, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  }
  if (cell.settled > 0.02 && hLiquid > 3) {
    const bed = Math.min(0.4, cell.settled * 0.62 * Math.max(0.4, cell.turbidity + 0.4)) * hLiquid
    const col = tint ? `rgb(${Math.round(tint[0] * 0.74)},${Math.round(tint[1] * 0.74)},${Math.round(tint[2] * 0.74)})` : (P.ink3 ?? P.ink2)
    ctx.globalAlpha = tint ? 0.86 : 0.28
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(f.cx - half, yFloor)
    for (let i = 0; i <= 12; i++) {
      const u = i / 12
      const x = f.cx - half + 2 * half * u
      const crest = yFloor - bed * (0.75 + 0.22 * Math.sin(u * 9 + cell.settled * 6) + 0.1 * Math.cos(u * 17))
      ctx.lineTo(x, crest)
    }
    ctx.lineTo(f.cx + half, yFloor)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // 4. Condensation on the glass wall above the liquid, sliding slowly toward the surface
  if (cell.droplets.length) {
    ctx.strokeStyle = P.waterLine
    ctx.fillStyle = P.water
    ctx.lineWidth = 0.8
    for (const d of cell.droplets) {
      const h = Math.max((surface ?? shape.h[0]) + d.h * 0.5, d.h)
      const r = radius(h)
      const x = fx(f, d.x * r * 0.9), y = fy(f, h)
      const sr = Math.max(1, d.r * line)
      ctx.beginPath(); ctx.ellipse(x, y, sr, sr * 1.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(x, y - sr * 1.3); ctx.lineTo(x, y - sr * 1.3 - d.speed * 3); ctx.stroke()
    }
  }
  ctx.restore()
}
