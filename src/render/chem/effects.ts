/**
 * What moves on the bench (26.64, D267): bubbles, the stream of a transfer, flames, steam. These are pictures of
 * numbers the core gave — the bubbles of a vessel come at a rate that follows the gas the last steps of the clock
 * released per second, steam appears while the core reports boiling, a flame burns while the vessel's heater is on —
 * and never the other way round. Under reduced motion every effect is a still picture; when the page is hidden
 * nothing is stepped. A full bench costs well under 2 ms a frame: at most a few dozen small shapes per vessel.
 *
 * Bubbles live in the vessel's own coordinates (cm from its axis and its bottom), so they stay in their liquid when
 * the bench is panned or zoomed.
 */
import type { ChemPalette } from './palette'
import type { Frame } from './glass'
import { fx, fy } from './glass'
import { realisticOn } from './realistic'
import { adaptiveQuality } from '../../platform/adaptiveQuality'
import { drawFlame, drawPuff, parseCss } from './fire'

interface Bubble { x: number; h: number; r: number; v: number; phase: number }
interface Ripple { x: number; h: number; age: number; r: number }
interface Pool { bubbles: Bubble[]; ripples: Ripple[]; owed: number; seed: number }

/** Bubbles a second for a gas release (mol/s): three at 10⁻⁷, five more per decade, between 1.5 and 30. */
export function bubbleRate(molPerSecond: number): number {
  if (!(molPerSecond > 1e-9)) return 0
  return Math.min(30, Math.max(1.5, 3 + 5 * Math.log10(molPerSecond / 1e-7)))
}

export interface BubbleRegion {
  f: Frame
  /** Height of the liquid surface and of the floor the bubbles start from, cm. */
  surface: number
  floor: number
  /** Inner radius at a height, cm. */
  radius: (h: number) => number
  /** Where gas forms (screen points: pieces of solid, an electrode, the end of a tube); empty: anywhere on the floor. */
  sources: Array<[number, number]>
}

/** A stream or drops of a transfer, in bench coordinates (cm). */
interface Pour { x: number; top: number; bottom: number; t0: number; duration: number; tint: string; drops: boolean }

export class Effects {
  private pools = new Map<string, Pool>()
  private pours: Pour[] = []
  /** Time of the effects, s: stands still under reduced motion. */
  time = 0

  /** Let `dt` seconds pass (0 under reduced motion and while hidden). */
  step(dt: number) { this.time += dt }

  /** Forget the bubbles of vessels that are gone. */
  keep(ids: Set<string>) { for (const id of this.pools.keys()) if (!ids.has(id.split('#')[0])) this.pools.delete(id) }

  /** True while something is moving: the canvas keeps drawing. */
  busy(): boolean {
    if (this.pours.length) return true
    for (const p of this.pools.values()) if (p.bubbles.length || p.ripples.length) return true
    return false
  }

