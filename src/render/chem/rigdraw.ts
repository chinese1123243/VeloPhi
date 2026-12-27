/**
 * The fixtures of the bench, drawn (26.65, D297 items 4–5): the iron stand with its clamp and ring, the tripod with its
 * gauze, the test-tube rack, the alcohol lamp with its cap, the blast burner, the hot plate, the baths. Drawn by code
 * in the bench's one stroke weight, side on, at the sizes of rig.ts. A fixture has a back (drawn before the vessels it
 * holds) and a front (after them: the clamp's jaws around a neck, the front board of a rack, the water of a bath in
 * front of the beaker standing in it).
 *
 * Flames burn while a burner is lit (its setting); the vessel above is heated only when the core says so — the flame
 * is the burner's, the heat is the core's.
 */
import type { Fixture } from '../../chem/rig'
import { RIG, clampX, flameOf, ringX } from '../../chem/rig'
import type { ChemPalette } from './palette'
import { STROKE } from './glass'
import { realisticOn, quality as realismQ, glassFill } from './realistic'
import { parseCss, mixRgb, cssRgb } from './fire'
import type { RGB } from './fire'

/** Material shading is on when realistic lighting is on and the canvas can paint gradients. */
const matOn = (ctx: CanvasRenderingContext2D) => realisticOn() && realismQ() >= 1 && typeof ctx.createLinearGradient === 'function'

function rgbOf(c: string | null | undefined, fallback: string): RGB {
  const p = parseCss(c) ?? parseCss(fallback)
  return p ? [p[0], p[1], p[2]] : [150, 155, 165]
}

/** Cylindrical gradient for a rod or tube: dark edges, a bright band toward the key light. */
function rodFill(ctx: CanvasRenderingContext2D, base: RGB, x0: number, y0: number, x1: number, y1: number, acrossX: boolean): string | CanvasGradient {
  if (typeof ctx.createLinearGradient !== 'function') return cssRgb(base)
  const g = acrossX ? ctx.createLinearGradient(x0, 0, x1, 0) : ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, cssRgb(mixRgb(base, [0, 0, 0], 0.44)))
  g.addColorStop(0.24, cssRgb(mixRgb(base, [255, 255, 255], 0.58)))
  g.addColorStop(0.48, cssRgb(base))
  g.addColorStop(0.82, cssRgb(mixRgb(base, [0, 0, 0], 0.3)))
  g.addColorStop(1, cssRgb(mixRgb(base, [0, 0, 0], 0.48)))
  return g
}

/** Soft vertical material gradient: lit top, shaded bottom. */
function plateFill(ctx: CanvasRenderingContext2D, top: RGB, bottom: RGB, y0: number, y1: number): string | CanvasGradient {
  if (typeof ctx.createLinearGradient !== 'function') return cssRgb(top)
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, cssRgb(mixRgb(top, [255, 255, 255], 0.26)))
  g.addColorStop(0.35, cssRgb(top))
  g.addColorStop(1, cssRgb(bottom))
  return g
}

export interface RigView { sx: (x: number) => number; sy: (y: number) => number; ppc: number; line: number }

/** A vessel held by a fixture: where its wall is at the grip, for the jaws of a clamp (bench cm). */
export interface Held { x: number; gripY: number; outerR: number }

const round = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const k = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + k, y); ctx.lineTo(x + w - k, y); ctx.quadraticCurveTo(x + w, y, x + w, y + k); ctx.lineTo(x + w, y + h - k); ctx.quadraticCurveTo(x + w, y + h, x + w - k, y + h)
  ctx.lineTo(x + k, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - k); ctx.lineTo(x, y + k); ctx.quadraticCurveTo(x, y, x + k, y); ctx.closePath()
}

/** The gauze of a tripod or a ring: a wire mesh with its ceramic centre, `half` cm each side of x, its top at y. */
function gauze(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, x: number, y: number, half: number) {
  const x0 = v.sx(x - half), x1 = v.sx(x + half), yt = v.sy(y), th = Math.max(2, 0.22 * v.ppc)
  if (matOn(ctx)) {
    const steel = rgbOf(P.steel, '#5d6672')
    ctx.save()
    // shadow under the mesh
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.fillRect(x0 + 1, yt + th, x1 - x0, Math.max(1.5, th * 0.7))
    // metal frame
    ctx.fillStyle = plateFill(ctx, mixRgb(steel, [255, 255, 255], 0.18), mixRgb(steel, [0, 0, 0], 0.4), yt, yt + th)
    ctx.fillRect(x0, yt, x1 - x0, th)
    ctx.fillStyle = 'rgba(255,255,255,0.42)'
    ctx.fillRect(x0, yt, x1 - x0, Math.max(1, th * 0.28))
    // weave: fine cross hatch inside the frame
    ctx.save()
    ctx.beginPath(); ctx.rect(x0, yt, x1 - x0, th); ctx.clip()
    ctx.strokeStyle = cssRgb(mixRgb(steel, [0, 0, 0], 0.25), 0.55)
    ctx.lineWidth = 0.7
    ctx.beginPath()
    const step = Math.max(2.5, 0.4 * v.ppc)
    for (let px = x0 - th; px < x1 + th; px += step) {
      ctx.moveTo(px, yt + th); ctx.lineTo(px + th, yt)
      ctx.moveTo(px, yt); ctx.lineTo(px + th, yt + th)
    }
    ctx.stroke()
    ctx.restore()
    // ceramic centre: a pale disc with a soft highlight and darker rim
    const c0 = v.sx(x - half * 0.55), c1 = v.sx(x + half * 0.55)
    const cy = yt - th * 0.25, ch = th * 1.5
    if (typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(0, cy, 0, cy + ch)
      g.addColorStop(0, P.dark ? '#e9ecf2' : '#ffffff')
      g.addColorStop(0.55, P.pane)
      g.addColorStop(1, P.dark ? '#9aa2b2' : '#c3cbd8')
      ctx.fillStyle = g
    } else ctx.fillStyle = P.pane
    round(ctx, c0, cy, c1 - c0, ch, ch * 0.45)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.restore()
    return
  }
  ctx.fillStyle = P.tickMinor
  ctx.fillRect(x0, yt, x1 - x0, th)
  // the mesh: short hatch
  ctx.strokeStyle = P.ink3
  ctx.lineWidth = 0.75
  ctx.beginPath()
  const step = Math.max(3, 0.45 * v.ppc)
  for (let px = x0 + step / 2; px < x1; px += step) { ctx.moveTo(px, yt); ctx.lineTo(px + step * 0.5, yt + th) }
  ctx.stroke()
  // the ceramic centre: a slightly thicker pale disc seen edge on
  const c0 = v.sx(x - half * 0.55), c1 = v.sx(x + half * 0.55)
  ctx.fillStyle = P.pane
  round(ctx, c0, yt - th * 0.25, c1 - c0, th * 1.5, th * 0.6)
  ctx.fill()
  ctx.strokeStyle = P.ink3
  ctx.stroke()
  ctx.strokeStyle = P.steel
  ctx.lineWidth = STROKE * v.line * 0.8
  ctx.strokeRect(x0, yt, x1 - x0, th)
}

