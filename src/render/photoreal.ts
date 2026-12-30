/**
 * Photoreal presentation layer for the mechanics canvas (26.66).
 *
 * This module changes nothing in the solver: every pixel is derived only from the current pose, the
 * body's authored colour and the already recorded contact impulses. All light comes from one studio
 * key light (upper left) plus a soft ambient bounce, so a scene reads as physical objects on a bench
 * rather than as a textbook diagram. Gradients are feature-detected so headless/test canvas stubs
 * keep working with flat fills.
 */
import type { BodyModel } from '../engine/model'
import type { Pose } from '../engine/views'
import type { Camera, Palette } from './renderer'
import { lw } from './style'

export type Quality = 0 | 1 | 2
const POINT_DOT = 4.5
const toScreen = (cam: Camera, x: number, y: number): [number, number] =>
  [cam.width / 2 + (x - cam.cx) * cam.ppm, cam.height / 2 - (y - cam.cy) * cam.ppm]

function bodyPath(ctx: CanvasRenderingContext2D, cam: Camera, b: BodyModel, pose: Pose) {
  ctx.beginPath()
  if (b.shape.kind === 'circle') {
    const [sx, sy] = toScreen(cam, pose.x, pose.y)
    ctx.arc(sx, sy, b.shape.radius > 0 ? b.shape.radius * cam.ppm : POINT_DOT, 0, Math.PI * 2)
    return
  }
  const loops: Array<{ kind: 'circle'; center: { x: number; y: number }; radius: number } | { kind: 'polygon'; verts: Array<{ x: number; y: number }> }> =
    b.shape.kind === 'polygon' ? [{ kind: 'polygon', verts: b.shape.verts }] : b.shape.outline
  for (const loop of loops) {
    if (loop.kind === 'circle') {
      const wx = pose.x + pose.c * loop.center.x - pose.s * loop.center.y
      const wy = pose.y + pose.s * loop.center.x + pose.c * loop.center.y
      const [sx, sy] = toScreen(cam, wx, wy)
      ctx.moveTo(sx + loop.radius * cam.ppm, sy)
      ctx.arc(sx, sy, loop.radius * cam.ppm, 0, Math.PI * 2)
      continue
    }
    const verts = loop.verts
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i]
      const wx = pose.x + pose.c * v.x - pose.s * v.y
      const wy = pose.y + pose.s * v.x + pose.c * v.y
      const [sx, sy] = toScreen(cam, wx, wy)
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy)
    }
    ctx.closePath()
  }
}

/** Parse `#rgb`, `#rrggbb`, `rgb()` or `rgba()` into [r, g, b]. */
function parseRGB(c: string): [number, number, number] | null {
  if (!c) return null
  const s = c.trim()
  if (s[0] === '#') {
    const h = s.slice(1)
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
    if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
    return null
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(s)
  if (!m) return null
  return [+m[1], +m[2], +m[3]]
}

/** Mix a colour towards white (a > 0) or black (a < 0), keeping alpha. */
export function shade(c: string, a: number, alpha?: number): string {
  const rgb = parseRGB(c)
  if (!rgb) return c
  const mix = (v: number) => Math.round(Math.max(0, Math.min(255, a >= 0 ? v + (255 - v) * a : v * (1 + a))))
  const [r, g, b] = rgb.map(mix) as [number, number, number]
  const al = alpha ?? (/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)/.exec(c)?.[1])
  return al !== undefined ? `rgba(${r},${g},${b},${al})` : `rgb(${r},${g},${b})`
}

const hasGradients = (ctx: CanvasRenderingContext2D) =>
  typeof ctx.createLinearGradient === 'function' && typeof ctx.createRadialGradient === 'function'

/** Screen vertices of a polygon loop. */
function screenVerts(cam: Camera, pose: Pose, verts: ReadonlyArray<{ x: number; y: number }>) {
  const out: Array<[number, number]> = []
  for (const v of verts) {
    const wx = pose.x + pose.c * v.x - pose.s * v.y
    const wy = pose.y + pose.s * v.x + pose.c * v.y
    out.push(toScreen(cam, wx, wy))
  }
  return out
}

/**
 * Studio backdrop: a soft vertical wall gradient, a warm key-light wash from the upper left and a
 * subtle bench surface at the bottom. Grid lines remain on top, but the canvas no longer reads as
 * empty white paper.
 */
