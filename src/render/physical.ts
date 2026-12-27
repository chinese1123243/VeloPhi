/**
 * Physical presence layer (26.66). Turns the verified, deterministic recording into a frame that *feels* physical:
 * contact shadows that tighten as a body lands, squash-and-stretch and ringing after an impact, expanding shock
 * rings, friction heat and grinding grit, motion ghosts at speed, and a damped transverse wave on a rope that has
 * just gone taut.
 *
 * Everything here is a pure function of (recording, time). There is no accumulated state, so seeking, exporting an
 * image/video and playing back at any speed produce the exact same pixels, and the solver's numbers are untouched.
 */
import type { Recording } from '../engine/recording'
import type { SimEvent } from '../engine/types'
import type { Pose } from '../engine/views'
import type { System, BodyModel } from '../engine/model'
import type { Camera, Palette } from './renderer'
import { bodyPath, toScreen } from './renderer'

/** One mechanical impulse worth showing. */
export interface ImpactImpulse {
  t: number
  /** World contact point (m). */
  x: number
  y: number
  /** Contact normal, pointing out of the struck surface (unit). */
  nx: number
  ny: number
  /** 0…1 perceptual strength. */
  strength: number
  /** Tangential slip strength (0…1). */
  slip: number
  /** Ids of the bodies taking part, for local ringing. */
  bodies: string[]
  /** Event index, used to seed deterministic debris. */
  index: number
  kind: 'impact' | 'taut' | 'break'
}

/** How long a visible impact persists (s of simulated time). */
const IMPACT_WINDOW = 0.65
/** Above this many impulses in one window, draw only the strongest to keep phones smooth. */
const MAX_VISIBLE = 18

function strengthOf(loss: number, impulse: number): number {
  const a = loss > 1e-9 ? Math.log10(1 + loss * 2500) / 3.2 : 0
  const b = impulse > 1e-9 ? Math.log10(1 + impulse * 8) / 2.4 : 0
  return Math.max(0, Math.min(1, Math.max(a, b)))
}

/** Extract the mechanically significant impulses of a recording, sorted by time. */
export function collectImpacts(rec: Recording): ImpactImpulse[] {
  const out: ImpactImpulse[] = []
  const evs = rec.events
  const byId = rec.system.model.byId
  for (let i = 0; i < evs.length; i++) {
    const e: SimEvent = evs[i]
    let best: ImpactImpulse | null = null
    const pts = e.impact?.points ?? []
    for (const p of pts) {
      const s = strengthOf(e.impact?.loss ?? 0, p.impulse)
      if (s < 0.06) continue
      const pair = p.pair ? p.pair.split('|') : []
      const bodies = pair.filter(id => byId.has(id))
      const candidate: ImpactImpulse = {
        t: e.t, x: p.cx, y: p.cy, nx: 0, ny: 1, strength: s,
        slip: p.friction === 'slip' ? Math.min(1, s * 1.3) : 0,
        bodies, index: i, kind: 'impact'
      }
      if (!best || s > best.strength) best = candidate
    }
    for (const c of e.changes) {
      if (c.type !== 'impact' && c.type !== 'taut' && c.type !== 'break') continue
      const s = c.type === 'impact' ? strengthOf(0, c.impulse ?? 0) : c.type === 'taut' ? 0.45 : 0.9
      if (s < 0.06) continue
      const nx = c.normal?.x ?? 0, ny = c.normal?.y ?? 1
      const len = Math.hypot(nx, ny) || 1
      const cand: ImpactImpulse = {
        t: e.t, x: c.point?.x ?? e.at?.[0] ?? 0, y: c.point?.y ?? e.at?.[1] ?? 0,
        nx: nx / len, ny: ny / len, strength: s,
        slip: c.tangentImpulse ? Math.min(1, Math.abs(c.tangentImpulse) / 4) : 0,
        bodies: c.bodies.filter(id => byId.has(id)), index: i,
        kind: c.type === 'taut' ? 'taut' : c.type === 'break' ? 'break' : 'impact'
      }
      if (!best || cand.strength > best.strength + (cand.kind === 'break' ? 0.4 : 0)) best = cand
    }
    if (best) out.push(best)
  }
  out.sort((a, b) => a.t - b.t)
  return out
}

/** Impulses in (t − window, t], binary searched; capped to the strongest when crowded. */
export function activeImpacts(all: readonly ImpactImpulse[], t: number, window = IMPACT_WINDOW): ImpactImpulse[] {
  const loT = t - window
  let lo = 0, hi = all.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (all[mid].t < loT) lo = mid + 1; else hi = mid }
  const res: ImpactImpulse[] = []
  for (let i = lo; i < all.length && all[i].t <= t; i++) res.push(all[i])
  if (res.length > MAX_VISIBLE) {
    res.sort((a, b) => b.strength - a.strength)
    res.length = MAX_VISIBLE
    res.sort((a, b) => a.t - b.t)
  }
  return res
}

