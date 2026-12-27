/**
 * Sensory feedback and adaptive canvas quality (26.66):
 * - a phone steps its backing resolution and decorative detail down only when frames really run long, and recovers
 *   when the device has headroom; desktop rendering stays untouched;
 * - graded haptics and short sounds follow real events, throttle per kind, and honour the user's switches;
 * - playback feedback picks the strongest impact (or a break) in the crossed time window;
 * - the liquid surface ripples only when the core reports a real disturbance (boiling, pouring, stirring, gas).
 */
import { describe, expect, it, vi } from 'vitest'
import { AdaptiveQuality } from '../../src/platform/adaptiveQuality'
import { FeedbackEngine, PROFILES, hapticOf } from '../../src/platform/feedback'
import { settings } from '../../src/app/settings'
import { feedbackForEvents } from '../../src/app/store'
import { drawLiquid } from '../../src/render/chem/liquid'
import { shapeOf } from '../../src/chem/apparatus'
import { chemPalette } from '../../src/render/chem/palette'
import type { Recording } from '../../src/engine/recording'
import type { SimEvent } from '../../src/engine/types'

describe('adaptive quality', () => {
  it('never steps down on desktop', () => {
    const q = new AdaptiveQuality(false)
    for (let i = 0; i < 200; i++) q.sample(35)
    expect(q.tier).toBe(2)
    expect(q.detail).toBe(1)
    expect(q.dpr(3)).toBe(3)
  })

  it('steps down under sustained slow frames and recovers with headroom', () => {
    const q = new AdaptiveQuality(true)
    for (let i = 0; i < 20; i++) q.sample(30)
    expect(q.tier).toBe(1)
    expect(q.dpr(2)).toBe(1.5)
    for (let i = 0; i < 20; i++) q.sample(30)
    expect(q.tier).toBe(0)
    expect(q.dpr(2)).toBe(1)
    for (let i = 0; i < 400; i++) q.sample(8)
    expect(q.tier).toBe(2)
  })

  it('ignores a background pause and keeps the chosen tier on reset', () => {
    const q = new AdaptiveQuality(true)
    q.sample(1000)
    expect(q.tier).toBe(2)
    for (let i = 0; i < 20; i++) q.sample(30)
    expect(q.tier).toBe(1)
    // Returning to the page clears the slow-frame history, but does not instantly raise resolution on a slow phone.
    q.reset()
    expect(q.tier).toBe(1)
    expect(q.dpr(2)).toBe(1.5)
  })
})

describe('graded feedback', () => {
  it('scales duration and amplitude with intensity', () => {
    const soft = hapticOf('impact', 0.2)
    const hard = hapticOf('impact', 1)
    expect(hard.ms).toBeGreaterThan(soft.ms)
    expect(hard.amp).toBeGreaterThan(soft.amp)
    expect(hard.amp).toBe(PROFILES.impact.amp)
    expect(hapticOf('explosion', 1).amp).toBe(255)
  })

  it('throttles per kind and honours the switches', () => {
    const engine = new FeedbackEngine()
    const vibrate = vi.spyOn(engine, 'vibrate').mockImplementation(() => {})
    const saved = { haptics: settings.effects.haptics, sound: settings.effects.sound }
    settings.effects.haptics = true
    settings.effects.sound = false
    engine.fire('impact', 1, 1000)
    engine.fire('impact', 1, 1000 + PROFILES.impact.gap - 1)
    expect(vibrate).toHaveBeenCalledTimes(1)
    engine.fire('impact', 1, 1000 + PROFILES.impact.gap + 1)
    expect(vibrate).toHaveBeenCalledTimes(2)
    settings.effects.haptics = false
    engine.fire('explosion', 1, 3000)
    expect(vibrate).toHaveBeenCalledTimes(2)
    settings.effects.haptics = saved.haptics
    settings.effects.sound = saved.sound
    vibrate.mockRestore()
  })
})

describe('playback feedback from real events', () => {
  const ev = (t: number, loss: number, type?: SimEvent['changes'][number]['type']): SimEvent => ({
    index: 0, t, triggers: [], segment: 0, at: null,
    changes: type ? [{ type, subject: 'a|b', bodies: [] }] : [],
    impact: loss > 0 ? { loss, energyBefore: 1, energyAfter: 1 - loss, points: [] } : null
  })
  const rec = (events: SimEvent[]) => ({ events }) as unknown as Recording

  it('picks the strongest impact in the crossed window, never outside it', async () => {
    const fire = vi.fn()
    const r = rec([ev(0.5, 0.01), ev(1.0, 0.8), ev(1.4, 0.02)])
    // stub the shared engine's fire through the module under test via a temporary spy on prototype
    const spy = vi.spyOn((await import('../../src/platform/feedback')).feedback, 'fire').mockImplementation(fire)
    feedbackForEvents(r, 0.9, 1.1)
    expect(fire).toHaveBeenCalledTimes(1)
    expect(fire.mock.calls[0][0]).toBe('impact')
    expect(fire.mock.calls[0][1]).toBeGreaterThan(0.8)
    feedbackForEvents(r, 1.5, 1.8)
    expect(fire).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('reports a rope break as a crack', async () => {
    const fire = vi.fn()
    const spy = vi.spyOn((await import('../../src/platform/feedback')).feedback, 'fire').mockImplementation(fire)
    feedbackForEvents(rec([ev(1.0, 0, 'break')]), 0.9, 1.1)
    expect(fire).toHaveBeenCalledWith('crack', 1)
    spy.mockRestore()
  })
})

describe('liquid surface motion', () => {
  const recorder = () => {
    const pts: string[] = []
    const target: Record<string, unknown> = {}
    const ctx = new Proxy(target, {
      get: (_, k) => (typeof k === 'string' ? (...args: unknown[]) => {
        if (k === 'lineTo' || k === 'moveTo') pts.push(`${k}:${(args[0] as number).toFixed(2)},${(args[1] as number).toFixed(2)}`)
      } : undefined),
      set: () => true
    })
    return { ctx: ctx as unknown as CanvasRenderingContext2D, pts }
  }

  it('stays level without agitation and ripples with it', () => {
    const shape = shapeOf('beaker', 250)
    const f = { cx: 100, base: 200, ppc: 14 }
    const still = recorder()
    const P = chemPalette()
    drawLiquid(still.ctx, P, shape, f, 100, { agitation: 0, time: 2 })
    const calm = recorder()
    drawLiquid(calm.ctx, P, shape, f, 100)
    expect(still.pts.join(';')).toBe(calm.pts.join(';'))
    const wave = recorder()
    drawLiquid(wave.ctx, P, shape, f, 100, { agitation: 0.8, time: 0.37 })
    const ys = wave.pts.filter(p => p.startsWith('lineTo')).map(p => Number(p.split(',')[1]))
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1)
  })
})
