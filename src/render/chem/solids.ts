/**
 * Solids in a vessel (26.64, D267; material rendering 26.67). Fine solids — powders, fresh precipitates, small
 * crystals, gel — lie as a settled layer whose look follows the texture key of the catalogue (`powder`, `crystal`,
 * `floc`, `gel`); pieces of metal and rock are drawn by their form (`granule`, `pellet`, `chip`, `ribbon`, `foil`,
 * `sheet`, `lump`, `wire`, `rod`). Colours are the catalogue's (`display[id].color`); a solid without one gets the
 * neutral solid tone. How much room a solid takes is drawing only: mass over density times a packing factor per
 * texture.
 *
 * With realistic lighting on, each form is given its material: powder as a grainy heap with a crest and shaded
 * depth, crystals as faceted shards with sparkle, precipitate as billowing flocculent clouds, gels as glossy
 * translucent slabs, and metal pieces as shaded bodies with specular highlights and contact shadows.
 */
import type { VesselShape } from '../../chem/apparatus'
import { levelOf, radiusAt } from '../../chem/apparatus'
import type { ChemPalette } from './palette'
import type { Frame } from './glass'
import { cavityPath, fy } from './glass'
import { realisticOn, quality as realismQuality } from './realistic'
import { parseCss, mixRgb, cssRgb, drawPuff } from './fire'
import type { RGB } from './fire'

export interface SolidDraw { id: string; form: string; g: number; colour: string | null; texture: string | null; rho: number | null }

const PIECES = new Set(['granule', 'pellet', 'chip', 'ribbon', 'foil', 'sheet', 'lump', 'wire', 'rod'])
/** Bulk volume of a settled solid over the volume of the solid itself. */
const PACK: Record<string, number> = { powder: 2.2, crystal: 1.7, floc: 6, gel: 8 }

const isPiece = (s: SolidDraw) => PIECES.has(s.form)
const lookOf = (s: SolidDraw) => (s.texture && s.texture in PACK ? s.texture : s.form === 'crystal' ? 'crystal' : 'powder')

/** Volume (mL) the settled fine solids take at the bottom: the liquid stands on it. */
export function settledVolume(solids: SolidDraw[]): number {
  let v = 0
  for (const s of solids) if (!isPiece(s) && s.g > 0) v += (s.g / (s.rho ?? 2.5)) * PACK[lookOf(s)]
  return v
}

/** A small deterministic generator: the same solid is drawn the same way every frame. */
function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000 }
}

function rgbOf(c: string | null, fallback: string): RGB {
  const p = parseCss(c) ?? parseCss(fallback)
  return p ? [p[0], p[1], p[2]] : [170, 174, 182]
}