/** Elastic deformation and ringing of one body at time t (pure function). */
export function bodyResponse(all: readonly ImpactImpulse[], id: string, t: number): {
  dx: number; dy: number; squash: number; nx: number; ny: number
} {
  let dx = 0, dy = 0, squash = 0, nx = 0, ny = 1
  for (const p of activeImpacts(all, t, 0.36)) {
    if (!p.bodies.includes(id)) continue
    const tau = t - p.t
    if (tau < 0) continue
    const decay = Math.exp(-tau / 0.085)
    const osc = Math.sin(tau * 78) * decay * p.strength
    const press = Math.exp(-tau / 0.045) * p.strength
    dx += p.nx * osc * 0.012
    dy += p.ny * osc * 0.012
    squash = Math.max(squash, press)
    nx = p.nx; ny = p.ny
  }
  return { dx, dy, squash, nx, ny }
}

/** Deterministic pseudo-random from two integers (no Math.random, so exports match playback). */
function hash(a: number, b: number): number {
  let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + 1442695041) | 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

/** Height of the nearest supporting surface below a dynamic body (world m), or null. */
function supportBelow(statics: readonly BodyModel[], pose: Pose, b: BodyModel): { y: number; solid: boolean } | null {
  const r = b.shape.kind === 'circle' ? b.shape.radius : 0.18
  const foot = pose.y - r
  let best = -Infinity
  let solid = false
  for (const s of statics) {
    if (s.shape.kind === 'circle') {
      const top = s.def.position.y + s.shape.radius
      if (top <= foot + 0.02 && Math.abs(pose.x - s.def.position.x) < s.shape.radius + r) {
        if (top > best) { best = top; solid = true }
      }
    } else if (s.shape.kind === 'polygon') {
      let minX = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const v of s.shape.verts) {
        const wx = s.def.position.x + v.x, wy = s.def.position.y + v.y
        minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy)
      }
      if (pose.x >= minX - r && pose.x <= maxX + r && maxY <= foot + 0.02 && maxY > best) { best = maxY; solid = true }
    }
  }
  if (best > -Infinity) return { y: best, solid }
  // Ground plane: the canvas bottom is the floor when no explicit floor exists
  return null
}