function tripod(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const T = RIG.tripod
  const top = f.y + T.h - 0.3
  ctx.save()
  ctx.lineCap = 'round'
  if (matOn(ctx)) {
    const steel = rgbOf(P.steel, '#5d6672')
    const lw0 = Math.max(2, 0.3 * v.ppc)
    // soft shadow on the bench under the tripod
    ctx.fillStyle = 'rgba(0,0,0,0.24)'
    ctx.beginPath(); ctx.ellipse(v.sx(f.x), v.sy(f.y) + 1, T.half * v.ppc * 0.95, Math.max(2, 0.2 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    // back leg: thinner, cooler and fainter
    ctx.strokeStyle = rodFill(ctx, mixRgb(steel, [40, 46, 56], 0.35), v.sx(f.x + 0.4), 0, v.sx(f.x + 1.8), 0, true)
    ctx.globalAlpha = 0.55
    ctx.lineWidth = lw0 * 0.72
    ctx.beginPath(); ctx.moveTo(v.sx(f.x + 0.8), v.sy(top)); ctx.lineTo(v.sx(f.x + 1.4), v.sy(f.y)); ctx.stroke()
    ctx.globalAlpha = 1
    // front legs: chrome tubes with cylindrical highlights
    for (const side of [-1, 1]) {
      const bx = v.sx(f.x + side * (T.half - 1.0)), tx = v.sx(f.x + side * T.half)
      const g = typeof ctx.createLinearGradient === 'function' ? ctx.createLinearGradient(Math.min(bx, tx) - 3, 0, Math.max(bx, tx) + 3, 0) : cssRgb(steel)
      if (typeof g !== 'string') {
        g.addColorStop(0, cssRgb(mixRgb(steel, [0, 0, 0], 0.46)))
        g.addColorStop(0.32, cssRgb(mixRgb(steel, [255, 255, 255], 0.6)))
        g.addColorStop(0.62, cssRgb(steel))
        g.addColorStop(1, cssRgb(mixRgb(steel, [0, 0, 0], 0.46)))
      }
      ctx.strokeStyle = sel ? P.accent : g
      ctx.lineWidth = lw0
      ctx.beginPath(); ctx.moveTo(tx, v.sy(top)); ctx.lineTo(bx, v.sy(f.y)); ctx.stroke()
    }
    // ring under the gauze
    ctx.strokeStyle = sel ? P.accent : rodFill(ctx, steel, v.sx(f.x - T.half), 0, v.sx(f.x + T.half), 0, true)
    ctx.lineWidth = Math.max(2, 0.3 * v.ppc)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - T.half + 0.8), v.sy(top)); ctx.lineTo(v.sx(f.x + T.half - 0.8), v.sy(top)); ctx.stroke()
    gauze(ctx, P, v, f.x, f.y + T.h, T.gauze)
    // rubber feet
    ctx.fillStyle = P.rubber
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(v.sx(f.x + side * (T.half - 1.1)), v.sy(f.y) - 1, Math.max(2, 0.22 * v.ppc), Math.max(1.4, 0.12 * v.ppc), 0, 0, Math.PI * 2); ctx.fill() }
    ctx.restore()
    return
  }
  // the back leg, thinner and fainter
  ctx.strokeStyle = P.steel
  ctx.globalAlpha = 0.45
  ctx.lineWidth = Math.max(1.5, 0.22 * v.ppc)
  ctx.beginPath(); ctx.moveTo(v.sx(f.x + 0.8), v.sy(top)); ctx.lineTo(v.sx(f.x + 1.4), v.sy(f.y)); ctx.stroke()
  ctx.globalAlpha = 1
  ctx.strokeStyle = sel ? P.accent : P.steel
  ctx.lineWidth = Math.max(2, 0.3 * v.ppc)
  ctx.beginPath()
  ctx.moveTo(v.sx(f.x - T.half + 1.0), v.sy(top)); ctx.lineTo(v.sx(f.x - T.half), v.sy(f.y))
  ctx.moveTo(v.sx(f.x + T.half - 1.0), v.sy(top)); ctx.lineTo(v.sx(f.x + T.half), v.sy(f.y))
  ctx.stroke()
  // the ring under the gauze
  ctx.lineWidth = Math.max(2, 0.32 * v.ppc)
  ctx.beginPath(); ctx.moveTo(v.sx(f.x - T.half + 0.8), v.sy(top)); ctx.lineTo(v.sx(f.x + T.half - 0.8), v.sy(top)); ctx.stroke()
  gauze(ctx, P, v, f.x, f.y + T.h, T.gauze)
  ctx.restore()
}

