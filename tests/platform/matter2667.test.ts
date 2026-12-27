/**
 * Matter and fire as volumes (26.67):
 * - gas densities come from molar mass (Cl₂/NO₂ sink, NH₃/H₂ rise);
 * - a gas in a vessel fills the head space from the bottom when it is heavier than air and from the top when lighter;
 * - the flame renderer is a pure function of time (same time → same drawing), and draws a volume with a blue base
 *   only for a real flame, not for a colourless canvas stub failure.
 */
import { describe, expect, it } from 'vitest'
import { molarMass, relativeDensity, mixtureDensity, drawGasVolume } from '../../src/render/chem/gas'
import { drawFlame, drawPuff, parseCss, mixRgb } from '../../src/render/chem/fire'
import { chemPalette } from '../../src/render/chem/palette'

function recorder() {
  const calls: Array<[string, ...unknown[]]> = []
  const grad = { addColorStop: (...a: unknown[]) => calls.push(['stop', ...a]) }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, k) => (typeof k === 'string' ? (...args: unknown[]) => {
      calls.push([k, ...args])
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return grad
      return undefined
    } : undefined),
    set: () => true
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

describe('gas density from the species', () => {
  it('reads molar masses of molecular formulas', () => {
    expect(molarMass('Cl2(g)')!).toBeCloseTo(70.9, 1)
    expect(molarMass('NO2')!).toBeCloseTo(46.0, 1)
    expect(molarMass('CO2(g)')!).toBeCloseTo(44.0, 1)
    expect(molarMass('NH3(g)')!).toBeCloseTo(17.0, 1)
    expect(molarMass('H2(g)')!).toBeCloseTo(2.0, 1)
    expect(molarMass('nonsense')).toBeNull()
  })

  it('orders gases around air and mixes them by amount', () => {
    expect(relativeDensity('Cl2(g)')).toBeGreaterThan(2)
    expect(relativeDensity('NO2(g)')).toBeGreaterThan(1.5)
    expect(relativeDensity('CO2(g)')).toBeGreaterThan(1.4)
    expect(relativeDensity('NH3(g)')).toBeLessThan(0.8)
    expect(relativeDensity('H2(g)')).toBeLessThan(0.2)
    expect(relativeDensity(null)).toBe(1)
    const mix = mixtureDensity([{ id: 'H2(g)', n: 1 }, { id: 'Cl2(g)', n: 1 }])
    expect(mix).toBeCloseTo((relativeDensity('H2(g)') + relativeDensity('Cl2(g)')) / 2, 6)
  })
})

describe('gas volume in a vessel', () => {
  const base = { x0: 10, x1: 110, yTop: 20, yBottom: 220, time: 1.3, calm: false, q: 2 as const }
  const rects = (calls: Array<[string, ...unknown[]]>) => calls.filter(c => c[0] === 'fillRect').map(c => ({ x: c[1] as number, y: c[2] as number, w: c[3] as number, h: c[4] as number }))

  it('fills a heavy gas from the bottom and a light gas from the top', () => {
    const heavy = recorder()
    drawGasVolume(heavy.ctx, chemPalette(), { ...base, colour: [160, 80, 40], heavy: 0.59, fill: 0.5 })
    const hr = rects(heavy.calls)
    expect(hr[0]).toMatchObject({ x: 10, y: 120, w: 100, h: 100 })
    const light = recorder()
    drawGasVolume(light.ctx, chemPalette(), { ...base, colour: [120, 180, 120], heavy: -0.42, fill: 0.5 })
    const lr = rects(light.calls)
    expect(lr[0]).toMatchObject({ x: 10, y: 20, w: 100, h: 100 })
  })

  it('draws nothing for an empty head space or a degenerate box', () => {
    const empty = recorder()
    drawGasVolume(empty.ctx, chemPalette(), { ...base, colour: [160, 80, 40], heavy: 0.5, fill: 0 })
    expect(empty.calls.length).toBe(0)
    const tiny = recorder()
    drawGasVolume(tiny.ctx, chemPalette(), { ...base, x0: 10, x1: 10.5, colour: [160, 80, 40], heavy: 0.5, fill: 0.5 })
    expect(tiny.calls.length).toBe(0)
  })

  it('adds billows and a boundary only while the head space is not fully filled', () => {
    const full = recorder()
    drawGasVolume(full.ctx, chemPalette(), { ...base, colour: [160, 80, 40], heavy: 0.5, fill: 1 })
    const part = recorder()
    drawGasVolume(part.ctx, chemPalette(), { ...base, colour: [160, 80, 40], heavy: 0.5, fill: 0.4 })
    // gradient stops of the soft boundary are only built for a partial fill
    expect(part.calls.filter(c => c[0] === 'stop').length).toBeGreaterThan(full.calls.filter(c => c[0] === 'stop').length)
  })
})

describe('flame as a volumetric plume', () => {
  it('is a pure function of time and changes with it', () => {
    const a = recorder(), b = recorder(), c = recorder()
    const P = chemPalette()
    drawFlame(a.ctx, P, 100, 200, 20, 'soft', false, undefined, 1.234, 2)
    drawFlame(b.ctx, P, 100, 200, 20, 'soft', false, undefined, 1.234, 2)
    drawFlame(c.ctx, P, 100, 200, 20, 'soft', false, undefined, 1.6, 2)
    expect(a.calls.map(c => c[0])).toEqual(b.calls.map(c => c[0]))
    expect(JSON.stringify(a.calls)).toBe(JSON.stringify(b.calls))
    expect(JSON.stringify(a.calls)).not.toBe(JSON.stringify(c.calls))
  })

  it('calm draws a still flame (same at any time)', () => {
    const a = recorder(), b = recorder()
    const P = chemPalette()
    drawFlame(a.ctx, P, 50, 120, 16, 'soft', true, undefined, 0.1, 2)
    drawFlame(b.ctx, P, 50, 120, 16, 'soft', true, undefined, 9.9, 2)
    expect(JSON.stringify(a.calls)).toBe(JSON.stringify(b.calls))
  })

  it('uses the catalogue colour for a flame test and still draws a blast flame without one', () => {
    const tint = recorder(), blast = recorder()
    const P = chemPalette()
    drawFlame(tint.ctx, P, 0, 0, 10, 'soft', false, 'rgba(176, 120, 210, 0.75)', 0.5, 1)
    const stops = tint.calls.filter(c => c[0] === 'stop').map(c => String(c[2]))
    expect(stops.join(' ')).toMatch(/176|175/)
    drawFlame(blast.ctx, P, 0, 0, 10, 'blast', false, undefined, 0.5, 1)
    expect(blast.calls.length).toBeGreaterThan(10)
  })

  it('a soft puff is skipped when invisible and painted when visible', () => {
    const none = recorder(), some = recorder()
    drawPuff(none.ctx, [255, 200, 90], 10, 10, 8, 0)
    expect(none.calls.length).toBe(0)
    drawPuff(some.ctx, [255, 200, 90], 10, 10, 8, 0.4)
    expect(some.calls.length).toBeGreaterThan(0)
  })

  it('parses CSS colours and mixes them', () => {
    expect(parseCss('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30, 0.5])
    expect(parseCss('#ff8000')).toEqual([255, 128, 0, 1])
    expect(parseCss('not a colour')).toBeNull()
    expect(mixRgb([0, 0, 0], [100, 200, 40], 0.5)).toEqual([50, 100, 20])
  })
})
