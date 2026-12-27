/**
 * Physical presence and chemical continuum (26.66, full sensory pass):
 * - impacts extracted from the deterministic recording drive elastic ringing, shock rings and debris purely as a
 *   function of time (so seeking and exporting match playback);
 * - the chemistry continuum smooths colour, releases mixing plumes, settles turbidity into a bed, builds convection
 *   and sloshes after a pour, while `calm` snaps straight to the core's values;
 * - haptics carry a waveform envelope and collision sounds take the contact material into account.
 */
import { describe, expect, it } from 'vitest'
import { activeImpacts, bodyResponse, collectImpacts, drawPhysicalOver, drawPhysicalUnder } from '../../src/render/physical'
import { Continuum, drawContinuumInside } from '../../src/chem/continuum'
import { hapticPattern, playSound } from '../../src/platform/feedback'
import type { Recording } from '../../src/engine/recording'
import type { SimEvent } from '../../src/engine/types'
import type { BenchState, VesselState } from '../../src/engine/chem'
import type { System } from '../../src/engine/model'
import { DARK } from '../../src/render/renderer'
import { chemPalette } from '../../src/render/chem/palette'
import { shapeOf } from '../../src/chem/apparatus'

function fakeRecorder() {
  const calls: string[] = []
  const grad = { addColorStop: (...a: unknown[]) => calls.push(`stop:${String(a[0])}`) }
  const ctx = new Proxy({}, {
    get: (_t, k) => (typeof k === 'string' ? () => {
      calls.push(k)
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return grad
      return undefined
    } : undefined),
    set: () => true
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

describe('physical presence from recorded events', () => {
  const impactEvent = (t: number, loss: number, bodies: string[] = ['a']): SimEvent => ({
    index: 1, t, triggers: ['contact'], segment: 0, at: [0.5, 0.2],
    changes: [{ type: 'impact', subject: 'a|b', bodies, impulse: 3, normal: { x: 0, y: 1 }, point: { x: 0.5, y: 0.2 } }],
    impact: { loss, energyBefore: 2, energyAfter: 2 - loss, points: [{ kind: 'contact', pair: 'a|b', rope: -1, friction: 'stick', vnBefore: -2, vnAfter: 0.4, impulse: 3, cx: 0.5, cy: 0.2 }] }
  })
  const rec = (events: SimEvent[]) => ({
    events,
    system: { model: { byId: new Map([['a', { id: 'a' }], ['b', { id: 'b' }]]) } }
  }) as unknown as Recording

  it('extracts impulses and respects the time window', () => {
    const all = collectImpacts(rec([impactEvent(0.4, 0.1), impactEvent(1.0, 0.8)]))
    expect(all.length).toBe(2)
    expect(all[1].strength).toBeGreaterThan(all[0].strength)
    expect(all[1].bodies).toContain('a')
    expect(activeImpacts(all, 0.9).map(p => p.t)).toEqual([0.4])
    expect(activeImpacts(all, 1.05).map(p => p.t)).toEqual([0.4, 1.0])
  })

  it('rings and compresses only the struck body, decaying to rest', () => {
    const all = collectImpacts(rec([impactEvent(1.0, 0.9, ['a'])]))
    const hit = bodyResponse(all, 'a', 1.01)
    const other = bodyResponse(all, 'c', 1.01)
    expect(hit.squash).toBeGreaterThan(0.3)
    expect(other.squash).toBe(0)
    expect(Math.abs(bodyResponse(all, 'a', 1.8).squash)).toBeLessThan(0.01)
  })

  it('paints contact shadows, shock rings and sparks without mutating the state', () => {
    const all = collectImpacts(rec([impactEvent(1.0, 0.8)]))
    const sys = { model: { bodies: [], dynamic: [], byId: new Map() } } as unknown as System
    const view = { poses: [], t: 1.02 }
    const cam = { cx: 0, cy: 0, ppm: 100, width: 400, height: 300 }
    const under = fakeRecorder(), over = fakeRecorder()
    drawPhysicalUnder(under.ctx, cam, sys, view, DARK, all, 1.02, 2)
    drawPhysicalOver(over.ctx, cam, sys, view, DARK, all, 1.02, 2)
    expect(over.calls).toContain('ellipse')
    expect(over.calls).toContain('createRadialGradient')
    expect(under.calls.length).toBeGreaterThan(0)
  })
})

describe('chemical continuum', () => {
  const vessel = (over: Partial<VesselState> = {}): VesselState => ({
    id: 'v1', kind: 'beaker', T: 293.15, volume_mL: 100, capacity_mL: 250, mass_g: 100,
    closed: false, P: 101.3, heater: 0, bath: null, ignited: false, lit: false,
    outlet: null, collect: 'none', gas_mL: 0, solids: [], liquids: [], gas: [], released: [], solutes: [],
    width_cm: 6, ...over
  } as VesselState)
  const bench = (vessels: VesselState[]): BenchState => ({
    time: 0, ambient: { T: 293.15, P: 101.3 }, vessels, circuits: [], log: 0, canUndo: false, canRedo: false
  })
  const tick = (c: Continuum, s: BenchState, n: number, dt = 0.016) => {
    for (let i = 0; i < n; i++) c.update(s, null, dt, false)
  }

  it('diffuses a colour change instead of snapping to it', () => {
    const s = bench([vessel({ colour: [255, 0, 0] })])
    const c = new Continuum()
    c.update(s, null, 0.016, false)
    const before = c.colourOf(s.vessels[0], false)!
    expect(before[0]).toBeCloseTo(255, 0)
    s.vessels[0].colour = [0, 0, 255]
    tick(c, s, 1)
    const mid = c.colourOf(s.vessels[0], false)!
    expect(mid[0]).toBeGreaterThan(20)
    expect(mid[2]).toBeLessThan(230)
    expect(c.cell('v1')!.plumes.length).toBeGreaterThan(0)
    tick(c, s, 120)
    const end = c.colourOf(s.vessels[0], false)!
    expect(end[2]).toBeGreaterThan(250)
  })

  it('settles suspended turbidity into a sediment bed and clears on calm', () => {
    const s = bench([vessel({ solids: [{ id: 'AgCl', form: 'precipitate', n: 0.1, g: 2 }] })])
    const c = new Continuum()
    c.update(s, null, 0.016, false)
    tick(c, s, 60)
    const cell = c.cell('v1')!
    expect(cell.turbidity).toBeGreaterThan(0.1)
    expect(cell.settled).toBeGreaterThan(0)
    c.update(s, null, 0.016, true)
    expect(c.cell('v1')!.turbidity).toBe(0)
    expect(c.cell('v1')!.plumes.length).toBe(0)
  })

  it('builds convection on heating and slosh after a pour', () => {
    const s = bench([vessel({ T: 350, heater: 80, volume_mL: 120 })])
    const c = new Continuum()
    c.update(s, null, 0.016, false)
    tick(c, s, 60)
    expect(c.cell('v1')!.convection).toBeGreaterThan(0.2)
    s.vessels[0].volume_mL = 160
    tick(c, s, 2)
    expect(c.cell('v1')!.slosh).toBeGreaterThan(0.3)
    expect(c.busy()).toBe(true)
  })

  it('paints convection, plumes, turbidity and sediment without touching the core state', () => {
    const c = new Continuum()
    const s = bench([vessel({ colour: [40, 90, 200], T: 360, heater: 100, solids: [{ id: 'AgCl', form: 'precipitate', n: 0.1, g: 2 }] })])
    c.update(s, null, 0.016, false)
    tick(c, s, 30)
    const r = fakeRecorder()
    const shape = shapeOf('beaker', 250)
    drawContinuumInside(r.ctx, chemPalette(), shape, { cx: 100, base: 200, ppc: 14, flip: false }, c.cell('v1')!, 5, 0, 14, 1, 1.2, false)
    expect(r.calls).toContain('ellipse')
    expect(r.calls).toContain('fill')
    expect(s.vessels[0].colour).toEqual([40, 90, 200])
  })
})

describe('graded waveform and material timbre', () => {
  it('produces a rebound envelope for impacts and a flat one for taps', () => {
    const p = hapticPattern('impact', 1)
    expect(p.timings.length).toBeGreaterThan(2)
    expect(p.amplitudes[0]).toBeGreaterThan(p.amplitudes[1])
    expect(p.amplitudes[p.amplitudes.length - 1]).toBe(0)
    expect(hapticPattern('tick', 1).timings.length).toBe(1)
  })

  it('uses different oscillator frequencies for glass, wood and rubber', () => {
    const freq = (material: 'glass' | 'wood' | 'rubber') => {
      const started: number[] = []
      const ctx = {
        currentTime: 0,
        sampleRate: 8000,
        destination: {},
        createGain: () => ({ connect: () => {}, gain: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} } }),
        createOscillator: () => ({ type: 'sine', frequency: { setValueAtTime: (f: number) => started.push(f), exponentialRampToValueAtTime: () => {} }, connect: () => {}, start: () => {}, stop: () => {} }),
        createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
        createBufferSource: () => ({ buffer: null, connect: () => {}, start: () => {} }),
        createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: () => {} })
      } as unknown as AudioContext
      playSound(ctx, 'impact', 1, material)
      return started[0]
    }
    expect(freq('glass')).toBeGreaterThan(freq('wood'))
    expect(freq('wood')).toBeGreaterThan(freq('rubber'))
  })
})