/** Settled fine solids in a realistic material style. Returns bubble source points. */
function drawFineRealistic(ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame, solids: SolidDraw[], q: 0 | 1 | 2, line: number): Array<[number, number]> {
  const sources: Array<[number, number]> = []
  const span = (shape.rMax + 1) * f.ppc
  const grad = typeof ctx.createLinearGradient === 'function'
  let below = 0
  for (const s of solids) {
    if (isPiece(s) || !(s.g > 0)) continue
    const look = lookOf(s)
    const vol = (s.g / (s.rho ?? 2.5)) * PACK[look]
    const h0 = levelOf(shape, below)
    below += vol
    let h1 = levelOf(shape, below)
    // A trace of precipitate is still a visible layer: flocculent solids get a soft cloudy bed a few
    // pixels deep so a reaction that makes a little solid reads at a glance.
    const minPx = look === 'floc' ? Math.max(6, 0.14 * f.ppc) : look === 'powder' ? Math.max(3, 0.07 * f.ppc) : 2
    if ((h1 - h0) * f.ppc < minPx) h1 = h0 + minPx / f.ppc
    const y0 = fy(f, h0), y1 = fy(f, h1)
    const top = Math.min(y0, y1), hgt = Math.abs(y0 - y1)
    const up = f.flip ? 1 : -1
    const rr = Math.max(2, radiusAt(shape, h1) * f.ppc)
    const base = rgbOf(s.colour, P.solid)
    const rand = rng(s.id + look)
    const alpha = look === 'gel' ? 0.62 : look === 'floc' ? 0.9 : 1

    ctx.save()
    ctx.globalAlpha = alpha
    // 1. Silhouette of the heap
    const heap = () => {
      ctx.beginPath()
      if (look === 'powder') {
        // a low, wide heap: rounded crest with a slight angle of repose, uneven grains along the top
        ctx.moveTo(f.cx - span, y0)
        ctx.lineTo(f.cx - span, top + up * hgt * 0.4)
        const n = 10
        for (let i = 0; i <= n; i++) {
          const u = i / n
          const x = f.cx - span + 2 * span * u
          const crest = Math.sin(Math.PI * u) * (0.35 + 0.35 * rand()) * Math.min(hgt * 0.6, 0.5 * f.ppc)
          ctx.lineTo(x, top + up * crest)
        }
        ctx.lineTo(f.cx + span, y0)
      } else if (look === 'crystal') {
        // jagged crystal shards along the top
        ctx.moveTo(f.cx - span, y0)
        const n = 14
        for (let i = 0; i <= n; i++) {
          const u = i / n
          const x = f.cx - span + 2 * span * u
          const spike = (i % 2 ? 0.55 + rand() * 0.45 : 0.15 + rand() * 0.2) * Math.min(hgt * 0.75, 0.55 * f.ppc)
          ctx.lineTo(x, top + up * spike)
        }
        ctx.lineTo(f.cx + span, y0)
      } else if (look === 'floc') {
        // billowing flocculent clouds: overlapping rounded lobes
        ctx.moveTo(f.cx - span, y0)
        let x = f.cx - span
        const lobes = 7
        for (let i = 0; i < lobes; i++) {
          const w = (2 * span) / lobes
          const lift = (0.35 + rand() * 0.9) * Math.min(hgt * 0.6, 0.45 * f.ppc)
          ctx.quadraticCurveTo(x + w * 0.2, top + up * lift, x + w * 0.5, top + up * lift * 0.75)
          ctx.quadraticCurveTo(x + w * 0.8, top + up * (lift * 1.15), x + w, top + up * 0.06 * Math.min(hgt, f.ppc))
          x += w
        }
        ctx.lineTo(f.cx + span, y0)
      } else {
        // gel: a rounded, glossy slab with a slow wave along the top
        ctx.moveTo(f.cx - span, y0)
        ctx.lineTo(f.cx - span, top + up * Math.min(hgt * 0.6, 4))
        for (let i = 0; i <= 6; i++) {
          const u = i / 6
          const x = f.cx - span + 2 * span * u
          ctx.lineTo(x, top + up * (0.5 + 0.5 * Math.sin(u * 6.0 + 0.7)) * Math.min(hgt * 0.35, 0.3 * f.ppc))
        }
        ctx.lineTo(f.cx + span, y0)
      }
      ctx.closePath()
    }
    heap()
    if (grad) {
      const g = ctx.createLinearGradient(0, top, 0, y0)
      g.addColorStop(0, cssRgb(mixRgb(base, [255, 255, 255], look === 'gel' ? 0.42 : 0.3)))
      g.addColorStop(0.38, cssRgb(mixRgb(base, [255, 255, 255], 0.08)))
      g.addColorStop(1, cssRgb(mixRgb(base, [0, 0, 0], look === 'floc' ? 0.16 : 0.3)))
      ctx.fillStyle = g
    } else ctx.fillStyle = cssRgb(base)
    ctx.fill()
    // cylindrical shading: the heap is darker toward the glass walls
    if (grad && q > 0) {
      const xg = ctx.createLinearGradient(f.cx - rr, 0, f.cx + rr, 0)
      xg.addColorStop(0, 'rgba(0,0,0,0.26)')
      xg.addColorStop(0.22, 'rgba(255,255,255,0.10)')
      xg.addColorStop(0.55, 'rgba(0,0,0,0)')
      xg.addColorStop(0.86, 'rgba(0,0,0,0.16)')
      xg.addColorStop(1, 'rgba(0,0,0,0.3)')
      ctx.fillStyle = xg
      ctx.fill()
    }
    ctx.globalAlpha = 1
    // a pale solid on a pale pane still needs an edge to read: a soft contour around the heap
    const lum = (base[0] * 0.299 + base[1] * 0.587 + base[2] * 0.114) / 255
    if (lum > 0.55 && q >= 1) {
      heap()
      ctx.strokeStyle = 'rgba(36,48,66,0.34)'
      ctx.lineWidth = Math.max(0.8, line * 0.8)
      ctx.stroke()
    }

    // Flocculent precipitate: soft cloud lobes hanging above the bed into the liquid, so the new solid
    // reads as a swirling precipitate rather than a flat band at the bottom.
    if (look === 'floc' && q >= 1) {
      const n = q >= 2 ? 7 : 4
      const rise = Math.min(1.35 * f.ppc, hgt * 2.6 + 0.35 * f.ppc)
      for (let i = 0; i < n; i++) {
        const u = (i * 0.6180339887) % 1
        const cx = f.cx + (rand() * 2 - 1) * rr * 0.7
        const cy = top + up * (0.15 + 0.85 * rand()) * rise
        const r = Math.max(4, (0.16 + 0.16 * rand()) * rr)
        drawPuff(ctx, mixRgb(base, [255, 255, 255], 0.18), cx, cy, r, (0.26 + 0.16 * (1 - u)) * alpha, 0.8)
      }
    }
    // 2. Material detail
    ctx.save()
    heap()
    ctx.clip()
    if (look === 'powder') {
      // grains: light and dark specks, denser at the surface
      const n = Math.min(70, Math.max(16, Math.round((rr * 2 * hgt) / 16)))
      for (let i = 0; i < n; i++) {
        const x = f.cx + (rand() * 2 - 1) * span
        const y = top + rand() * (hgt + 2 * f.ppc * 0.35)
        const light = i % 3 === 0
        ctx.fillStyle = light ? cssRgb(mixRgb(base, [255, 255, 255], 0.55)) : cssRgb(mixRgb(base, [0, 0, 0], 0.3))
        const sz = 0.9 + rand() * 1.4
        ctx.globalAlpha = 0.4 + rand() * 0.35
        ctx.fillRect(x, y, sz, sz)
      }
      ctx.globalAlpha = 1
    } else if (look === 'crystal') {
      // faceted shards: bright and dark triangles with thin edges and sparkles
      const n = Math.min(26, Math.max(6, Math.round((rr * 2 * hgt) / 42)))
      for (let i = 0; i < n; i++) {
        const x = f.cx + (rand() * 2 - 1) * span * 0.92
        const y = top + rand() * hgt
        const k = 2.2 + rand() * 3.2
        const tilt = (rand() - 0.5) * 0.9
        ctx.beginPath()
        ctx.moveTo(x, y - k); ctx.lineTo(x + k * 0.72, y + tilt * k); ctx.lineTo(x, y + k * 0.8); ctx.lineTo(x - k * 0.72, y + tilt * k); ctx.closePath()
        ctx.fillStyle = cssRgb(mixRgb(base, [255, 255, 255], 0.3 + rand() * 0.35), 0.55)
        ctx.fill()
        ctx.strokeStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.25), 0.4)
        ctx.lineWidth = Math.max(0.6, line * 0.55)
        ctx.stroke()
        if (q > 0 && i % 4 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          ctx.beginPath(); ctx.arc(x - k * 0.25, y - k * 0.25, 0.9, 0, Math.PI * 2); ctx.fill()
        }
      }
    } else if (look === 'floc') {
      // soft lighter clumps across the floc
      const n = Math.min(14, Math.max(4, Math.round(rr * 2 / 12)))
      for (let i = 0; i < n; i++) {
        const cx = f.cx + (rand() * 2 - 1) * span * 0.8, cy = top + rand() * hgt
        const rw = Math.max(3, (0.18 + rand() * 0.22) * rr), rh = Math.max(2, rw * (0.45 + rand() * 0.3))
        ctx.fillStyle = cssRgb(mixRgb(base, [255, 255, 255], 0.35 + rand() * 0.25), 0.32)
        ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill()
      }
    } else {
      // gel gloss: a long highlight just below the top and a faint internal refraction band
      ctx.fillStyle = 'rgba(255,255,255,0.34)'
      ctx.beginPath(); ctx.ellipse(f.cx - rr * 0.2, top + up * Math.min(3, hgt * 0.3), rr * 0.55, Math.max(1.2, hgt * 0.1), 0, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()

    // 3. Soft top light edge
    ctx.strokeStyle = cssRgb(mixRgb(base, [255, 255, 255], 0.55), 0.6)
    ctx.lineWidth = Math.max(0.8, line * 0.8)
    ctx.beginPath(); ctx.moveTo(f.cx - rr * 0.86, top + up * 1.2); ctx.lineTo(f.cx + rr * 0.86, top + up * 1.2); ctx.stroke()
    ctx.restore()
    sources.push([f.cx - rr * 0.4, top + up * 0.6], [f.cx + rr * 0.3, top + up * 0.6])
  }
  return sources
}