export function paintBackdrop(ctx: CanvasRenderingContext2D, cam: Camera, P: Palette, dark: boolean, quality: Quality) {
  if (!hasGradients(ctx)) return
  void P
  const w = cam.width, h = cam.height
  // 26.68: a deeper studio wall (cool at the top, bright in the key-light zone, falling into shade at the bench)
  const bg = ctx.createLinearGradient(0, 0, w * 0.22, h * 0.9)
  if (dark) {
    bg.addColorStop(0, '#23262d')
    bg.addColorStop(0.55, '#191b20')
    bg.addColorStop(1, '#0f1115')
  } else {
    bg.addColorStop(0, '#e7edf5')
    bg.addColorStop(0.42, '#f6f8fb')
    bg.addColorStop(0.72, '#eef2f7')
    bg.addColorStop(1, '#dfe6ef')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Window light from the upper right: a soft diagonal band across the wall
  if (quality > 0) {
    ctx.save()
    const beam = ctx.createLinearGradient(w, 0, w * 0.35, h * 0.6)
    beam.addColorStop(0, dark ? 'rgba(170,195,240,0.10)' : 'rgba(255,255,255,0.55)')
    beam.addColorStop(0.5, dark ? 'rgba(150,175,220,0.03)' : 'rgba(255,255,255,0.12)')
    beam.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(w * 0.62, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.55); ctx.lineTo(w * 0.34, h * 0.62); ctx.closePath()
    ctx.fill()
    ctx.restore()
    const wash = ctx.createRadialGradient(w * 0.3, h * 0.14, 10, w * 0.3, h * 0.14, Math.max(w, h) * 0.8)
    wash.addColorStop(0, dark ? 'rgba(190,212,255,0.10)' : 'rgba(255,255,255,0.72)')
    wash.addColorStop(0.45, dark ? 'rgba(140,170,230,0.03)' : 'rgba(255,255,255,0.16)')
    wash.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)
  }
  // Studio floor / bench plane: a lit desk surface with a horizon lip and an ambient-occlusion band
  const floor = h * 0.80
  const fg = ctx.createLinearGradient(0, floor, 0, h)
  if (dark) {
    fg.addColorStop(0, 'rgba(58,68,86,0.55)')
    fg.addColorStop(0.25, 'rgba(28,33,43,0.5)')
    fg.addColorStop(1, 'rgba(8,10,14,0.7)')
  } else {
    fg.addColorStop(0, 'rgba(210,220,234,0.72)')
    fg.addColorStop(0.25, 'rgba(223,231,242,0.55)')
    fg.addColorStop(1, 'rgba(196,208,224,0.7)')
  }
  ctx.fillStyle = fg
  ctx.fillRect(0, floor, w, h - floor)
  // horizon: AO above, a thin lit lip below
  const ao = ctx.createLinearGradient(0, floor - Math.min(40, floor * 0.2), 0, floor)
  ao.addColorStop(0, 'rgba(0,0,0,0)')
  ao.addColorStop(1, dark ? 'rgba(0,0,0,0.4)' : 'rgba(36,52,78,0.16)')
  ctx.fillStyle = ao
  ctx.fillRect(0, floor - Math.min(40, floor * 0.2), w, Math.min(40, floor * 0.2))
  const lip = ctx.createLinearGradient(0, floor, 0, floor + 10)
  lip.addColorStop(0, dark ? 'rgba(210,228,255,0.16)' : 'rgba(255,255,255,0.85)')
  lip.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = lip
  ctx.fillRect(0, floor, w, Math.min(10, h - floor))
  // Faint table grain on the floor at full detail
  if (quality >= 2 && h - floor > 30) {
    ctx.save()
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.025)' : 'rgba(50,70,100,0.035)'
    ctx.lineWidth = 1
    for (let y = floor + 22; y < h; y += 14) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke() }
    ctx.restore()
  }
  // Fine paper grain: the big gradients no longer read as flat vector fills
  if (quality >= 2) {
    try {
      ctx.save()
      ctx.globalAlpha = dark ? 0.05 : 0.045
      const s = 11
      for (let y = 0; y < h; y += s) {
        ctx.fillStyle = (y / s) % 2 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)'
        ctx.fillRect(0, y, w, 1)
      }
      ctx.restore()
    } catch { /* optional */ }
  }
}

/** Soft contact shadow along the lowest horizontal edge of a static shape. */
function staticShadow(ctx: CanvasRenderingContext2D, verts: Array<[number, number]>, depth: number) {
  if (!verts.length) return
  let minX = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of verts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
  const g = ctx.createLinearGradient(0, maxY, 0, maxY + depth * 2.2)
  g.addColorStop(0, 'rgba(15,23,42,0.20)')
  g.addColorStop(1, 'rgba(15,23,42,0)')
  ctx.fillStyle = g
  ctx.fillRect(minX, maxY, maxX - minX, depth * 2.2)
}