/** Contact shadows + speed ghosts + friction glow, drawn under the bodies. */
export function drawPhysicalUnder(
  ctx: CanvasRenderingContext2D, cam: Camera, sys: System, view: { poses: Pose[]; t: number },
  _P: Palette, impacts: readonly ImpactImpulse[], t: number, quality: 0 | 1 | 2
) {
  if (typeof ctx.createRadialGradient !== 'function') return
  const ppm = cam.ppm
  const statics = sys.model.bodies.filter(b => !b.dynamic)
  ctx.save()
  // 1. Contact shadows: a body close to a surface casts a dark, tight shadow; high above it, a faint wide one
  for (const b of sys.model.dynamic) {
    const pose = view.poses[b.global]
    if (!pose) continue
    const support = supportBelow(statics, pose, b)
    const gap = support ? Math.max(0, pose.y - (b.shape.kind === 'circle' ? b.shape.radius : 0.18) - support.y) : 1.2
    if (support && gap < 2.2) {
      const near = Math.exp(-gap / 0.42)
      const rx = Math.max(5, (b.shape.kind === 'circle' ? b.shape.radius : 0.22) * ppm * (0.95 + gap * 0.28))
      const ry = Math.max(2, rx * 0.28)
      const [gx, gy] = toScreen(cam, pose.x, support.y)
      const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, rx)
      grad.addColorStop(0, `rgba(0,0,0,${(0.46 * near).toFixed(3)})`)
      grad.addColorStop(0.55, `rgba(0,0,0,${(0.20 * near).toFixed(3)})`)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    // 2. Speed ghosts: three fading outlines trailing opposite the velocity
    const speed = Math.hypot(pose.vx, pose.vy)
    if (quality > 0 && speed > 0.8 && ppm > 20) {
      const ghosts = quality === 2 ? 4 : 2
      const maxTrail = Math.min(0.09, 0.055 / Math.max(1, speed / 3))
      for (let k = ghosts; k >= 1; k--) {
        const dt = (k / ghosts) * maxTrail
        const gp: Pose = { ...pose, x: pose.x - pose.vx * dt, y: pose.y - pose.vy * dt, th: pose.th - pose.w * dt }
        bodyPath(ctx, cam, b, gp)
        ctx.fillStyle = b.def.color
        ctx.globalAlpha = 0.11 * (1 - k / (ghosts + 1)) * Math.min(1, speed / 4)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    // 3. Friction heat under a sliding body
    if (quality > 0 && support && gap < 0.03 && speed > 0.35) {
      const [gx, gy] = toScreen(cam, pose.x, support.y)
      const heat = Math.min(0.55, speed * 0.08)
      const rad = Math.max(6, 0.16 * ppm)
      const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad)
      grad.addColorStop(0, `rgba(255,146,64,${heat.toFixed(3)})`)
      grad.addColorStop(1, 'rgba(255,146,64,0)')
      ctx.fillStyle = grad
      ctx.beginPath(); ctx.ellipse(gx, gy, rad, rad * 0.32, 0, 0, Math.PI * 2); ctx.fill()
    }
  }
  // 4. Slip grit left at recent friction contacts
  if (quality === 2) {
    for (const p of activeImpacts(impacts, t, 0.42)) {
      if (p.slip < 0.1) continue
      const tau = t - p.t
      const [x, y] = toScreen(cam, p.x, p.y)
      for (let i = 0; i < 6; i++) {
        const ang = hash(p.index, i) * Math.PI * 2
        const d = (0.02 + hash(p.index, i + 31) * 0.1) * ppm * (0.4 + tau * 2)
        const a = Math.max(0, 0.45 * (1 - tau / 0.42))
        ctx.fillStyle = `rgba(255,190,120,${a.toFixed(3)})`
        ctx.beginPath(); ctx.arc(x + Math.cos(ang) * d, y + Math.sin(ang) * d * 0.5, 1.2, 0, Math.PI * 2); ctx.fill()
      }
    }
  }
  ctx.restore()
}

/** Impact rings, contact flash, flying debris and rope twang, drawn over the bodies. */
export function drawPhysicalOver(
  ctx: CanvasRenderingContext2D, cam: Camera, _sys: System, _view: { poses: Pose[]; t: number },
  P: Palette, impacts: readonly ImpactImpulse[], t: number, quality: 0 | 1 | 2
) {
  const active = activeImpacts(impacts, t)
  if (!active.length) return
  const spark = P.spark ?? '#ffcf70'
  if (typeof ctx.createRadialGradient !== 'function') return
  ctx.save()
  for (const p of active) {
    const tau = t - p.t
    if (tau < 0) continue
    const [x, y] = toScreen(cam, p.x, p.y)
    const f = 1 - tau / IMPACT_WINDOW
    // 1. Contact flash: a brief bright spot right at the point of impact
    if (tau < 0.14 && p.strength > 0.12) {
      const a = (1 - tau / 0.14) * p.strength * 0.85
      const rad = Math.max(4, (5 + 16 * p.strength) * (0.4 + tau * 5))
      const grad = ctx.createRadialGradient(x, y, 0, x, y, rad)
      grad.addColorStop(0, `rgba(255,245,210,${a.toFixed(3)})`)
      grad.addColorStop(0.45, spark)
      grad.addColorStop(1, 'rgba(255,190,80,0)')
      ctx.globalAlpha = a
      ctx.fillStyle = grad
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha = 1
    }
    // 2. Expanding pressure ring, squashed along the contact normal
    if (p.strength > 0.15) {
      const radius = (8 + 52 * p.strength) * (1 - Math.exp(-tau / 0.06)) * (0.55 + tau * 2.2)
      const angle = Math.atan2(-p.ny, p.nx)
      ctx.globalAlpha = Math.max(0, f * f * p.strength * 0.55)
      ctx.strokeStyle = spark
      ctx.lineWidth = Math.max(0.8, 2.2 * f)
      ctx.beginPath()
      ctx.ellipse(x, y, radius, radius * 0.42, angle, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // 3. Deterministic debris / sparks sprayed along the normal
    if (quality > 0 && p.strength > 0.22 && tau < 0.42) {
      const n = quality === 2 ? 9 : 5
      const base = Math.atan2(-p.ny, p.nx)
      for (let i = 0; i < n; i++) {
        const spread = (hash(p.index, i) - 0.5) * 1.9
        const v = (35 + hash(p.index, i + 17) * 95) * p.strength
        const ang = base + spread
        const px = x + Math.cos(ang) * v * tau
        const py = y + Math.sin(ang) * v * tau + 160 * tau * tau
        const a = Math.max(0, 1 - tau / 0.42) * (0.4 + 0.6 * hash(p.index, i + 53))
        ctx.fillStyle = spark
        ctx.globalAlpha = a
        ctx.beginPath(); ctx.arc(px, py, (0.8 + 1.5 * hash(p.index, i + 71)) * Math.sqrt(p.strength), 0, Math.PI * 2); ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    // 4. Rope twang: a short perpendicular ripple at a taut/break event
    if (p.kind !== 'impact' && quality > 0) {
      const amp = 9 * p.strength * Math.exp(-tau / 0.13)
      ctx.strokeStyle = P.accent
      ctx.globalAlpha = Math.max(0, 0.7 * (1 - tau / 0.35))
      ctx.lineWidth = 1.3
      ctx.beginPath()
      for (let i = -8; i <= 8; i++) {
        const s = i / 8
        const px = x + s * 24
        const py = y + Math.sin(s * Math.PI * 2 - tau * 34) * amp * (1 - Math.abs(s))
        if (i === -8) ctx.moveTo(px, py); else ctx.lineTo(px, py)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }
  ctx.restore()
}