/** Metal / rock pieces in a realistic material style. */
function drawPiecesRealistic(ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame, solids: SolidDraw[], floor: number, q: 0 | 1 | 2, line: number): Array<[number, number]> {
  const sources: Array<[number, number]> = []
  const grad = typeof ctx.createRadialGradient === 'function'
  for (const s of solids) {
    if (!isPiece(s) || !(s.g > 0)) continue
    const rand = rng(s.id + s.form)
    const size = Math.max(2.8, Math.min(0.34 * f.ppc, radiusAt(shape, floor + 0.3) * f.ppc * 0.5))
    const base = rgbOf(s.colour, P.metal)
    const yFloor = fy(f, floor), up = f.flip ? 1 : -1
    const rAt = (lift: number) => Math.max(size, radiusAt(shape, floor + lift / f.ppc) * f.ppc - size)
    ctx.save()
    if (s.form === 'granule' || s.form === 'pellet' || s.form === 'chip') {
      const n = Math.max(1, Math.min(14, Math.round(s.g / (s.form === 'chip' ? 0.4 : 0.25))))
      for (let i = 0; i < n; i++) {
        const row = i < 8 ? 0 : 1
        const x = f.cx + (rand() * 2 - 1) * rAt(size * (1 + row * 1.6))
        const y = yFloor + up * size * (0.9 + row * 1.6)
        const rw = size * (0.8 + rand() * 0.4), rh = size * (0.62 + rand() * 0.3)
        // contact shadow beneath the piece
        ctx.fillStyle = 'rgba(0,0,0,0.24)'
        ctx.beginPath(); ctx.ellipse(x, y + up * -rh * 0.65, rw * 1.05, rh * 0.42, 0, 0, Math.PI * 2); ctx.fill()
        if (s.form === 'chip') {
          const a = rand() * 6, pts: Array<[number, number]> = []
          for (let k = 0; k < 5; k++) { const an = a + (k * Math.PI * 2) / 5, d = size * (0.7 + rand() * 0.55); pts.push([x + Math.cos(an) * d, y + Math.sin(an) * d]) }
          ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath()
          ctx.fillStyle = grad ? (() => { const g = ctx.createLinearGradient(x - rw, y - rh, x + rw, y + rh); g.addColorStop(0, cssRgb(mixRgb(base, [255, 255, 255], 0.48))); g.addColorStop(0.5, cssRgb(base)); g.addColorStop(1, cssRgb(mixRgb(base, [0, 0, 0], 0.4))); return g })() : cssRgb(base)
          ctx.fill()
          ctx.strokeStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.5), 0.75)
          ctx.lineWidth = Math.max(0.7, line * 0.65)
          ctx.stroke()
          ctx.fillStyle = cssRgb(mixRgb(base, [255, 255, 255], 0.65), 0.8)
          ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(x, y); ctx.lineTo(pts[1][0], pts[1][1]); ctx.closePath(); ctx.fill()
        } else {
          ctx.beginPath(); ctx.ellipse(x, y, rw, rh, rand() * 3, 0, Math.PI * 2)
          if (grad) {
            const g = ctx.createRadialGradient(x - rw * 0.35, y - up * rh * 0.4, rw * 0.08, x, y, rw * 1.25)
            g.addColorStop(0, cssRgb(mixRgb(base, [255, 255, 255], 0.68)))
            g.addColorStop(0.32, cssRgb(mixRgb(base, [255, 255, 255], 0.18)))
            g.addColorStop(0.72, cssRgb(base))
            g.addColorStop(1, cssRgb(mixRgb(base, [0, 0, 0], 0.45)))
            ctx.fillStyle = g
          } else ctx.fillStyle = cssRgb(base)
          ctx.fill()
          ctx.strokeStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.5), 0.6)
          ctx.lineWidth = Math.max(0.7, line * 0.6)
          ctx.stroke()
          if (q >= 1) {
            ctx.fillStyle = 'rgba(255,255,255,0.78)'
            ctx.beginPath(); ctx.ellipse(x - rw * 0.34, y - up * rh * 0.42, Math.max(0.7, rw * 0.22), Math.max(0.5, rh * 0.16), -0.5, 0, Math.PI * 2); ctx.fill()
          }
        }
        if (i < 4) sources.push([x, y + up * size])
      }
    } else if (s.form === 'lump') {
      const d = Math.min(rAt(0), Math.max(size * 1.6, Math.cbrt(s.g / (s.rho ?? 2.5)) * 0.62 * f.ppc))
      const cx = f.cx, cy = yFloor + up * d * 0.9
      const pts: Array<[number, number]> = []
      for (let k = 0; k < 8; k++) { const an = (k * Math.PI * 2) / 8 + rand() * 0.2, e = d * (0.8 + rand() * 0.32); pts.push([cx + Math.cos(an) * e, cy + Math.sin(an) * e * 0.88]) }
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.26)'
      ctx.beginPath(); ctx.ellipse(cx, cy + d * 0.72, d * 1.05, d * 0.3, 0, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath()
      if (grad) {
        const g = ctx.createRadialGradient(cx - d * 0.3, cy - d * 0.4, d * 0.1, cx, cy, d * 1.35)
        g.addColorStop(0, cssRgb(mixRgb(base, [255, 255, 255], 0.42)))
        g.addColorStop(0.45, cssRgb(base))
        g.addColorStop(1, cssRgb(mixRgb(base, [0, 0, 0], 0.5)))
        ctx.fillStyle = g
      } else ctx.fillStyle = cssRgb(base)
      ctx.fill()
      // faceted highlights on the lit upper-left planes
      ctx.save(); ctx.clip()
      ctx.fillStyle = cssRgb(mixRgb(base, [255, 255, 255], 0.5), 0.5)
      ctx.beginPath(); ctx.moveTo(pts[5][0], pts[5][1]); ctx.lineTo(cx, cy); ctx.lineTo(pts[6][0], pts[6][1]); ctx.closePath(); ctx.fill()
      ctx.fillStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.32), 0.45)
      ctx.beginPath(); ctx.moveTo(pts[1][0], pts[1][1]); ctx.lineTo(cx, cy); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath(); ctx.fill()
      ctx.restore()
      ctx.strokeStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.5), 0.7)
      ctx.lineWidth = Math.max(0.8, line * 0.75)
      ctx.stroke()
      sources.push([cx, cy - d * 0.9])
    } else {
      // ribbon, foil, wire, sheet, rod: a metallic strip with cylindrical highlight and a soft shadow
      const len = Math.min((shape.full - floor) * 0.8, 1.5 + s.g * (s.form === 'wire' ? 4 : 2.5)) * f.ppc
      const w = s.form === 'foil' || s.form === 'sheet' ? size * 2.2 : s.form === 'wire' || s.form === 'rod' ? Math.max(1.8, size * 0.42) : size * 0.95
      const lean = rAt(len) * 0.5
      const topX = f.cx + lean, topY = yFloor + up * len
      const strip = () => {
        ctx.beginPath()
        ctx.moveTo(f.cx - lean - w / 2, yFloor)
        ctx.quadraticCurveTo(f.cx - lean * 0.2 - w / 2, yFloor + up * len * 0.5, topX - w / 2, topY)
        ctx.lineTo(topX + w / 2, topY)
        ctx.quadraticCurveTo(f.cx - lean * 0.2 + w / 2, yFloor + up * len * 0.5, f.cx - lean + w / 2, yFloor)
        ctx.closePath()
      }
      ctx.save(); ctx.translate(2, 2); ctx.fillStyle = 'rgba(0,0,0,0.16)'; strip(); ctx.fill(); ctx.restore()
      strip()
      if (grad) {
        const g = ctx.createLinearGradient(f.cx - w, 0, f.cx + w, 0)
        const stops: Array<[number, string]> = [
          [0, cssRgb(mixRgb(base, [0, 0, 0], 0.45))],
          [0.22, cssRgb(mixRgb(base, [255, 255, 255], 0.6))],
          [0.45, cssRgb(base)],
          [0.78, cssRgb(mixRgb(base, [0, 0, 0], 0.32))],
          [1, cssRgb(mixRgb(base, [0, 0, 0], 0.5))]
        ]
        for (const [pos, col] of stops) g.addColorStop(pos, col)
        ctx.fillStyle = g
      } else ctx.fillStyle = cssRgb(base)
      ctx.fill()
      ctx.strokeStyle = cssRgb(mixRgb(base, [0, 0, 0], 0.45), 0.7)
      ctx.lineWidth = Math.max(0.7, line * 0.7)
      ctx.stroke()
      if (q >= 1 && (s.form === 'wire' || s.form === 'rod')) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'
        ctx.lineWidth = Math.max(0.8, w * 0.16)
        ctx.beginPath(); ctx.moveTo(f.cx - lean * 0.1 - w * 0.2, yFloor + up * len * 0.08); ctx.quadraticCurveTo(f.cx - lean * 0.24 - w * 0.2, yFloor + up * len * 0.5, topX - w * 0.2, topY - up * 3); ctx.stroke()
      }
      sources.push([f.cx - lean * 0.2, yFloor + up * len * 0.5], [f.cx + lean * 0.5, yFloor + up * len * 0.8])
    }
  }
  ctx.restore()
  return sources
}

