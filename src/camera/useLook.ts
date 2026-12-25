import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import type { CameraDevice, CameraRef } from 'react-native-vision-camera'
import { thud } from '../haptics'
import { reduceMotion } from '../motion'
import type { Focus } from './FocusLayer'
import { clampZoom, lensesOf } from './zoom'

/** Exposure in stops, as photographers and Apple's Camera count it. */
export const EXPOSURE_LIMIT = 2
const SUN_LIMIT = 2
const POINTS_PER_STOP = 50

const limit = (value: number, max: number) => Math.min(max, Math.max(-max, value))

/** Android counts in steps whose size differs per phone, and usually spans two stops. */
function toDevice(stops: number, device: CameraDevice): number {
  const value =
    Platform.OS === 'android' ? Math.round((stops / EXPOSURE_LIMIT) * device.maxExposureBias) : stops
  return Math.min(device.maxExposureBias, Math.max(device.minExposureBias, value))
}

/** Focus, brightness and zoom for one camera. They reset when the camera changes. */
export function useLook(camera: RefObject<CameraRef | null>, device: CameraDevice | undefined) {
  const [zoomChoice, setZoomChoice] = useState<number | null>(null)
  const [exposure, setExposureValue] = useState(0)
  // Nothing is sent before this: a camera rejects changes while it starts up.
  const [touched, setTouched] = useState(false)
  const [sun, setSun] = useState(0)
  const [focus, setFocus] = useState<Focus | null>(null)
  const nextId = useRef(0)
  const pinchFrom = useRef(1)
  const sunFrom = useRef(0)
  const frame = useRef(0)

  const lenses = device != null ? lensesOf(device) : null
  const zoom = zoomChoice ?? lenses?.base ?? 1

  const clearFocus = useCallback(() => {
    setFocus(null)
    setSun(0)
  }, [])

  const reset = useCallback(() => {
    cancelAnimationFrame(frame.current)
    setZoomChoice(null)
    // iPhones remember the brightness and focus of each camera, so put them back first.
    if (touched) camera.current?.controller?.setExposureBias(0).catch(() => {})
    if (focus != null) camera.current?.resetFocus().catch(() => {})
    setExposureValue(0)
    setTouched(false)
    clearFocus()
  }, [camera, clearFocus, focus, touched])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const aim = (x: number, y: number, locked: boolean) => {
    if (device == null || !(device.supportsFocusMetering || device.supportsExposureMetering)) return
    setFocus({ x, y, locked, id: nextId.current++ })
    setSun(0)
    if (locked) thud()
    // A newer tap cancels an older one, which is not worth reporting.
    camera.current
      ?.focusTo({ x, y }, { adaptiveness: locked ? 'locked' : 'continuous', autoResetAfter: null })
      .catch(() => {})
  }

  const release = useCallback(() => {
    clearFocus()
    camera.current?.resetFocus().catch(() => {})
  }, [camera, clearFocus])

  // Android never reports that the scene changed, so let a plain tap expire.
  // Keep it once the sun has moved, or the chosen brightness would jump back.
  useEffect(() => {
    if (Platform.OS !== 'android' || focus == null || focus.locked || sun !== 0) return
    const timer = setTimeout(release, 5000)
    return () => clearTimeout(timer)
  }, [focus, sun, release])

  /** Glide to a lens rather than jump, as Apple's Camera does. */
  const glideTo = (target: number) => {
    cancelAnimationFrame(frame.current)
    if (reduceMotion()) {
      setZoomChoice(target)
      return
    }
    const from = zoom
    const startedAt = Date.now()
    const next = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / 260)
      const eased = 1 - (1 - progress) ** 3
      setZoomChoice(from * (target / from) ** eased)
      if (progress < 1) frame.current = requestAnimationFrame(next)
      else setZoomChoice(target)
    }
    next()
  }

  const setExposure = (stops: number) => {
    setTouched(true)
    setExposureValue(stops)
  }

  return {
    lenses,
    zoom,
    exposure,
    setExposure,
    deviceExposure:
      device != null && device.supportsExposureBias && touched ? toDevice(exposure + sun, device) : undefined,
    sun: sun / SUN_LIMIT,
    focus,
    reset,
    release,
    glideTo,
    onFocus: (x: number, y: number) => (focus?.locked ? release() : aim(x, y, false)),
    onLock: (x: number, y: number) => aim(x, y, true),
    onSunStart: () => {
      setTouched(true)
      sunFrom.current = sun
    },
    onSun: (distance: number) => {
      // The square can disappear during a drag, when the scene changes.
      if (focus != null) setSun(limit(sunFrom.current + distance / POINTS_PER_STOP, SUN_LIMIT))
    },
    onPinchStart: () => {
      cancelAnimationFrame(frame.current)
      pinchFrom.current = zoom
    },
    onPinch: (scale: number) => lenses != null && setZoomChoice(clampZoom(pinchFrom.current * scale, lenses)),
  }
}
