export type Lenses = {
  /** The raw zoom value that people know as 1×. */
  base: number
  min: number
  max: number
  /** Raw zoom values worth a button. */
  stops: number[]
}

type ZoomDevice = {
  minZoom: number
  maxZoom: number
  zoomLensSwitchFactors: number[]
  physicalDevices: { type: string }[]
}

/** People rarely want more, and digital zoom looks poor beyond it. */
const MAX_DISPLAYED = 15

/**
 * iPhones count from the widest lens, so 1 can mean "0.5×". Android phones
 * count from the main lens, so the wide lens is below 1.
 */
export function lensesOf(device: ZoomDevice): Lenses {
  const switches = [...device.zoomLensSwitchFactors].sort((a, b) => a - b)
  const wideFirst = device.minZoom >= 1 && device.physicalDevices.some((d) => d.type === 'ultra-wide-angle')
  const base = wideFirst ? (switches[0] ?? 1) : 1
  const min = device.minZoom
  const max = Math.max(min, Math.min(device.maxZoom, MAX_DISPLAYED * base))
  const candidates = [min, base, base * 2, ...switches].filter((z) => z >= min && z <= max)
  const stops = [...new Set(candidates.map((z) => Math.round(z * 100) / 100))].sort((a, b) => a - b)
  return { base, min, max, stops }
}

export function clampZoom(zoom: number, lenses: Lenses): number {
  return Math.min(lenses.max, Math.max(lenses.min, zoom))
}

/** The stop whose button should show the current zoom. */
export function activeStop(zoom: number, stops: number[]): number {
  return stops.findLast((stop) => stop <= zoom + 0.01) ?? stops[0] ?? zoom
}

/** ".5", "1", "1.4": as short as in Apple's Camera. */
export function zoomLabel(zoom: number, base: number): string {
  const shown = Math.round((zoom / base) * 10) / 10
  return shown < 1 ? shown.toFixed(1).replace(/^0/, '') : String(shown)
}