  /** Bubbles of one vessel (or one source in it: `key` = vessel id, or id#part). `rate`: bubbles a second. */
  bubbles(ctx: CanvasRenderingContext2D, P: ChemPalette, key: string, region: BubbleRegion, rate: number, dt: number, calm: boolean) {
    const { f, surface, floor } = region
    if (surface - floor < 0.15) { this.pools.delete(key); return }
    let pool = this.pools.get(key)
    if (!pool) { if (rate <= 0) return; pool = { bubbles: [], ripples: [], owed: 0, seed: key.length * 7919 + 13 }; this.pools.set(key, pool) }
    const rand = () => { pool!.seed = (pool!.seed * 1664525 + 1013904223) >>> 0; return pool!.seed / 4294967296 }
    const spawn = (h?: number) => {
      const src = region.sources.length ? region.sources[Math.floor(rand() * region.sources.length)] : null
      const h0 = h ?? (src ? Math.abs(src[1] - f.base) / f.ppc : floor)
      const x0 = src ? (src[0] - f.cx) / f.ppc + (rand() - 0.5) * 0.25 : (rand() * 2 - 1) * region.radius(h0) * 0.8
      const r = 0.05 + rand() * 0.11
      pool!.bubbles.push({ x: x0, h: Math.min(Math.max(h0, floor), surface), r, v: 4 + 30 * r + rand() * 2, phase: rand() * 6.28 })
    }
    const cap = Math.max(10, Math.round(42 * adaptiveQuality.detail))
    if (calm) {
      // a still picture of the same thing: a few bubbles on their way up
      pool.bubbles.length = 0
      pool.ripples.length = 0
      const n = Math.min(9, Math.ceil(rate / 3))
      for (let i = 0; i < n; i++) spawn(floor + ((i + 0.5) / n) * (surface - floor))
    } else {
      pool.owed += rate * dt
      while (pool.owed >= 1 && pool.bubbles.length < cap) { pool.owed -= 1; spawn() }
      if (pool.owed > 3) pool.owed = 3
      const alive: Bubble[] = []
      for (const b of pool.bubbles) {
        b.h += b.v * dt
        b.x += Math.sin(this.time * 9 + b.phase) * 0.35 * dt
        if (b.h >= surface - b.r) {
          // a bubble that reaches the surface bursts into a small expanding ring
          if (pool.ripples.length < 10) pool.ripples.push({ x: b.x, h: surface, age: 0, r: b.r })
        } else alive.push(b)
      }
      pool.bubbles = alive
      for (const w of pool.ripples) w.age += dt
      pool.ripples = pool.ripples.filter(w => w.age < 0.35)
      if (!pool.bubbles.length && !pool.ripples.length && rate <= 0) { this.pools.delete(key); return }
    }
    ctx.save()
    ctx.strokeStyle = P.bubble
    ctx.lineWidth = 1
    const span = Math.max(0.2, surface - floor)
    const rich = realisticOn() && adaptiveQuality.detail >= 0.6
    for (const b of pool.bubbles) {
      const lim = Math.max(0, region.radius(b.h) - b.r)
      const x = Math.max(-lim, Math.min(lim, b.x))
      // a bubble expands slightly as it rises, wobbles, and catches a small highlight on its upper-left rim
      const rr = Math.max(1, b.r * f.ppc * (1 + 0.22 * (b.h - floor) / span))
      const px = fx(f, x), py = fy(f, b.h)
      const wob = 1 + 0.1 * Math.sin(this.time * 7.3 + b.phase)
      ctx.beginPath()
      ctx.ellipse(px, py, rr / wob, rr * wob, 0, 0, Math.PI * 2)
      if (rich && rr > 1.6) {
        // gas inside is clear: a faint lit body, a darker refracted lower rim and a bright upper-left gleam
        ctx.fillStyle = P.glassLight
        ctx.globalAlpha = 0.17
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.stroke()
        ctx.save()
        ctx.strokeStyle = P.bubble
        ctx.globalAlpha = 0.55
        ctx.lineWidth = Math.max(1, rr * 0.16)
        ctx.beginPath(); ctx.arc(px, py, rr * 0.86, Math.PI * 0.12, Math.PI * 0.62); ctx.stroke()
        ctx.restore()
        if (rr > 2.4) {
          ctx.save(); ctx.fillStyle = P.glassLight; ctx.globalAlpha = 0.92
          ctx.beginPath(); ctx.ellipse(px - rr * 0.32, py - rr * 0.34, Math.max(0.8, rr * 0.2), Math.max(0.6, rr * 0.13), -0.6, 0, Math.PI * 2); ctx.fill()
          ctx.restore()
        }
      } else ctx.stroke()
    }
    for (const w of pool.ripples) {
      const u = w.age / 0.35
      ctx.globalAlpha = 0.65 * (1 - u)
      ctx.beginPath()
      ctx.ellipse(fx(f, w.x), fy(f, w.h), Math.max(2, (w.r + 0.22 * u) * f.ppc), Math.max(0.8, 0.06 * f.ppc), 0, Math.PI, 0)
      ctx.stroke()
    }
    ctx.restore()
  }

