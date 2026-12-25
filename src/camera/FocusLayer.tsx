import { useEffect, useMemo, useRef } from 'react'
import { Animated, type GestureResponderEvent, PanResponder, StyleSheet, View } from 'react-native'
import { reduceMotion } from '../motion'
import { colors } from '../theme'
import { Icon, icons } from '../ui'

export type Focus = { x: number; y: number; locked: boolean; /** Changes with every new tap. */ id: number }

type Props = {
  focus: Focus | null
  /** Extra brightness from the sun slider, from -1 to 1 of its range. */
  sun: number
  width: number
  onFocus(x: number, y: number): void
  onLock(x: number, y: number): void
  onSunStart(): void
  /** Upward finger travel in points since the drag began. */
  onSun(distance: number): void
  onPinchStart(): void
  onPinch(scale: number): void
}

const BOX = 78
const TRACK = 130
const HOLD_MS = 550
const SLOP = 10

/**
 * The gestures of Apple's Camera: tap to focus, hold to lock, then drag up or
 * down to change the brightness, and pinch to zoom.
 */
export function FocusLayer(props: Props) {
  const latest = useRef(props)
  latest.current = props
  const appear = useRef(new Animated.Value(0)).current
  const { focus, sun, width } = props

  useEffect(() => {
    if (focus == null) return
    appear.setValue(reduceMotion() ? 1 : 0)
    if (reduceMotion()) return
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 4 }).start()
  }, [appear, focus?.id])

  const responder = useMemo(() => {
    let mode: 'touch' | 'sun' | 'pinch' | 'done' = 'done'
    let hold: ReturnType<typeof setTimeout> | undefined
    let start = { x: 0, y: 0 }
    let spread = 0

    const distance = (event: GestureResponderEvent) => {
      const [a, b] = event.nativeEvent.touches
      return a != null && b != null ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0
    }

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        mode = 'touch'
        start = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }
        clearTimeout(hold)
        hold = setTimeout(() => {
          if (mode !== 'touch') return
          mode = 'done'
          latest.current.onLock(start.x, start.y)
        }, HOLD_MS)
      },
      onPanResponderMove: (event, gesture) => {
        const apart = distance(event)
        if (apart > 0) {
          if (mode !== 'pinch') {
            mode = 'pinch'
            clearTimeout(hold)
            spread = apart
            latest.current.onPinchStart()
          }
          latest.current.onPinch(apart / spread)
          return
        }
        if (mode === 'touch' && Math.hypot(gesture.dx, gesture.dy) > SLOP) {
          clearTimeout(hold)
          mode = latest.current.focus != null && Math.abs(gesture.dy) > Math.abs(gesture.dx) ? 'sun' : 'done'
          if (mode === 'sun') latest.current.onSunStart()
        }
        if (mode === 'sun') latest.current.onSun(-gesture.dy)
      },
      // Runs for every lifted finger. A finger that returns starts a new pinch.
      onPanResponderEnd: () => {
        if (mode === 'pinch') mode = 'done'
      },
      onPanResponderRelease: () => {
        clearTimeout(hold)
        if (mode === 'touch') latest.current.onFocus(start.x, start.y)
        mode = 'done'
      },
      onPanResponderTerminate: () => {
        clearTimeout(hold)
        mode = 'done'
      },
    })
  }, [])

  // Keep the sun on screen when the square is near the right edge.
  const sunSide = focus != null && focus.x + BOX / 2 + 40 > width ? { right: BOX + 8 } : { left: BOX + 8 }
  return (
    <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
      {focus != null && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.box,
            { left: focus.x - BOX / 2, top: focus.y - BOX / 2 },
            { transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [1.5, 1] }) }] },
          ]}
        >
          <View style={[styles.notch, styles.top]} />
          <View style={[styles.notch, styles.bottom]} />
          <View style={[styles.sideNotch, styles.left]} />
          <View style={[styles.sideNotch, styles.right]} />
          <View style={[styles.track, sunSide]}>
            <View style={styles.line} />
            <View style={[styles.sun, { top: ((1 - sun) / 2) * TRACK - 12 }]}>
              <Icon name={icons.sun} size={24} color={colors.active} />
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { position: 'absolute', width: BOX, height: BOX, borderWidth: 1.5, borderColor: colors.active },
  notch: { position: 'absolute', left: BOX / 2 - 2, width: 1.5, height: 6, backgroundColor: colors.active },
  sideNotch: { position: 'absolute', top: BOX / 2 - 2, width: 6, height: 1.5, backgroundColor: colors.active },
  top: { top: 0 },
  bottom: { bottom: 0 },
  left: { left: 0 },
  right: { right: 0 },
  track: { position: 'absolute', top: (BOX - TRACK) / 2, width: 24, height: TRACK, alignItems: 'center' },
  line: { width: 1, height: TRACK, backgroundColor: 'rgba(255,214,10,0.45)' },
  sun: { position: 'absolute' },
})
