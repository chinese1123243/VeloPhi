/**
 * Device tilt input (26.66). On the Android app the native accelerometer is low-pass filtered in MainActivity and
 * read through `VeloPhiAndroid.tilt()`; on touch browsers the standard `deviceorientation` event is used. Tilt is
 * an optional input for tilting glassware / nudging a physical scene — it never overrides a direct touch gesture.
 */
import { nativeTilt, setTiltEnabled } from '../app/androidBridge'

export interface TiltReading { gamma: number; beta: number }

/** Clamp a tilt angle to ±45° so a phone held upside down cannot produce absurd values. */
function clampDeg(x: number): number { return Number.isFinite(x) ? Math.max(-45, Math.min(45, x)) : 0 }

export class DeviceTilt {
  private gamma = 0
  private beta = 0
  private active = false
  private webHandler: ((e: DeviceOrientationEvent) => void) | null = null

  /** Start listening; returns true when a tilt source is available. */
  start(): boolean {
    if (this.active) return true
    const native = setTiltEnabled(true)
    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      this.webHandler = (e: DeviceOrientationEvent) => {
        this.gamma = clampDeg(e.gamma ?? 0)
        this.beta = clampDeg((e.beta ?? 0) - 45)
      }
      window.addEventListener('deviceorientation', this.webHandler, { passive: true })
    }
    this.active = true
    return native || this.webHandler !== null
  }

  stop(): void {
    if (this.webHandler && typeof window !== 'undefined') window.removeEventListener('deviceorientation', this.webHandler)
    this.webHandler = null
    setTiltEnabled(false)
    this.active = false
    this.gamma = 0
    this.beta = 0
  }

  /** Sample the current tilt; the native stream takes priority over the web event when present. */
  read(): TiltReading {
    const n = nativeTilt()
    if (n) { this.gamma = clampDeg(n[0]); this.beta = clampDeg(n[1]) }
    return { gamma: this.gamma, beta: this.beta }
  }

  get enabled(): boolean { return this.active }
}

export const deviceTilt = new DeviceTilt()