  /**
   * A flame with its base centred at (x, y): `size` px wide. The volumetric renderer (fire.ts) paints a
   * multi-shell plume with a blue base, a white-hot cone, turbulent puffs, embers and light; with realistic
   * lighting off the older flat teardrop keeps the schematic bench.
   */
  flame(ctx: CanvasRenderingContext2D, P: ChemPalette, x: number, y: number, size: number, kind: 'soft' | 'blast', calm: boolean, colour?: string) {
    if (realisticOn()) {
      drawFlame(ctx, P, x, y, size, kind, calm, colour, this.time, adaptiveQuality.tier)
      return
    }
    const t = calm ? 0 : this.time
    const h = size * (kind === 'blast' ? 3.1 : 2.3) * (1 + 0.07 * Math.sin(t * 13.1) + 0.05 * Math.sin(t * 7.3 + 1))
    const sway = size * 0.12 * Math.sin(t * 5.7)
    const outer = colour ?? (kind === 'blast' ? P.flameBlue : P.flameOuter)
    const inner = kind === 'blast' ? P.glassLight : P.flameInner
    ctx.save()
    ctx.fillStyle = P.glow
    ctx.globalAlpha = 0.12
    ctx.beginPath(); ctx.ellipse(x + sway * 0.4, y - h * 0.45, size * 1.2, h * 0.62, 0, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 0.07
    ctx.beginPath(); ctx.ellipse(x + sway * 0.4, y - h * 0.45, size * 1.85, h * 0.82, 0, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    const tongue = (w: number, hh: number, fill: string, alpha = 1) => {
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.moveTo(x - w / 2, y)
      ctx.bezierCurveTo(x - w * 0.75, y - hh * 0.45, x - w * 0.1 + sway, y - hh * 0.7, x + sway, y - hh)
      ctx.bezierCurveTo(x + w * 0.1 + sway, y - hh * 0.7, x + w * 0.75, y - hh * 0.45, x + w / 2, y)
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
      ctx.restore()
    }
    tongue(size, h, outer)
    tongue(size * 0.66, h * 0.72, outer, 0.6)
    tongue(size * 0.42, h * 0.46, inner)
  }

  /** Steam rising from a mouth `width` px wide at (x, y): billowing volume, thinning as it cools. */
  steam(ctx: CanvasRenderingContext2D, P: ChemPalette, x: number, y: number, width: number, calm: boolean) {
    const t = calm ? 0 : this.time
    const c = parseCss(P.steam) ?? [140, 150, 170]
    const rgb: [number, number, number] = [c[0], c[1], c[2]]
    const rise = Math.max(34, width * 1.5)
    const q = adaptiveQuality.tier
    const n = q >= 2 ? 10 : q >= 1 ? 7 : 4
    ctx.save()
    for (let i = 0; i < n; i++) {
      const u = ((t * (0.34 + (i % 3) * 0.05) + i * 0.6180339887) % 1 + 1) % 1
      const drift = Math.sin(t * 1.7 + i * 2.3) * width * 0.16 * (0.25 + u)
      const px = x + (i % 2 ? 1 : -1) * width * (0.1 + 0.24 * u) * hashSeed(i * 3.7) + drift
      const py = y - 3 - u * rise * (0.85 + 0.25 * hashSeed(i * 5.1))
      const r = Math.max(2.5, width * (0.11 + 0.32 * u) * (0.8 + 0.4 * hashSeed(i * 7.9)))
      const alpha = 0.2 * Math.pow(1 - u, 1.25) * Math.min(1, u * 8)
      drawPuff(ctx, rgb, px, py, r, alpha, 0.9)
    }
    // a couple of thin wisps for structure at the source
    if (q >= 1 && realisticOn()) {
      ctx.strokeStyle = P.steam
      ctx.lineCap = 'round'
      ctx.lineWidth = Math.max(1.2, width * 0.045)
      ctx.globalAlpha = 0.34
      for (let k = -1; k <= 1; k += 2) {
        ctx.beginPath()
        for (let i = 0; i <= 8; i++) {
          const s = i / 8
          const px = x + k * width * 0.18 + Math.sin(s * 4.2 + t * 2.1 + k) * width * 0.1 * (0.3 + s)
          const py = y - 4 - s * rise * 0.55
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py)
        }
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  /** Show a transfer: a stream (or drops) falling at bench x from `top` to `bottom` (cm). */
  pour(x: number, top: number, bottom: number, tint: string, drops = false, duration = 0.7) {
    this.pours.push({ x, top, bottom, t0: this.time, duration, tint, drops })
    if (this.pours.length > 6) this.pours.shift()
  }

  /** Draw the running transfers; `sx`, `sy` map bench coordinates to the screen. */
  drawPours(ctx: CanvasRenderingContext2D, P: ChemPalette, sx: (x: number) => number, sy: (y: number) => number, ppc: number, calm: boolean) {
    if (!this.pours.length) return
    // a still picture cannot play out: under reduced motion the stream is skipped (the level simply changes)
    if (calm) { this.pours.length = 0; return }
    this.pours = this.pours.filter(p => this.time - p.t0 < p.duration)
    ctx.save()
    for (const p of this.pours) {
      const u = (this.time - p.t0) / p.duration
      const x = sx(p.x), y0 = sy(p.top), y1 = sy(p.bottom)
      ctx.fillStyle = p.tint
      ctx.strokeStyle = P.waterLine
      ctx.lineWidth = 1
      if (p.drops) {
        for (let k = 0; k < 3; k++) {
          const s = (u * 1.6 + k * 0.33) % 1
          const y = y0 + (y1 - y0) * s * s
          const rx = Math.max(1.5, 0.09 * ppc), ry = Math.max(2, 0.14 * ppc)
          ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          if (realisticOn()) {
            ctx.fillStyle = P.glassLight; ctx.globalAlpha = 0.7
            ctx.beginPath(); ctx.arc(x - rx * 0.3, y - ry * 0.3, Math.max(0.7, rx * 0.25), 0, Math.PI * 2); ctx.fill()
            ctx.globalAlpha = 1; ctx.fillStyle = p.tint
          }
        }
      } else {
        // the stream grows down, then its upper end falls away
        const head = y0 + (y1 - y0) * Math.min(1, u * 3), tail = y0 + (y1 - y0) * Math.max(0, u * 3 - 2)
        const w = Math.max(2, 0.22 * ppc)
        if (realisticOn() && head > tail && typeof ctx.createLinearGradient === 'function') {
          const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0)
          g.addColorStop(0, P.waterLine)
          g.addColorStop(0.32, p.tint)
          g.addColorStop(0.46, P.glassLight)
          g.addColorStop(0.7, p.tint)
          g.addColorStop(1, P.waterLine)
          ctx.fillStyle = g
          ctx.fillRect(x - w / 2, tail, w, head - tail)
        } else {
          ctx.fillRect(x - w / 2, tail, w, head - tail)
        }
        ctx.beginPath(); ctx.moveTo(x - w / 2, tail); ctx.lineTo(x - w / 2, head); ctx.moveTo(x + w / 2, tail); ctx.lineTo(x + w / 2, head); ctx.stroke()
        // Impact splash and an expanding ring where the jet meets the surface
        if (realisticOn() && head >= y1 - 1 && adaptiveQuality.detail >= 0.5) {
          const splash = (u * 5) % 1
          ctx.save()
          ctx.strokeStyle = P.waterLine
          ctx.globalAlpha = 0.7 * (1 - splash)
          ctx.lineWidth = 1
          ctx.beginPath(); ctx.ellipse(x, y1, w * (0.9 + splash * 2.4), Math.max(1, w * 0.22 * (0.9 + splash)), 0, 0, Math.PI * 2); ctx.stroke()
          ctx.fillStyle = P.glassLight
          for (let k = -1; k <= 1; k += 2) {
            ctx.globalAlpha = 0.65 * (1 - splash)
            ctx.beginPath(); ctx.arc(x + k * w * (0.6 + splash * 1.4), y1 - 3 - Math.sin(splash * Math.PI) * w * 1.6, Math.max(0.8, w * 0.16), 0, Math.PI * 2); ctx.fill()
          }
          ctx.restore()
        }
      }
    }
    ctx.restore()
  }
}

/** Small deterministic hash for the steam puffs. */
function hashSeed(n: number): number {
  const v = Math.sin(n * 91.7 + 13.1) * 43758.5453
  return v - Math.floor(v)
}