/**
 * Draw the solids of a vessel. Returns the screen points gas would rise from (the pieces, or the top of the settled
 * layer), for the bubbles.
 */
export function drawSolids(ctx: CanvasRenderingContext2D, P: ChemPalette, shape: VesselShape, f: Frame, solids: SolidDraw[], uTube = false, line = 1): Array<[number, number]> {
  const sources: Array<[number, number]> = []
  if (!solids.some(s => s.g > 0)) return sources
  const realistic = realisticOn()
  ctx.save()
  cavityPath(ctx, shape, f, uTube)
  ctx.clip()
  if (realistic) {
    // fine solids and pieces share one floor: the pieces rest on what has settled
    const fine = drawFineRealistic(ctx, P, shape, f, solids.filter(s => !isPiece(s)), realismQuality(), line)
    let below = 0
    for (const s of solids) if (!isPiece(s) && s.g > 0) below += (s.g / (s.rho ?? 2.5)) * PACK[lookOf(s)]
    const pieces = drawPiecesRealistic(ctx, P, shape, f, solids, levelOf(shape, below), realismQuality(), line)
    ctx.restore()
    return [...fine, ...pieces]
  }
  const span = (shape.rMax + 1) * f.ppc
  let below = 0
  for (const s of solids) {
    if (isPiece(s) || !(s.g > 0)) continue
    const look = lookOf(s)
    const vol = (s.g / (s.rho ?? 2.5)) * PACK[look]
    const h0 = levelOf(shape, below)
    below += vol
    let h1 = levelOf(shape, below)
    // a trace of solid is still seen: at least two pixels
    if ((h1 - h0) * f.ppc < 2) h1 = h0 + 2 / f.ppc
    const y0 = fy(f, h0), y1 = fy(f, h1)
    const top = Math.min(y0, y1), hgt = Math.abs(y0 - y1)
    const rand = rng(s.id + look)
    ctx.fillStyle = s.colour ?? P.solid
    ctx.globalAlpha = look === 'gel' ? 0.55 : look === 'floc' ? 0.8 : 1
    if (look === 'floc' || look === 'gel') {
      // an uneven top: lobes for a floc, a slow wave for a gel
      ctx.beginPath()
      ctx.moveTo(f.cx - span, y0)
      const n = look === 'floc' ? 9 : 4
      for (let i = 0; i <= n; i++) {
        const x = f.cx - span + (2 * span * i) / n
        const lift = (look === 'floc' ? 0.35 + rand() * 0.9 : 0.5 + 0.5 * Math.sin(i * 1.7)) * Math.min(hgt * 0.5, 0.35 * f.ppc)
        ctx.quadraticCurveTo(x - span / n, top - lift * (f.flip ? -1 : 1), x, top)
      }
      ctx.lineTo(f.cx + span, y0)
      ctx.closePath()
      ctx.fill()
    } else ctx.fillRect(f.cx - span, top, span * 2, hgt)
    ctx.globalAlpha = 1
    // texture marks and the top edge, in ink so that a white solid shows on a white bench
    ctx.strokeStyle = P.ink3
    ctx.fillStyle = P.ink3
    ctx.lineWidth = Math.max(0.75, line * 0.7)
    const r = radiusAt(shape, h1) * f.ppc
    const marks = Math.min(60, Math.round((r * 2 * hgt) / 26))
    ctx.globalAlpha = 0.5
    for (let i = 0; i < marks; i++) {
      const x = f.cx + (rand() * 2 - 1) * r, y = top + rand() * hgt
      if (look === 'crystal') { const k = 1.6 + rand() * 1.4; ctx.beginPath(); ctx.moveTo(x, y - k); ctx.lineTo(x + k, y); ctx.lineTo(x, y + k); ctx.lineTo(x - k, y); ctx.closePath(); ctx.stroke() }
      else if (look === 'powder') ctx.fillRect(x, y, 1, 1)
    }
    ctx.globalAlpha = 0.8
    if (look === 'powder' || look === 'crystal') { ctx.beginPath(); ctx.moveTo(f.cx - r, y1); ctx.lineTo(f.cx + r, y1); ctx.stroke() }
    ctx.globalAlpha = 1
    sources.push([f.cx - r * 0.4, y1], [f.cx + r * 0.3, y1])
  }
  // pieces rest on what has settled
  const floor = levelOf(shape, below)
  for (const s of solids) {
    if (!isPiece(s) || !(s.g > 0)) continue
    const rand = rng(s.id + s.form)
    const size = Math.max(2.5, Math.min(0.26 * f.ppc, radiusAt(shape, floor + 0.3) * f.ppc * 0.45))
    ctx.fillStyle = s.colour ?? P.metal
    ctx.strokeStyle = P.ink2
    ctx.lineWidth = Math.max(0.75, line * 0.8)
    const yFloor = fy(f, floor), up = f.flip ? 1 : -1
    const rAt = (lift: number) => Math.max(size, radiusAt(shape, floor + lift / f.ppc) * f.ppc - size)
    if (s.form === 'granule' || s.form === 'pellet' || s.form === 'chip') {
      const n = Math.max(1, Math.min(14, Math.round(s.g / (s.form === 'chip' ? 0.4 : 0.25))))
      for (let i = 0; i < n; i++) {
        const row = i < 8 ? 0 : 1
        const x = f.cx + (rand() * 2 - 1) * rAt(size * (1 + row * 1.6)), y = yFloor + up * size * (0.9 + row * 1.6)
        ctx.beginPath()
        if (s.form !== 'chip') ctx.ellipse(x, y, size * (0.8 + rand() * 0.4), size * (0.7 + rand() * 0.3), rand() * 3, 0, Math.PI * 2)
        else { const a = rand() * 6; for (let k = 0; k < 5; k++) { const q = a + (k * Math.PI * 2) / 5, d = size * (0.7 + rand() * 0.6); if (k) ctx.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d); else ctx.moveTo(x + Math.cos(q) * d, y + Math.sin(q) * d) } ctx.closePath() }
        ctx.fill(); ctx.stroke()
        if (i < 4) sources.push([x, y + up * size])
      }
    } else if (s.form === 'lump') {
      const d = Math.min(rAt(0), Math.max(size * 1.6, Math.cbrt(s.g / (s.rho ?? 2.5)) * 0.62 * f.ppc))
      ctx.beginPath()
      for (let k = 0; k < 7; k++) { const q = (k * Math.PI * 2) / 7, e = d * (0.8 + rand() * 0.35); const x = f.cx + Math.cos(q) * e, y = yFloor + up * d * 0.9 + Math.sin(q) * e * 0.85; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
      ctx.closePath(); ctx.fill(); ctx.stroke()
      sources.push([f.cx, yFloor + up * d * 1.8])
    } else {
      // ribbon, foil, wire: a strip standing in the vessel, longer with more of it
      const len = Math.min((shape.full - floor) * 0.8, 1.5 + s.g * (s.form === 'wire' ? 4 : 2.5)) * f.ppc
      const w = s.form === 'foil' || s.form === 'sheet' ? size * 2.2 : s.form === 'wire' ? Math.max(1.5, size * 0.35) : size * 0.9
      const lean = rAt(len) * 0.5
      ctx.beginPath()
      ctx.moveTo(f.cx - lean - w / 2, yFloor); ctx.quadraticCurveTo(f.cx - lean * 0.2, yFloor + up * len * 0.5, f.cx + lean - w / 2, yFloor + up * len)
      ctx.lineTo(f.cx + lean + w / 2, yFloor + up * len); ctx.quadraticCurveTo(f.cx - lean * 0.2 + w, yFloor + up * len * 0.5, f.cx - lean + w / 2, yFloor)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      sources.push([f.cx - lean * 0.2, yFloor + up * len * 0.5], [f.cx + lean * 0.5, yFloor + up * len * 0.8])
    }
  }
  ctx.restore()
  return sources
}