/**
 * Static bodies (inclines, floors, platforms): extruded volume with a lit top face, a darker side
 * face, a fine material grain and a soft cast shadow.
 */
export function paintStaticBody(ctx: CanvasRenderingContext2D, cam: Camera, b: BodyModel, pose: Pose, P: Palette, quality: Quality) {
  if (!hasGradients(ctx)) return
  const base = P.staticFill
  const depth = Math.max(4, Math.min(16, cam.ppm * 0.11))
  if (b.shape.kind === 'polygon') {
    const v = screenVerts(cam, pose, b.shape.verts)
    if (v.length < 3) return
    staticShadow(ctx, v, depth)
    // Extruded side faces: extrude every edge downward, then paint the top face over them;
    // only the lower silhouette remains visible, whatever the polygon's winding.
    for (let i = 0; i < v.length; i++) {
      const [x0, y0] = v[i], [x1, y1] = v[(i + 1) % v.length]
      ctx.beginPath()
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 + depth); ctx.lineTo(x0, y0 + depth); ctx.closePath()
      const side = ctx.createLinearGradient(0, Math.min(y0, y1), 0, Math.max(y0, y1) + depth)
      side.addColorStop(0, shade(base, -0.2))
      side.addColorStop(0.55, shade(base, -0.34))
      side.addColorStop(1, shade(base, -0.52))
      ctx.fillStyle = side
      ctx.fill()
    }
    // Top face: directional gradient across the bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const [x, y] of v) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
    ctx.beginPath()
    v.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.closePath()
    const top = ctx.createLinearGradient(minX, minY, maxX, maxY)
    top.addColorStop(0, shade(base, 0.52))
    top.addColorStop(0.4, shade(base, 0.12))
    top.addColorStop(0.78, shade(base, -0.10))
    top.addColorStop(1, shade(base, -0.26))
    ctx.fillStyle = top
    ctx.fill()
    // A soft key-light pool on the lit half of the face
    if (quality > 0) {
      const pool = ctx.createRadialGradient(minX + (maxX - minX) * 0.28, minY + (maxY - minY) * 0.22, 4, minX + (maxX - minX) * 0.28, minY + (maxY - minY) * 0.22, Math.hypot(maxX - minX, maxY - minY) * 0.62)
      if (pool && typeof pool.addColorStop === 'function') {
        pool.addColorStop(0, 'rgba(255,255,255,0.20)')
        pool.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = pool
        ctx.fill()
      }
    }
    // Fine brushed grain aligned to the longest edge, clipped to the top face (26.66: full tier only —
    // the face of an incline covers most of a phone canvas and the clipped stroke loop is not cheap)
    if (quality >= 2 && maxX - minX > 20 && maxY - minY > 12) {
      let ax = 1, ay = 0, best = -1
      for (let i = 0; i < v.length; i++) {
        const [x0, y0] = v[i], [x1, y1] = v[(i + 1) % v.length]
        const len = Math.hypot(x1 - x0, y1 - y0)
        if (len > best) { best = len; ax = (x1 - x0) / len; ay = (y1 - y0) / len }
      }
      ctx.save()
      ctx.clip()
      ctx.strokeStyle = shade(P.staticStroke, 0.2, 0.075)
      ctx.lineWidth = 1
      const step = quality === 2 ? 7 : 13
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, diag = Math.hypot(maxX - minX, maxY - minY)
      for (let d = -diag; d <= diag; d += step) {
        const px = cx - ay * d, py = cy + ax * d
        ctx.beginPath(); ctx.moveTo(px - ax * diag, py - ay * diag); ctx.lineTo(px + ax * diag, py + ay * diag); ctx.stroke()
      }
      ctx.restore()
    }
    ctx.strokeStyle = shade(P.staticStroke, 0.02, 0.82)
    ctx.lineWidth = lw(1.25)
    ctx.stroke()
    // Bevel glint only on the light-facing edges of the actual silhouette
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = 'rgba(255,255,255,0.42)'
    ctx.lineWidth = Math.max(1.2, lw(1.6))
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
    for (let i = 0; i < v.length; i++) {
      const [x0, y0] = v[i], [x1, y1] = v[(i + 1) % v.length]
      const mx = (x0 + x1) / 2 - cx, my = (y0 + y1) / 2 - cy
      if (mx * -0.62 + my * -0.78 > 0.05) {
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
      }
    }
    ctx.restore()
    return
  }
  if (b.shape.kind === 'circle') {
    const [sx, sy] = toScreen(cam, pose.x, pose.y)
    const r = Math.max(3, b.shape.radius * cam.ppm)
    ctx.save()
    ctx.fillStyle = 'rgba(15,23,42,0.14)'
    ctx.beginPath(); ctx.ellipse(sx + depth * 0.4, sy + depth * 1.1, r * 1.02, r * 0.72, 0, 0, Math.PI * 2); ctx.fill()
    const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.05, sx, sy, r * 1.05)
    g.addColorStop(0, shade(base, 0.36))
    g.addColorStop(0.55, base)
    g.addColorStop(1, shade(base, -0.28))
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = shade(P.staticStroke, 0.05, 0.8)
    ctx.lineWidth = lw(1.2)
    ctx.stroke()
    ctx.restore()
  }
}