/** The iron stand: its base and rod (back); the boss heads and arms of the clamp and ring. */
function standBack(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean, held: Held | null) {
  const S = RIG.stand
  const side = f.side ?? 1
  ctx.save()
  const bx0 = Math.min(f.x - S.baseL * side, f.x + S.baseR * side), bx1 = Math.max(f.x - S.baseL * side, f.x + S.baseR * side)
  const steel = rgbOf(P.steel, '#5d6672')
  // base plate
  if (matOn(ctx)) {
    const yTop = v.sy(f.y + 1.2), hh = 1.2 * v.ppc
    // contact shadow and rubber feet
    ctx.fillStyle = 'rgba(0,0,0,0.34)'
    ctx.beginPath(); ctx.ellipse((v.sx(bx0) + v.sx(bx1)) / 2, v.sy(f.y) + 2, (v.sx(bx1) - v.sx(bx0)) * 0.52, Math.max(2, 0.16 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    const iron = rgbOf(P.ink2, '#465061')
    round(ctx, v.sx(bx0), yTop, v.sx(bx1) - v.sx(bx0), hh, 0.35 * v.ppc)
    ctx.fillStyle = plateFill(ctx, mixRgb(iron, [255, 255, 255], 0.22), mixRgb(iron, [0, 0, 0], 0.42), yTop, yTop + hh)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1; ctx.stroke()
    // lit top edge
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = Math.max(1, hh * 0.12)
    ctx.beginPath(); ctx.moveTo(v.sx(bx0) + 4, yTop + 1.2); ctx.lineTo(v.sx(bx1) - 4, yTop + 1.2); ctx.stroke()
    // rubber feet
    ctx.fillStyle = cssRgb(mixRgb(parseCss(P.rubber) ? [parseCss(P.rubber)![0], parseCss(P.rubber)![1], parseCss(P.rubber)![2]] : [130, 90, 70], [0, 0, 0], 0.35))
    for (const fxq of [bx0 + 0.9, bx1 - 0.9]) { ctx.beginPath(); ctx.ellipse(v.sx(fxq), v.sy(f.y) - 1, Math.max(2.5, 0.32 * v.ppc), Math.max(1.5, 0.14 * v.ppc), 0, 0, Math.PI * 2); ctx.fill() }
  } else {
    ctx.fillStyle = P.ink2
    round(ctx, v.sx(bx0), v.sy(f.y + 1.2), v.sx(bx1) - v.sx(bx0), 1.2 * v.ppc, 0.35 * v.ppc)
    ctx.fill()
  }
  // rod with its cylindrical highlight
  const rw = Math.max(3, 0.75 * v.ppc), xr = v.sx(f.x)
  ctx.fillStyle = matOn(ctx) ? (sel ? P.accent : rodFill(ctx, steel, xr - rw / 2, 0, xr + rw / 2, 0, true)) : (sel ? P.accent : P.steel)
  ctx.fillRect(xr - rw / 2, v.sy(f.y + S.rod), rw, (S.rod - 1.2) * v.ppc)
  if (matOn(ctx)) {
    // specular streak on the chrome rod
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.fillRect(xr - rw * 0.2, v.sy(f.y + S.rod) + 3, Math.max(0.9, rw * 0.14), Math.max(0, (S.rod - 1.6) * v.ppc - 6))
  } else {
    ctx.fillStyle = P.glassLight
    ctx.fillRect(xr - rw / 2 + rw * 0.18, v.sy(f.y + S.rod) + 2, Math.max(1, rw * 0.18), (S.rod - 1.6) * v.ppc)
  }
  ctx.fillStyle = P.ink2
  round(ctx, xr - rw * 0.75, v.sy(f.y + S.rod) - rw * 0.4, rw * 1.5, rw * 0.6, rw * 0.3)
  ctx.fill()
  // ring: boss, arm, the ring seen edge on with its gauze
  if (typeof f.ring === 'number') {
    const y = f.y + f.ring, rx = ringX(f)
    boss(ctx, P, v, f.x, y)
    ctx.strokeStyle = matOn(ctx) ? rodFill(ctx, steel, 0, v.sy(y) - Math.max(2, 0.3 * v.ppc) / 2, 0, v.sy(y) + Math.max(2, 0.3 * v.ppc) / 2, false) : P.steel
    ctx.lineWidth = Math.max(2, 0.3 * v.ppc)
    ctx.beginPath(); ctx.moveTo(xr, v.sy(y)); ctx.lineTo(v.sx(rx - side * S.ringR), v.sy(y)); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(v.sx(rx - S.ringR), v.sy(y)); ctx.lineTo(v.sx(rx + S.ringR), v.sy(y)); ctx.stroke()
    gauze(ctx, P, v, rx, y + 0.15, S.ringR + 0.6)
  }
  // clamp: boss and arm (the jaws are drawn in front of what they hold)
  if (typeof f.clamp === 'number') {
    const y = f.y + f.clamp
    boss(ctx, P, v, f.x, y)
    ctx.strokeStyle = matOn(ctx) ? rodFill(ctx, steel, 0, v.sy(y) - Math.max(2, 0.3 * v.ppc) / 2, 0, v.sy(y) + Math.max(2, 0.3 * v.ppc) / 2, false) : P.steel
    ctx.lineWidth = Math.max(2, 0.3 * v.ppc)
    const reachTo = held ? held.x - side * (held.outerR + 0.25) : clampX(f) - side * 0.9
    ctx.beginPath(); ctx.moveTo(xr, v.sy(y)); ctx.lineTo(v.sx(reachTo), v.sy(y)); ctx.stroke()
  }
  ctx.restore()
}

/** The boss head that fixes an arm to the rod: a small block with its screw (the handle to move it up and down). */
function boss(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, x: number, y: number) {
  const k = Math.max(5, 0.8 * v.ppc)
  ctx.save()
  if (matOn(ctx)) {
    const iron = rgbOf(P.ink2, '#465061')
    round(ctx, v.sx(x) - k * 0.75, v.sy(y) - k * 0.6, k * 1.5, k * 1.2, k * 0.2)
    ctx.fillStyle = plateFill(ctx, mixRgb(iron, [255, 255, 255], 0.3), mixRgb(iron, [0, 0, 0], 0.4), v.sy(y) - k * 0.6, v.sy(y) + k * 0.6)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1; ctx.stroke()
    // knurled screw: a short cylinder with a bright cap
    ctx.strokeStyle = rodFill(ctx, rgbOf(P.steel, '#5d6672'), 0, v.sy(y) - k * 0.16, 0, v.sy(y) + k * 0.16, false)
    ctx.lineWidth = Math.max(2, k * 0.3)
    ctx.beginPath(); ctx.moveTo(v.sx(x) - k * 1.3, v.sy(y)); ctx.lineTo(v.sx(x) - k * 0.72, v.sy(y)); ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.beginPath(); ctx.arc(v.sx(x) - k * 1.32, v.sy(y) - k * 0.06, Math.max(1, k * 0.16), 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    return
  }
  ctx.fillStyle = P.ink2
  round(ctx, v.sx(x) - k * 0.75, v.sy(y) - k * 0.6, k * 1.5, k * 1.2, k * 0.2)
  ctx.fill()
  ctx.strokeStyle = P.steel
  ctx.lineWidth = Math.max(1.5, 0.18 * v.ppc)
  ctx.beginPath(); ctx.moveTo(v.sx(x) - k * 1.25, v.sy(y)); ctx.lineTo(v.sx(x) - k * 0.75, v.sy(y)); ctx.stroke()
  ctx.restore()
}

function standFront(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, held: Held | null) {
  if (typeof f.clamp !== 'number') return
  const side = f.side ?? 1
  const y = f.y + f.clamp
  const cx = held ? held.x : clampX(f), r = held ? held.outerR + 0.25 : 0.9
  ctx.save()
  const rubber = rgbOf(P.rubber, '#8a5a44')
  const steel = rgbOf(P.steel, '#5d6672')
  // two jaws round the neck, lined with cork
  ctx.strokeStyle = matOn(ctx) ? rodFill(ctx, rubber, v.sx(cx - r), 0, v.sx(cx + r), 0, true) : P.rubber
  ctx.lineWidth = Math.max(2.5, 0.32 * v.ppc)
  ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(v.sx(cx - r), v.sy(y + 0.55)); ctx.lineTo(v.sx(cx - r), v.sy(y - 0.55)); ctx.moveTo(v.sx(cx + r), v.sy(y + 0.55)); ctx.lineTo(v.sx(cx + r), v.sy(y - 0.55)); ctx.stroke()
  // cork texture: a few lighter ticks on the pads
  if (matOn(ctx)) {
    ctx.strokeStyle = cssRgb(mixRgb(rubber, [255, 255, 255], 0.4), 0.5)
    ctx.lineWidth = Math.max(0.8, 0.05 * v.ppc)
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(v.sx(cx - r) - 1, v.sy(y + i * 0.28)); ctx.lineTo(v.sx(cx - r) + 2, v.sy(y + i * 0.28)); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(v.sx(cx + r) - 2, v.sy(y + i * 0.28)); ctx.lineTo(v.sx(cx + r) + 1, v.sy(y + i * 0.28)); ctx.stroke()
    }
  }
  ctx.strokeStyle = matOn(ctx) ? rodFill(ctx, steel, 0, v.sy(y) - Math.max(2, 0.2 * v.ppc), 0, v.sy(y) + Math.max(2, 0.2 * v.ppc), false) : P.steel
  ctx.lineWidth = matOn(ctx) ? Math.max(2, 0.26 * v.ppc) : Math.max(1.5, 0.2 * v.ppc)
  ctx.beginPath()
  ctx.moveTo(v.sx(cx - side * (r + 0.2)), v.sy(y + 0.8)); ctx.quadraticCurveTo(v.sx(cx), v.sy(y + 1.25), v.sx(cx + side * (r + 0.25)), v.sy(y + 0.65))
  ctx.moveTo(v.sx(cx - side * (r + 0.2)), v.sy(y - 0.8)); ctx.quadraticCurveTo(v.sx(cx), v.sy(y - 1.25), v.sx(cx + side * (r + 0.25)), v.sy(y - 0.65))
  ctx.stroke()
  // the screw that closes the clamp
  ctx.beginPath(); ctx.moveTo(v.sx(cx + side * (r + 0.25)), v.sy(y)); ctx.lineTo(v.sx(cx + side * (r + 1.0)), v.sy(y)); ctx.stroke()
  if (matOn(ctx)) {
    ctx.fillStyle = cssRgb(mixRgb(steel, [255, 255, 255], 0.45))
    ctx.beginPath(); ctx.arc(v.sx(cx + side * (r + 1.0)), v.sy(y), Math.max(1.2, 0.12 * v.ppc), 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
}

function rackBack(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const R = RIG.rack
  const x0 = v.sx(f.x - R.w / 2), x1 = v.sx(f.x + R.w / 2)
  ctx.save()
  const wood = rgbOf(P.rack, '#d9c7a8')
  const mat = matOn(ctx)
  // side posts and the bottom board
  for (const x of [f.x - R.w / 2, f.x + R.w / 2 - 0.7]) {
    const px = v.sx(x), py = v.sy(f.y + R.h), pw = 0.7 * v.ppc, ph = R.h * v.ppc
    if (mat) {
      ctx.fillStyle = plateFill(ctx, mixRgb(wood, [255, 255, 255], 0.16), mixRgb(wood, [0, 0, 0], 0.34), py, py + ph)
      ctx.fillRect(px, py, pw, ph)
      // wood grain
      ctx.strokeStyle = cssRgb(mixRgb(wood, [0, 0, 0], 0.28), 0.28)
      ctx.lineWidth = 0.8
      for (let gy = py + 4; gy < py + ph; gy += 6) { ctx.beginPath(); ctx.moveTo(px + 1, gy); ctx.lineTo(px + pw - 1, gy); ctx.stroke() }
      ctx.strokeStyle = sel ? P.accent : cssRgb(mixRgb(wood, [0, 0, 0], 0.5), 0.75)
      ctx.lineWidth = STROKE * v.line * 0.75
      ctx.strokeRect(px, py, pw, ph)
    } else {
      ctx.fillStyle = P.rack
      ctx.strokeStyle = sel ? P.accent : P.ink3
      ctx.lineWidth = STROKE * v.line * 0.8
      ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.fill(); ctx.stroke()
    }
  }
  const by = v.sy(f.y + R.floor), bh = R.floor * v.ppc
  if (mat) {
    // soft shadow under the rack
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    ctx.beginPath(); ctx.ellipse((x0 + x1) / 2, v.sy(f.y) + 2, (x1 - x0) * 0.52, Math.max(2, 0.18 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = plateFill(ctx, mixRgb(wood, [255, 255, 255], 0.2), mixRgb(wood, [0, 0, 0], 0.36), by, by + bh)
    round(ctx, x0, by, x1 - x0, bh, Math.min(3, bh * 0.25))
    ctx.fill()
    ctx.strokeStyle = sel ? P.accent : cssRgb(mixRgb(wood, [0, 0, 0], 0.5), 0.7)
    ctx.lineWidth = STROKE * v.line * 0.75
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(x0 + 3, by + 1.2); ctx.lineTo(x1 - 3, by + 1.2); ctx.stroke()
  } else {
    ctx.fillStyle = P.rack
    ctx.strokeStyle = sel ? P.accent : P.ink3
    ctx.lineWidth = STROKE * v.line * 0.8
    ctx.beginPath(); ctx.rect(x0, by, x1 - x0, bh); ctx.fill(); ctx.stroke()
  }
  ctx.restore()
}

function rackFront(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const R = RIG.rack
  const x0 = v.sx(f.x - R.w / 2), x1 = v.sx(f.x + R.w / 2), y0 = v.sy(f.y + R.hold + 0.6), hh = 0.6 * v.ppc
  ctx.save()
  const wood = rgbOf(P.rack, '#d9c7a8')
  if (matOn(ctx)) {
    ctx.fillStyle = plateFill(ctx, mixRgb(wood, [255, 255, 255], 0.26), mixRgb(wood, [0, 0, 0], 0.3), y0, y0 + hh)
    round(ctx, x0, y0, x1 - x0, hh, Math.min(2.5, hh * 0.28))
    ctx.fill()
    ctx.strokeStyle = sel ? P.accent : cssRgb(mixRgb(wood, [0, 0, 0], 0.5), 0.7)
    ctx.lineWidth = STROKE * v.line * 0.75
    ctx.stroke()
    // holes: dark recesses with a lit lower lip (seen slightly from above)
    for (let i = 0; i < R.slots; i++) {
      const x = v.sx(f.x + (i - (R.slots - 1) / 2) * R.pitch)
      const rw = 1.15 * v.ppc, ry = Math.max(1.4, hh * 0.26)
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.beginPath(); ctx.ellipse(x, y0 + hh * 0.5, rw, ry, 0, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.9
      ctx.beginPath(); ctx.ellipse(x, y0 + hh * 0.52, rw, ry, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke()
    }
    ctx.restore()
    return
  }
  ctx.fillStyle = P.rack
  ctx.strokeStyle = sel ? P.accent : P.ink3
  ctx.lineWidth = STROKE * v.line * 0.8
  ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, hh); ctx.fill(); ctx.stroke()
  // the holes, seen as small dark slots on the board's edge
  ctx.fillStyle = P.ink3
  for (let i = 0; i < R.slots; i++) { const x = f.x + (i - (R.slots - 1) / 2) * R.pitch; ctx.globalAlpha = 0.35; ctx.fillRect(v.sx(x - 0.95), y0 + 1, 1.9 * v.ppc, Math.max(1, hh * 0.25)) }
  ctx.restore()
}

/** An alcohol lamp: a squat glass bottle half full of spirit, a porcelain wick holder, the wick, the glass cap. */
function alcoholLamp(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const x = f.x, y = f.y
  const pt = (dx: number, h: number): [number, number] => [v.sx(x + dx), v.sy(y + h)]
  const outline = () => {
    ctx.beginPath()
    const p = [pt(-2.9, 0), pt(-3.1, 0.5), pt(-3.1, 3.4)]
    ctx.moveTo(...p[0]); ctx.lineTo(...p[1]); ctx.lineTo(...p[2])
    ctx.bezierCurveTo(...pt(-3.1, 5.4), ...pt(-1.2, 5.6), ...pt(-1.05, 6.6))
    ctx.lineTo(...pt(-1.05, 7.2)); ctx.lineTo(...pt(1.05, 7.2)); ctx.lineTo(...pt(1.05, 6.6))
    ctx.bezierCurveTo(...pt(1.2, 5.6), ...pt(3.1, 5.4), ...pt(3.1, 3.4))
    ctx.lineTo(...pt(3.1, 0.5)); ctx.lineTo(...pt(2.9, 0)); ctx.closePath()
  }
  ctx.save()
  ctx.lineJoin = 'round'
  const mat = matOn(ctx)
  // contact shadow under the lamp on the bench
  if (mat) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)'
    ctx.beginPath(); ctx.ellipse(v.sx(x), v.sy(y) + 1, 3.4 * v.ppc, Math.max(2, 0.3 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
  }
  outline()
  if (mat) {
    ctx.fillStyle = glassFill(ctx, P, v.sx(x - 3.1), v.sx(x + 3.1)) ?? P.glassBody
    ctx.fill()
  } else { ctx.fillStyle = P.glassBody; ctx.fill() }
  // the spirit, about half full: shaded liquid body with an elliptical surface catching the light
  ctx.save(); outline(); ctx.clip()
  {
    const topY = v.sy(y + 3.0), botY = v.sy(y + 0.1)
    if (mat && typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(0, topY, 0, botY)
      g.addColorStop(0, P.dark ? 'rgba(150,196,242,0.38)' : 'rgba(160,200,238,0.42)')
      g.addColorStop(0.35, P.spirit)
      g.addColorStop(1, P.dark ? 'rgba(90,130,180,0.3)' : 'rgba(110,155,205,0.34)')
      ctx.fillStyle = g
    } else ctx.fillStyle = P.spirit
    ctx.fillRect(v.sx(x - 3.2), topY, 6.4 * v.ppc, 3.0 * v.ppc)
    if (mat) {
      // surface ellipse and a glint on it
      ctx.fillStyle = P.dark ? 'rgba(170,210,250,0.28)' : 'rgba(190,220,248,0.42)'
      ctx.beginPath(); ctx.ellipse(v.sx(x), topY, 3.0 * v.ppc, Math.max(1.4, 0.32 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = P.waterLine; ctx.lineWidth = 1
      ctx.beginPath(); ctx.ellipse(v.sx(x), topY, 3.0 * v.ppc, Math.max(1.4, 0.32 * v.ppc), 0, Math.PI, Math.PI * 2); ctx.stroke()
      // refraction band on the left wall
      const xg = ctx.createLinearGradient(v.sx(x - 3.1), 0, v.sx(x + 3.1), 0)
      xg.addColorStop(0, 'rgba(0,0,0,0.22)')
      xg.addColorStop(0.14, 'rgba(255,255,255,0.34)')
      xg.addColorStop(0.4, 'rgba(255,255,255,0)')
      xg.addColorStop(0.86, 'rgba(0,0,0,0.14)')
      xg.addColorStop(1, 'rgba(0,0,0,0.3)')
      ctx.fillStyle = xg
      ctx.fillRect(v.sx(x - 3.2), topY, 6.4 * v.ppc, 3.0 * v.ppc)
    }
  }
  ctx.restore()
  outline(); ctx.strokeStyle = sel ? P.accent : P.ink2; ctx.lineWidth = STROKE * v.line; ctx.stroke()
  // highlight along the left shoulder
  ctx.strokeStyle = P.glassLight; ctx.lineWidth = Math.max(1.5, 0.16 * v.ppc)
  ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(...pt(-2.5, 1.0)); ctx.lineTo(...pt(-2.5, 3.6)); ctx.stroke()
  if (mat) {
    ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = Math.max(1, 0.07 * v.ppc)
    ctx.beginPath(); ctx.moveTo(...pt(-2.86, 0.9)); ctx.lineTo(...pt(-2.86, 3.2)); ctx.stroke()
  }
  // porcelain wick holder and the wick
  ctx.fillStyle = mat ? plateFill(ctx, [246, 244, 238], [176, 174, 168], v.sy(y + 8.2), v.sy(y + 7.2)) : P.pane
  ctx.strokeStyle = P.ink2; ctx.lineWidth = STROKE * v.line * 0.8
  ctx.beginPath(); ctx.moveTo(...pt(-1.0, 7.2)); ctx.lineTo(...pt(-0.6, 8.2)); ctx.lineTo(...pt(0.6, 8.2)); ctx.lineTo(...pt(1.0, 7.2)); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.fillStyle = P.wick
  ctx.beginPath(); ctx.rect(...pt(-0.28, RIG.alcoholBurner.h), 0.56 * v.ppc, 0.4 * v.ppc); ctx.fill()
  if (!f.lit) {
    // charred wick tip when it is out
    ctx.fillStyle = 'rgba(40,34,30,0.55)'
    ctx.beginPath(); ctx.rect(...pt(-0.28, RIG.alcoholBurner.h + 0.36), 0.56 * v.ppc, 0.12 * v.ppc); ctx.fill()
  }
  // the cap: on the wick, or standing beside the lamp
  const cap = (cx: number, base: number) => {
    ctx.beginPath(); ctx.moveTo(...pt(cx - 1.45, base)); ctx.lineTo(...pt(cx - 0.95, base + 2.9)); ctx.quadraticCurveTo(...pt(cx, base + 3.3), ...pt(cx + 0.95, base + 2.9)); ctx.lineTo(...pt(cx + 1.45, base)); ctx.closePath()
    ctx.fillStyle = mat ? (glassFill(ctx, P, v.sx(x + cx - 1.45), v.sx(x + cx + 1.45)) ?? P.glassBody) : P.glassBody
    ctx.fill(); ctx.strokeStyle = P.ink2; ctx.lineWidth = STROKE * v.line * 0.9; ctx.stroke()
    if (mat) {
      ctx.strokeStyle = P.glassLight; ctx.lineWidth = Math.max(1, 0.09 * v.ppc)
      ctx.beginPath(); ctx.moveTo(...pt(cx - 0.9, base + 0.5)); ctx.lineTo(...pt(cx - 0.62, base + 2.5)); ctx.stroke()
    }
  }
  if (f.cap !== false) cap(0, 6.9)
  else cap(4.6, 0)
  ctx.restore()
}

function blastBurner(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const B = RIG.blastBurner
  ctx.save()
  const mat = matOn(ctx)
  const steel = rgbOf(P.steel, '#5d6672'), metal = rgbOf(P.metal, '#8d949e')
  if (mat) {
    const cx = v.sx(f.x)
    const rx = B.half * v.ppc
    // weighted base
    ctx.fillStyle = 'rgba(0,0,0,0.34)'
    ctx.beginPath(); ctx.ellipse(cx, v.sy(f.y) + 1, rx * 1.02, Math.max(2, 0.2 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    round(ctx, v.sx(f.x - B.half), v.sy(f.y + 0.8), B.half * 2 * v.ppc, 0.8 * v.ppc, 0.3 * v.ppc)
    ctx.fillStyle = plateFill(ctx, mixRgb(steel, [255, 255, 255], 0.25), mixRgb(steel, [0, 0, 0], 0.4), v.sy(f.y + 0.8), v.sy(f.y))
    ctx.fill()
    ctx.strokeStyle = sel ? P.accent : 'rgba(0,0,0,0.45)'; ctx.lineWidth = STROKE * v.line * 0.8; ctx.stroke()
    // spirit cup: a brushed cylinder with a bright left band and a dark right side
    round(ctx, v.sx(f.x - 2.2), v.sy(f.y + 4.2), 4.4 * v.ppc, 3.4 * v.ppc, 0.55 * v.ppc)
    const cg = ctx.createLinearGradient(v.sx(f.x - 2.2), 0, v.sx(f.x + 2.2), 0)
    cg.addColorStop(0, cssRgb(mixRgb(steel, [0, 0, 0], 0.4)))
    cg.addColorStop(0.2, cssRgb(mixRgb(metal, [255, 255, 255], 0.55)))
    cg.addColorStop(0.46, cssRgb(metal))
    cg.addColorStop(0.82, cssRgb(mixRgb(metal, [0, 0, 0], 0.34)))
    cg.addColorStop(1, cssRgb(mixRgb(metal, [0, 0, 0], 0.5)))
    ctx.fillStyle = cg
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke()
    // lit top rim of the cup
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - 1.9), v.sy(f.y + 4.1)); ctx.lineTo(v.sx(f.x + 1.9), v.sy(f.y + 4.1)); ctx.stroke()
    // tube: chrome chimney with gradient and two air holes
    const tw = 0.9 * v.ppc
    const tg = ctx.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0)
    tg.addColorStop(0, cssRgb(mixRgb(steel, [0, 0, 0], 0.42)))
    tg.addColorStop(0.3, cssRgb(mixRgb(metal, [255, 255, 255], 0.65)))
    tg.addColorStop(0.55, cssRgb(metal))
    tg.addColorStop(1, cssRgb(mixRgb(steel, [0, 0, 0], 0.42)))
    ctx.fillStyle = tg
    ctx.fillRect(cx - tw / 2, v.sy(f.y + B.h), tw, (B.h - 4.2) * v.ppc)
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = STROKE * v.line * 0.75
    ctx.strokeRect(cx - tw / 2, v.sy(f.y + B.h), tw, (B.h - 4.2) * v.ppc)
    // air holes near the base of the tube
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    for (const k of [-0.2, 0.2]) { ctx.beginPath(); ctx.ellipse(cx + k * tw, v.sy(f.y + 5.6), Math.max(1, tw * 0.1), Math.max(1.6, tw * 0.16), 0, 0, Math.PI * 2); ctx.fill() }
    // nozzle collar
    const ng = ctx.createLinearGradient(v.sx(f.x - 0.8), 0, v.sx(f.x + 0.8), 0)
    ng.addColorStop(0, cssRgb(mixRgb(steel, [0, 0, 0], 0.4)))
    ng.addColorStop(0.3, cssRgb(mixRgb(metal, [255, 255, 255], 0.6)))
    ng.addColorStop(0.55, cssRgb(metal))
    ng.addColorStop(1, cssRgb(mixRgb(steel, [0, 0, 0], 0.42)))
    ctx.fillStyle = ng
    ctx.fillRect(v.sx(f.x - 0.8), v.sy(f.y + 9.5 + 1.2), 1.6 * v.ppc, 1.2 * v.ppc)
    ctx.strokeRect(v.sx(f.x - 0.8), v.sy(f.y + 9.5 + 1.2), 1.6 * v.ppc, 1.2 * v.ppc)
    ctx.restore()
    return
  }
  ctx.strokeStyle = sel ? P.accent : P.ink2
  ctx.lineWidth = STROKE * v.line
  // base, the spirit cup with its feed, the tube
  ctx.fillStyle = P.steel
  round(ctx, v.sx(f.x - B.half), v.sy(f.y + 0.8), B.half * 2 * v.ppc, 0.8 * v.ppc, 0.3 * v.ppc); ctx.fill(); ctx.stroke()
  ctx.fillStyle = P.metal
  round(ctx, v.sx(f.x - 2.2), v.sy(f.y + 4.2), 4.4 * v.ppc, 3.4 * v.ppc, 0.6 * v.ppc); ctx.fill(); ctx.stroke()
  ctx.beginPath(); ctx.rect(v.sx(f.x - 0.45), v.sy(f.y + B.h), 0.9 * v.ppc, (B.h - 4.2) * v.ppc); ctx.fill(); ctx.stroke()
  ctx.beginPath(); ctx.rect(v.sx(f.x - 0.8), v.sy(f.y + 9.5), 1.6 * v.ppc, 1.2 * v.ppc); ctx.fill(); ctx.stroke()
  ctx.restore()
}

function hotPlate(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean, hot: boolean) {
  const H = RIG.hotPlate
  ctx.save()
  const mat = matOn(ctx)
  const x0 = v.sx(f.x - H.half), x1 = v.sx(f.x + H.half), yTop = v.sy(f.y + H.h - 0.4), hh = (H.h - 0.4) * v.ppc
  if (mat) {
    const steel = rgbOf(P.steel, '#5d6672')
    // shadow and feet
    ctx.fillStyle = 'rgba(0,0,0,0.32)'
    ctx.beginPath(); ctx.ellipse((x0 + x1) / 2, v.sy(f.y) + 2, (x1 - x0) * 0.5, Math.max(2, 0.2 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    // body: dark enamel with a soft top highlight
    round(ctx, x0, yTop, x1 - x0, hh, 0.42 * v.ppc)
    const bg = ctx.createLinearGradient(0, yTop, 0, yTop + hh)
    bg.addColorStop(0, cssRgb(mixRgb(steel, [255, 255, 255], 0.3)))
    bg.addColorStop(0.18, cssRgb(mixRgb(steel, [0, 0, 0], 0.12)))
    bg.addColorStop(0.72, cssRgb(mixRgb(steel, [0, 0, 0], 0.42)))
    bg.addColorStop(1, cssRgb(mixRgb(steel, [0, 0, 0], 0.58)))
    ctx.fillStyle = bg
    ctx.fill()
    ctx.strokeStyle = sel ? P.accent : 'rgba(0,0,0,0.5)'
    ctx.lineWidth = STROKE * v.line * 0.8
    ctx.stroke()
  } else {
    ctx.strokeStyle = sel ? P.accent : P.ink2
    ctx.lineWidth = STROKE * v.line
    ctx.fillStyle = P.tickMinor
    round(ctx, x0, yTop, x1 - x0, hh, 0.4 * v.ppc); ctx.fill(); ctx.stroke()
  }
  // the heating plate on top: dark ceramic, glowing red while it is on
  const px0 = v.sx(f.x - H.top), px1 = v.sx(f.x + H.top), py = v.sy(f.y + H.h), ph = Math.max(2, 0.4 * v.ppc)
  if (mat) {
    ctx.fillStyle = P.dark ? '#15191f' : '#d9dde3'
    ctx.beginPath(); ctx.ellipse((px0 + px1) / 2, py, (px1 - px0) / 2, Math.max(1.4, 0.16 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.beginPath(); ctx.ellipse((px0 + px1) / 2, py - 0.6, (px1 - px0) * 0.42, Math.max(1, 0.05 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    if (f.on && hot && typeof ctx.createRadialGradient === 'function') {
      const cx = (px0 + px1) / 2
      const g = ctx.createRadialGradient(cx, py, 1, cx, py, (px1 - px0) * 0.55)
      g.addColorStop(0, 'rgba(255,170,70,0.95)')
      g.addColorStop(0.45, 'rgba(232,74,32,0.8)')
      g.addColorStop(1, 'rgba(180,30,10,0)')
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g
      ctx.beginPath(); ctx.ellipse(cx, py, (px1 - px0) * 0.6, Math.max(2, 0.42 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
      // coil rings
      ctx.strokeStyle = 'rgba(255,214,150,0.75)'; ctx.lineWidth = Math.max(1, 0.07 * v.ppc)
      for (const k of [0.55, 0.34]) { ctx.beginPath(); ctx.ellipse(cx, py, (px1 - px0) * 0.5 * k, Math.max(0.8, 0.12 * v.ppc) * k, 0, 0, Math.PI * 2); ctx.stroke() }
    }
  } else {
    ctx.fillStyle = f.on && hot ? P.plateHot : P.ink2
    ctx.fillRect(px0, py, px1 - px0, ph)
  }
  // knob and pilot lamp on the front
  const ky = v.sy(f.y + 1.8), kr = Math.max(3, 0.55 * v.ppc)
  ctx.beginPath(); ctx.arc(v.sx(f.x - H.half + 2), ky, kr, 0, Math.PI * 2)
  if (mat) {
    const kg = typeof ctx.createRadialGradient === 'function' ? ctx.createRadialGradient(v.sx(f.x - H.half + 2) - kr * 0.3, ky - kr * 0.3, kr * 0.1, v.sx(f.x - H.half + 2), ky, kr) : null
    if (kg) { kg.addColorStop(0, P.dark ? '#8f98a6' : '#ffffff'); kg.addColorStop(0.6, P.pane); kg.addColorStop(1, P.dark ? '#3a4250' : '#aeb6c4'); ctx.fillStyle = kg } else ctx.fillStyle = P.pane
    ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1; ctx.stroke()
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(1, 0.07 * v.ppc)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - H.half + 2), ky); ctx.lineTo(v.sx(f.x - H.half + 2) + Math.cos(f.on ? -0.8 : 2.4) * kr * 0.72, ky + Math.sin(f.on ? -0.8 : 2.4) * kr * 0.72); ctx.stroke()
  } else {
    ctx.fillStyle = P.pane; ctx.fill(); ctx.strokeStyle = sel ? P.accent : P.ink2; ctx.lineWidth = STROKE * v.line; ctx.stroke()
  }
  // pilot lamp: glows while the plate is on
  const lx = v.sx(f.x + H.half - 1.4)
  if (f.on && mat && typeof ctx.createRadialGradient === 'function') {
    const lg = ctx.createRadialGradient(lx, ky, 0, lx, ky, Math.max(6, 0.7 * v.ppc))
    lg.addColorStop(0, 'rgba(255,110,70,0.9)')
    lg.addColorStop(1, 'rgba(255,80,40,0)')
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = lg
    ctx.beginPath(); ctx.arc(lx, ky, Math.max(6, 0.7 * v.ppc), 0, Math.PI * 2); ctx.fill(); ctx.restore()
  }
  ctx.fillStyle = f.on ? P.danger : P.ink3
  ctx.beginPath(); ctx.arc(lx, ky, Math.max(2, 0.28 * v.ppc), 0, Math.PI * 2); ctx.fill()
  if (mat && f.on) { ctx.fillStyle = 'rgba(255,230,210,0.85)'; ctx.beginPath(); ctx.arc(lx - 0.6, ky - 0.6, Math.max(0.7, 0.1 * v.ppc), 0, Math.PI * 2); ctx.fill() }
  ctx.restore()
}

/** A bath: its back wall and the water behind what stands in it. */
function bathBack(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture) {
  const B = RIG.bath
  ctx.save()
  const mat = matOn(ctx)
  const x0 = v.sx(f.x - B.half + 0.2), w = (B.half - 0.2) * 2 * v.ppc, yTop = v.sy(f.y + B.water), hh = (B.water - 0.2) * v.ppc
  if (mat && typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(0, yTop, 0, yTop + hh)
    if (f.kind === 'iceBath') {
      g.addColorStop(0, 'rgba(176,214,246,0.58)'); g.addColorStop(1, 'rgba(96,150,204,0.46)')
    } else {
      g.addColorStop(0, 'rgba(150,196,236,0.5)'); g.addColorStop(1, 'rgba(72,126,180,0.44)')
    }
    ctx.fillStyle = g
  } else ctx.fillStyle = f.kind === 'iceBath' ? P.ice : P.water
  ctx.fillRect(x0, yTop, w, hh)
  if (mat) {
    // cylindrical shading of the water body
    const xg = ctx.createLinearGradient(x0, 0, x0 + w, 0)
    xg.addColorStop(0, 'rgba(0,0,0,0.24)'); xg.addColorStop(0.14, 'rgba(255,255,255,0.2)'); xg.addColorStop(0.4, 'rgba(255,255,255,0)'); xg.addColorStop(0.86, 'rgba(0,0,0,0.14)'); xg.addColorStop(1, 'rgba(0,0,0,0.3)')
    ctx.fillStyle = xg
    ctx.fillRect(x0, yTop, w, hh)
  }
  ctx.restore()
}

function bathFront(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean, font: string) {
  const B = RIG.bath
  ctx.save()
  const mat = matOn(ctx)
  const x0 = v.sx(f.x - B.half + 0.2), w = (B.half - 0.2) * 2 * v.ppc, yTop = v.sy(f.y + B.water), hh = (B.water - 0.2) * v.ppc
  // the water in front of the beaker, and the basin
  if (mat && typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(0, yTop, 0, yTop + hh)
    g.addColorStop(0, f.kind === 'iceBath' ? 'rgba(190,222,250,0.34)' : 'rgba(160,204,240,0.28)')
    g.addColorStop(1, f.kind === 'iceBath' ? 'rgba(110,160,210,0.28)' : 'rgba(90,140,195,0.26)')
    ctx.fillStyle = g
  } else { ctx.fillStyle = f.kind === 'iceBath' ? P.ice : P.water; ctx.globalAlpha = 0.75 }
  ctx.fillRect(x0, yTop, w, hh)
  ctx.globalAlpha = 1
  // surface: an ellipse with a highlight, not a single rule
  if (mat) {
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.beginPath(); ctx.ellipse(v.sx(f.x), yTop, (B.half - 0.4) * v.ppc, Math.max(1.2, 0.26 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = P.waterLine; ctx.lineWidth = Math.max(1, v.line)
    ctx.beginPath(); ctx.ellipse(v.sx(f.x), yTop, (B.half - 0.4) * v.ppc, Math.max(1.2, 0.26 * v.ppc), 0, 0, Math.PI * 2); ctx.stroke()
  } else {
    ctx.strokeStyle = P.waterLine; ctx.lineWidth = Math.max(1, v.line)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - B.half + 0.2), yTop); ctx.lineTo(v.sx(f.x + B.half - 0.2), yTop); ctx.stroke()
  }
  if (f.kind === 'iceBath') {
    // ice floating at the surface: translucent faceted blocks
    for (let i = 0; i < 5; i++) {
      const bx = f.x - B.half + 1.4 + i * 2.9 + (i % 2 ? 0.4 : -0.3), k = 0.55
      const px = v.sx(bx - k), py = v.sy(f.y + B.water + 0.25), bw = 2 * k * v.ppc, bh = 1.2 * k * v.ppc
      if (mat && typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(px, py - bh, px + bw, py + bh)
        g.addColorStop(0, 'rgba(245,252,255,0.92)'); g.addColorStop(0.55, 'rgba(196,226,248,0.8)'); g.addColorStop(1, 'rgba(140,188,230,0.75)')
        ctx.fillStyle = g
      } else ctx.fillStyle = P.pane
      round(ctx, px, py - bh, bw, bh, Math.min(2, bh * 0.25)); ctx.fill()
      ctx.strokeStyle = mat ? 'rgba(255,255,255,0.6)' : P.ink3; ctx.lineWidth = 0.8; ctx.stroke()
      if (mat) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)'
        ctx.beginPath(); ctx.moveTo(px + bw * 0.16, py - bh * 0.82); ctx.lineTo(px + bw * 0.46, py - bh * 0.82); ctx.lineTo(px + bw * 0.2, py - bh * 0.2); ctx.closePath(); ctx.fill()
      }
    }
  }
  // basin walls: glass with a bright rim and a highlight on the left wall
  if (mat) {
    ctx.strokeStyle = sel ? P.accent : 'rgba(80,110,145,0.85)'
    ctx.lineWidth = STROKE * v.line
    ctx.beginPath()
    ctx.moveTo(v.sx(f.x - B.half), v.sy(f.y + B.h)); ctx.lineTo(v.sx(f.x - B.half), v.sy(f.y + 0.4)); ctx.quadraticCurveTo(v.sx(f.x - B.half), v.sy(f.y), v.sx(f.x - B.half + 0.4), v.sy(f.y))
    ctx.lineTo(v.sx(f.x + B.half - 0.4), v.sy(f.y)); ctx.quadraticCurveTo(v.sx(f.x + B.half), v.sy(f.y), v.sx(f.x + B.half), v.sy(f.y + 0.4)); ctx.lineTo(v.sx(f.x + B.half), v.sy(f.y + B.h))
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(1.4, 0.14 * v.ppc)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - B.half + 0.35), v.sy(f.y + B.h - 0.4)); ctx.lineTo(v.sx(f.x - B.half + 0.35), v.sy(f.y + 0.5)); ctx.stroke()
  } else {
    ctx.strokeStyle = sel ? P.accent : P.ink2; ctx.lineWidth = STROKE * v.line
    ctx.beginPath()
    ctx.moveTo(v.sx(f.x - B.half), v.sy(f.y + B.h)); ctx.lineTo(v.sx(f.x - B.half), v.sy(f.y + 0.4)); ctx.quadraticCurveTo(v.sx(f.x - B.half), v.sy(f.y), v.sx(f.x - B.half + 0.4), v.sy(f.y))
    ctx.lineTo(v.sx(f.x + B.half - 0.4), v.sy(f.y)); ctx.quadraticCurveTo(v.sx(f.x + B.half), v.sy(f.y), v.sx(f.x + B.half), v.sy(f.y + 0.4)); ctx.lineTo(v.sx(f.x + B.half), v.sy(f.y + B.h))
    ctx.stroke()
  }
  // the setting, on the basin's front (the vessel's own temperature is the core's, in the inspector)
  if (f.kind === 'waterBath' && typeof f.T === 'number') {
    ctx.font = `500 ${Math.round(11 * v.line)}px ${font}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = P.ink2
    ctx.textAlign = 'right'
    ctx.fillText(`${Math.round(f.T - 273.15)} °C`, v.sx(f.x + B.half - 0.5), v.sy(f.y + B.h + 0.9))
  }
  ctx.restore()
}

/** A pneumatic trough (D297 item 8): its water behind what stands in it, its shelf. */
function troughBack(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture) {
  const T = RIG.trough
  ctx.save()
  const mat = matOn(ctx)
  const x0 = v.sx(f.x - T.half + 0.2), w = (T.half - 0.2) * 2 * v.ppc, yTop = v.sy(f.y + T.water), hh = (T.water - 0.2) * v.ppc
  if (mat && typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(0, yTop, 0, yTop + hh)
    g.addColorStop(0, 'rgba(156,200,238,0.5)'); g.addColorStop(1, 'rgba(66,120,176,0.46)')
    ctx.fillStyle = g
  } else ctx.fillStyle = P.water
  ctx.fillRect(x0, yTop, w, hh)
  if (mat) {
    const xg = ctx.createLinearGradient(x0, 0, x0 + w, 0)
    xg.addColorStop(0, 'rgba(0,0,0,0.24)'); xg.addColorStop(0.12, 'rgba(255,255,255,0.18)'); xg.addColorStop(0.4, 'rgba(255,255,255,0)'); xg.addColorStop(0.9, 'rgba(0,0,0,0.14)'); xg.addColorStop(1, 'rgba(0,0,0,0.3)')
    ctx.fillStyle = xg
    ctx.fillRect(x0, yTop, w, hh)
  }
  // the shelf the jar stands on, with its notch for the tube
  ctx.fillStyle = mat ? plateFill(ctx, parseCss(P.tickMinor) ? [parseCss(P.tickMinor)![0], parseCss(P.tickMinor)![1], parseCss(P.tickMinor)![2]] : [180, 186, 196], [110, 118, 130], v.sy(f.y + T.shelf), v.sy(f.y)) : P.tickMinor
  ctx.strokeStyle = mat ? 'rgba(0,0,0,0.35)' : P.ink3
  ctx.lineWidth = 0.75
  ctx.beginPath(); ctx.rect(v.sx(f.x + T.half * 0.05), v.sy(f.y + T.shelf), T.half * 0.6 * v.ppc, T.shelf * v.ppc); ctx.fill(); ctx.stroke()
  ctx.restore()
}
function troughFront(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, sel: boolean) {
  const T = RIG.trough
  ctx.save()
  const mat = matOn(ctx)
  const x0 = v.sx(f.x - T.half + 0.2), w = (T.half - 0.2) * 2 * v.ppc, yTop = v.sy(f.y + T.water), hh = (T.water - 0.2) * v.ppc
  if (mat && typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(0, yTop, 0, yTop + hh)
    g.addColorStop(0, 'rgba(170,210,244,0.26)'); g.addColorStop(1, 'rgba(84,136,190,0.24)')
    ctx.fillStyle = g
  } else { ctx.fillStyle = P.water; ctx.globalAlpha = 0.6 }
  ctx.fillRect(x0, yTop, w, hh)
  ctx.globalAlpha = 1
  if (mat) {
    ctx.fillStyle = 'rgba(255,255,255,0.26)'
    ctx.beginPath(); ctx.ellipse(v.sx(f.x), yTop, (T.half - 0.4) * v.ppc, Math.max(1.2, 0.24 * v.ppc), 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = P.waterLine; ctx.lineWidth = Math.max(1, v.line)
    ctx.beginPath(); ctx.ellipse(v.sx(f.x), yTop, (T.half - 0.4) * v.ppc, Math.max(1.2, 0.24 * v.ppc), 0, 0, Math.PI * 2); ctx.stroke()
  } else {
    ctx.strokeStyle = P.waterLine; ctx.lineWidth = Math.max(1, v.line)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - T.half + 0.2), yTop); ctx.lineTo(v.sx(f.x + T.half - 0.2), yTop); ctx.stroke()
  }
  ctx.strokeStyle = sel ? P.accent : P.ink2; ctx.lineWidth = STROKE * v.line
  ctx.beginPath(); ctx.moveTo(v.sx(f.x - T.half), v.sy(f.y + T.h)); ctx.lineTo(v.sx(f.x - T.half), v.sy(f.y)); ctx.lineTo(v.sx(f.x + T.half), v.sy(f.y)); ctx.lineTo(v.sx(f.x + T.half), v.sy(f.y + T.h)); ctx.stroke()
  if (mat) {
    // glass rim and left wall highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1.4, 0.14 * v.ppc)
    ctx.beginPath(); ctx.moveTo(v.sx(f.x - T.half + 0.3), v.sy(f.y + T.h - 0.5)); ctx.lineTo(v.sx(f.x - T.half + 0.3), v.sy(f.y + 0.5)); ctx.stroke()
  }
  ctx.restore()
}

/** Everything of a fixture behind the vessels. `held`: what its clamp holds; `hot`: a hot plate's vessel is being heated. */
export function drawFixtureBack(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, o: { selected: boolean; held: Held | null; hot: boolean }) {
  switch (f.kind) {
    case 'tripod': tripod(ctx, P, v, f, o.selected); break
    case 'stand': standBack(ctx, P, v, f, o.selected, o.held); break
    case 'testTubeRack': rackBack(ctx, P, v, f, o.selected); break
    case 'alcoholBurner': alcoholLamp(ctx, P, v, f, o.selected); break
    case 'blastBurner': blastBurner(ctx, P, v, f, o.selected); break
    case 'hotPlate': hotPlate(ctx, P, v, f, o.selected, o.hot); break
    case 'waterBath': case 'iceBath': bathBack(ctx, P, v, f); break
    case 'pneumaticTrough': troughBack(ctx, P, v, f); break
  }
}

export function drawFixtureFront(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView, f: Fixture, o: { selected: boolean; held: Held | null; font: string }) {
  switch (f.kind) {
    case 'stand': standFront(ctx, P, v, f, o.held); break
    case 'testTubeRack': rackFront(ctx, P, v, f, o.selected); break
    case 'waterBath': case 'iceBath': bathFront(ctx, P, v, f, o.selected, o.font); break
    case 'pneumaticTrough': troughFront(ctx, P, v, f, o.selected); break
  }
}

/** Where a lit burner's flame stands (screen), and its size in px, for the flame drawing. */
export function flameAt(v: RigView, f: Fixture): { x: number; y: number; size: number; blast: boolean } | null {
  const fl = flameOf(f)
  if (!fl || !f.lit) return null
  // the drawn flame is as tall as the flame's reach (the soft flame's height is 2.3 sizes, the blast flame's 3.1)
  return { x: v.sx(fl.x), y: v.sy(fl.wick), size: (fl.reach / (f.kind === 'blastBurner' ? 3.1 : 2.3)) * v.ppc * 0.95, blast: f.kind === 'blastBurner' }
}

/** Where the boss head of a stand's clamp or ring is (bench cm): the handle that moves it. */
export function handlesOf(f: Fixture): Array<{ what: 'clamp' | 'ring'; x: number; y: number }> {
  if (f.kind !== 'stand') return []
  const out: Array<{ what: 'clamp' | 'ring'; x: number; y: number }> = []
  if (typeof f.clamp === 'number') out.push({ what: 'clamp', x: f.x, y: f.y + f.clamp })
  if (typeof f.ring === 'number') out.push({ what: 'ring', x: f.x, y: f.y + f.ring })
  return out
}

/** What a reagent bottle shows: the colour of its contents (the core's, or the catalogue's for a solid) and its label. */
export interface BottleLook { colour: readonly [number, number, number] | null; solid: string | null; name: string; label: string }

/** A line of text fitted into a width: smaller type down to `min` px, then cut with an ellipsis (the full name is in the inspector). */
function fitText(ctx: CanvasRenderingContext2D, text: string, width: number, size: number, min: number, weight: number, font: string): number {
  let s = size
  ctx.font = `${weight} ${s}px ${font}`
  while (s > min && ctx.measureText(text).width > width) { s -= 0.5; ctx.font = `${weight} ${s}px ${font}` }
  return s
}
function cut(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1)
  return `${t}…`
}

/**
 * A reagent bottle of the shelf on the bench (D297 item 6): the narrow or wide bottle's profile with its contents, a
 * ground-glass stopper (laid upside down beside the bottle when it is off) or a dropper, and its label. `body` draws the
 * glass and the contents (the scene's own functions, so a bottle is glassware like any other).
 */
export function drawBottle(ctx: CanvasRenderingContext2D, P: ChemPalette, v: RigView & { font: string }, f: Fixture, look: BottleLook, o: { selected: boolean; top: number; neck: number; rMax: number; body: () => void }) {
  const x = f.x, y = f.y
  ctx.save()
  o.body()
  const sx = (dx: number) => v.sx(x + dx), sy = (h: number) => v.sy(y + h)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = P.ink2
  ctx.lineWidth = STROKE * v.line * 0.9
  // the stopper, or the dropper
  if (f.style === 'dropper' && f.open) {
    // its dropper is in the hand: the open neck
    ctx.fillStyle = P.ink2
    round(ctx, sx(-o.neck - 0.15), sy(o.top + 0.5), (o.neck + 0.15) * 2 * v.ppc, 0.75 * v.ppc, 0.15 * v.ppc); ctx.fill()
  } else if (f.style === 'dropper') {
    ctx.fillStyle = P.glassBody
    ctx.beginPath(); ctx.rect(sx(-0.22), sy(o.top + 0.3), 0.44 * v.ppc, (o.top * 0.6 + 0.3) * v.ppc); ctx.fill(); ctx.stroke()
    ctx.fillStyle = P.ink2
    round(ctx, sx(-o.neck - 0.15), sy(o.top + 0.5), (o.neck + 0.15) * 2 * v.ppc, 0.75 * v.ppc, 0.15 * v.ppc); ctx.fill()
    ctx.fillStyle = P.rubber
    ctx.beginPath(); ctx.ellipse(sx(0), sy(o.top + 1.7), 0.62 * v.ppc, 1.05 * v.ppc, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  } else {
    const stopper = (cx: number, base: number, up: 1 | -1) => {
      // a ground plug in the neck and a flat head: drawn head up in the bottle, head down beside it
      const w = o.neck * 0.92, head = f.style === 'wide' ? o.neck * 1.15 : o.neck * 1.45
      const pts: Array<[number, number]> = [[-w, 0], [-w * 0.86, 1.0], [-head, 1.15], [-head, 1.55], [head, 1.55], [head, 1.15], [w * 0.86, 1.0], [w, 0]]
      ctx.beginPath()
      pts.forEach(([dx, dh], i) => { const px = v.sx(x + cx + dx), py = v.sy(y + base + up * dh); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py) })
      ctx.closePath()
      ctx.fillStyle = P.glassBody; ctx.fill(); ctx.stroke()
    }
    if (f.open) stopper(o.rMax + 2.0, 1.55, -1)
    else stopper(0, o.top - 1.0, 1)
  }
  // the label: white, across the body, the name over the concentration
  const lw = o.rMax * 1.62, lh = Math.min(o.top * 0.34, 3.6)
  const ly = o.top * (f.style === 'dropper' ? 0.18 : 0.2)
  const lx0 = sx(-lw / 2), lyy = sy(ly + lh), lww = lw * v.ppc, lhh = lh * v.ppc
  if (matOn(ctx)) {
    // paper label: a soft shadow on the glass, a slightly warm top and a lit edge
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    round(ctx, lx0 + 1, lyy + 1.6, lww, lhh, 0.15 * v.ppc); ctx.fill()
    const g = typeof ctx.createLinearGradient === 'function' ? ctx.createLinearGradient(0, lyy, 0, lyy + lhh) : null
    if (g) {
      g.addColorStop(0, P.dark ? '#f2efe6' : '#fffefa')
      g.addColorStop(0.5, P.label)
      g.addColorStop(1, P.dark ? '#cfcbc0' : '#e9e5da')
      ctx.fillStyle = g
    } else ctx.fillStyle = P.label
    round(ctx, lx0, lyy, lww, lhh, 0.15 * v.ppc); ctx.fill()
    ctx.strokeStyle = 'rgba(60,50,30,0.35)'
    ctx.lineWidth = 0.8
    ctx.stroke()
  } else {
    ctx.fillStyle = P.label
    ctx.strokeStyle = P.ink3
    ctx.lineWidth = 0.75
    round(ctx, lx0, lyy, lww, lhh, 0.15 * v.ppc); ctx.fill(); ctx.stroke()
  }
  ctx.fillStyle = P.labelInk
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = lw * v.ppc - 6
  const big = Math.max(9, Math.min(13, lh * v.ppc * 0.3)) * Math.min(1.25, v.line)
  // the name on one line, or broken in two at a space or after a hyphen (German compounds), the concentration below
  let lines = [look.name]
  ctx.font = `600 ${big}px ${v.font}`
  if (ctx.measureText(look.name).width > width) {
    // break points: a space, after a hyphen, or (a German compound without either) before one of its common last words
    const cuts: Array<{ at: number; dash: boolean }> = []
    for (let i = 1; i < look.name.length; i++) if (look.name[i - 1] === '-' || look.name[i] === ' ' || look.name[i] === '（' || look.name[i] === '(') cuts.push({ at: i, dash: false })
    if (!cuts.length) {
      const m = /(lösung|wasser|säure|lauge|pulver|granalien|späne|draht|blech|band|stab)$/i.exec(look.name)
      if (m && m.index > 2) cuts.push({ at: m.index, dash: true })
    }
    let best: string[] | null = null, bw = Infinity
    for (const c of cuts) { const pair = [look.name.slice(0, c.at).trim() + (c.dash ? '-' : ''), look.name.slice(c.at).trim()]; const w = Math.max(...pair.map(t => ctx.measureText(t).width)); if (w < bw) { bw = w; best = pair } }
    if (best) lines = best
  }
  const rows = lines.length + (look.label ? 1 : 0)
  const room = lh * v.ppc
  let size = Math.min(big, (room - 4) / (rows * 1.15))
  ctx.font = `600 ${size}px ${v.font}`
  while (size > 8 && lines.some(t => ctx.measureText(t).width > width)) { size -= 0.5; ctx.font = `600 ${size}px ${v.font}` }
  const step = size * 1.15, mid = sy(ly + lh / 2), first = mid - ((rows - 1) * step) / 2
  lines.forEach((t, i) => ctx.fillText(cut(ctx, t, width), sx(0), first + i * step))
  if (look.label) {
    fitText(ctx, look.label, width, size * 0.9, 8, 500, v.font)
    ctx.fillText(cut(ctx, look.label, width), sx(0), first + lines.length * step)
  }
  if (o.selected) {
    ctx.strokeStyle = P.accent
    ctx.lineWidth = Math.max(1.5, STROKE * v.line)
    ctx.setLineDash([4, 3])
    round(ctx, sx(-o.rMax - 0.6), sy(o.top + (f.style === 'dropper' ? 3 : 1.4)), (o.rMax + 0.6) * 2 * v.ppc, (o.top + (f.style === 'dropper' ? 3 : 1.4) + 0.3) * v.ppc, 0.4 * v.ppc)
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.restore()
}