/**
 * Dynamic body: a lit, shaded, textured object with a real specular highlight and a Fresnel rim.
 * Rotation visibly turns the surface marking so rolling and tumbling read instantly.
 */
export function paintDynamicBody(ctx: CanvasRenderingContext2D, cam: Camera, b: BodyModel, pose: Pose, squash: number, quality: Quality) {
  if (!hasGradients(ctx)) return
  const col = b.def.color
  const restitution = b.def.material.restitution
  const glossy = restitution > 0.45
  const rubbery = restitution > 0.6 && b.def.material.muS > 0.5

  if (b.shape.kind === 'circle') {
    const [sx, sy] = toScreen(cam, pose.x, pose.y)
    const r = Math.max(4, b.shape.radius * cam.ppm)
    ctx.save()
    // Core body: strong directional light plus shadowed far side
    const g = ctx.createRadialGradient(sx - r * 0.38, sy - r * 0.44, r * 0.03, sx + r * 0.12, sy + r * 0.14, r * 1.22)
    g.addColorStop(0, shade(col, rubbery ? 0.42 : 0.62))
    g.addColorStop(0.28, shade(col, rubbery ? 0.16 : 0.30))
    g.addColorStop(0.62, shade(col, -0.04))
    g.addColorStop(0.88, shade(col, rubbery ? -0.30 : -0.42))
    g.addColorStop(1, shade(col, rubbery ? -0.45 : -0.58))
    ctx.fillStyle = g
    ctx.fill()
    ctx.save()
    ctx.clip()
    // Rotating surface bands: a clear visual cue of rolling without changing geometry
    if (r > 9 && quality > 0) {
      ctx.save()
      ctx.translate(sx, sy)
      ctx.rotate(-pose.th)
      ctx.strokeStyle = 'rgba(255,255,255,0.26)'
      ctx.lineWidth = Math.max(1.2, r * 0.07)
      ctx.beginPath(); ctx.arc(0, 0, r * 0.68, -0.5, 0.6); ctx.stroke()
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'
      ctx.beginPath(); ctx.arc(0, 0, r * 0.44, 2.1, 3.3); ctx.stroke()
      // A speck on the rim that travels with the ball
      ctx.fillStyle = 'rgba(255,255,255,0.72)'
      ctx.beginPath(); ctx.arc(r * 0.78, 0, Math.max(1.4, r * 0.075), 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
    // Bottom bounce light from the surface
    const bounce = ctx.createLinearGradient(sx, sy + r * 0.25, sx, sy + r)
    bounce.addColorStop(0, 'rgba(255,255,255,0)')
    bounce.addColorStop(1, 'rgba(255,255,255,0.22)')
    ctx.fillStyle = bounce
    ctx.fillRect(sx - r, sy, r * 2, r)
    ctx.restore()
    // Fresnel rim: bright upper-left, soft cool rim lower-right
    ctx.lineWidth = Math.max(1, lw(1.2))
    ctx.strokeStyle = 'rgba(255,255,255,0.62)'
    ctx.beginPath(); ctx.arc(sx, sy, r - lw(0.8), Math.PI * 0.78, Math.PI * 1.62); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'
    ctx.beginPath(); ctx.arc(sx, sy, r - lw(0.8), Math.PI * 0.05, Math.PI * 0.46); ctx.stroke()
    // Specular highlight
    const hl = ctx.createRadialGradient(sx - r * 0.36, sy - r * 0.42, 0, sx - r * 0.36, sy - r * 0.42, r * (glossy ? 0.34 : 0.42))
    hl.addColorStop(0, glossy ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.62)')
    hl.addColorStop(0.45, glossy ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.14)')
    hl.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = hl
    ctx.beginPath(); ctx.arc(sx - r * 0.36, sy - r * 0.42, r * (glossy ? 0.34 : 0.42), 0, Math.PI * 2); ctx.fill()
    // Contact flash on impact
    if (squash > 0.04) {
      ctx.globalAlpha = Math.min(0.55, squash * 0.65)
      ctx.strokeStyle = 'rgba(255,250,225,0.95)'
      ctx.lineWidth = lw(1.8)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.restore()
    return
  }

  // Polygon / compound: lit bevel faces along each edge, directional body gradient, rotating grain
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const loops: Array<Array<[number, number]>> = []
  if (b.shape.kind === 'polygon') loops.push(screenVerts(cam, pose, b.shape.verts))
  else {
    for (const part of b.shape.outline) {
      if (part.kind === 'circle') {
        const wx = pose.x + pose.c * part.center.x - pose.s * part.center.y
        const wy = pose.y + pose.s * part.center.x + pose.c * part.center.y
        const [cx, cy] = toScreen(cam, wx, wy), r = part.radius * cam.ppm
        const pts: Array<[number, number]> = []
        for (let i = 0; i < 16; i++) pts.push([cx + Math.cos(i * Math.PI / 8) * r, cy + Math.sin(i * Math.PI / 8) * r])
        loops.push(pts)
      } else loops.push(screenVerts(cam, pose, part.verts))
    }
  }
  for (const pts of loops) for (const [x, y] of pts) {
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
  }
  if (!loops.length) return
  ctx.save()
  bodyPath(ctx, cam, b, pose)
  const grad = ctx.createLinearGradient(minX, minY, maxX, maxY)
  grad.addColorStop(0, shade(col, glossy ? 0.50 : 0.34))
  grad.addColorStop(0.35, shade(col, 0.14))
  grad.addColorStop(0.72, shade(col, -0.08))
  grad.addColorStop(1, shade(col, -0.32))
  ctx.fillStyle = grad
  ctx.fill()
  ctx.save()
  ctx.clip()
  // Per-edge bevel lighting: each edge is lit by the key light according to its outward normal
  const bevel = Math.max(3, Math.min(12, (maxX - minX + maxY - minY) * 0.045))
  const bcx = (minX + maxX) / 2, bcy = (minY + maxY) / 2
  for (const pts of loops) {
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy)
      if (len < 1) continue
      // Direction from the edge midpoint towards the body's interior, independent of winding
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2
      const ix = bcx - mx, iy = bcy - my, ilen = Math.hypot(ix, iy) || 1
      const ux = ix / ilen, uy = iy / ilen
      const lit = ux * 0.62 + uy * 0.78 // inward from an upper-left edge is darkened; outward is lit
      const alpha = Math.min(0.5, Math.abs(lit) * 0.42)
      const g = ctx.createLinearGradient(mx, my, mx + ux * bevel, my + uy * bevel)
      const c = lit < 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.15})`
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.strokeStyle = g
      ctx.lineWidth = bevel * 1.3
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
    }
  }
  // Rotating surface grain inside the block
  if (quality > 0 && maxX - minX > 14 && maxY - minY > 14) {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-pose.th)
    const span = Math.hypot(maxX - minX, maxY - minY)
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'
    ctx.lineWidth = 1
    const step = quality === 2 ? 8 : 14
    for (let y = -span; y <= span; y += step) {
      ctx.beginPath(); ctx.moveTo(-span, y); ctx.lineTo(span, y); ctx.stroke()
    }
    ctx.restore()
  }
  ctx.restore()
  // Crisp rim: highlight on the light-facing side, dark edge elsewhere
  ctx.strokeStyle = 'rgba(0,0,0,0.36)'
  ctx.lineWidth = lw(1.1)
  ctx.stroke()
  ctx.save()
  ctx.clip()
  ctx.strokeStyle = 'rgba(255,255,255,0.52)'
  ctx.lineWidth = Math.max(1.2, lw(1.6))
  ctx.beginPath(); ctx.moveTo(minX, minY); ctx.lineTo(maxX, minY); ctx.lineTo(minX, maxY); ctx.stroke()
  ctx.restore()
  if (squash > 0.04) {
    ctx.globalAlpha = Math.min(0.55, squash * 0.65)
    ctx.strokeStyle = 'rgba(255,250,225,0.95)'
    ctx.lineWidth = lw(1.8)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.restore()
}
