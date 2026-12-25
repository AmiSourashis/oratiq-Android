import { useRef, useState } from 'react'
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native'
import { tick } from '../haptics'
import { colors } from '../theme'

type Props = {
  label: string
  min: number
  max: number
  step: number
  /** Every nth mark is tall. */
  major: number
  value: number
  format(value: number): string
  onChange(value: number): void
}

const GAP = 11

/** A ruler that slides under a fixed yellow marker, like Apple's camera dials. */
export function Dial({ label, min, max, step, major, value, format, onChange }: Props) {
  const scroll = useRef<ScrollViewInstance>(null)
  const [width, setWidth] = useState(0)
  const count = Math.round((max - min) / step)
  const index = Math.min(count, Math.max(0, Math.round((value - min) / step)))
  // The mark under the marker.
  const shown = useRef(index)
  // Set once. Updating it while the finger moves would pull the ruler back.
  const [initial] = useState({ x: index * GAP, y: 0 })

  const move = (next: number) => {
    const target = Math.min(count, Math.max(0, next))
    if (target === index) return
    shown.current = target
    scroll.current?.scrollTo({ x: target * GAP, animated: false })
    onChange(min + target * step)
  }

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(count, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / GAP)))
    if (next === shown.current) return
    shown.current = next
    tick()
    onChange(min + next * step)
  }

  return (
    <View
      style={styles.dial}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <Text maxFontSizeMultiplier={1.2} style={styles.value}>{format(value)}</Text>
      {width > 0 && (
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentOffset={initial}
          snapToInterval={GAP}
          decelerationRate="fast"
          scrollEventThrottle={16}
          onScroll={onScroll}
          contentContainerStyle={{ paddingHorizontal: width / 2 - GAP / 2 }}
        >
          {Array.from({ length: count + 1 }, (_, i) => (
            <View key={i} style={styles.slot}>
              <View style={[styles.mark, i % major === 0 && styles.majorMark]} />
            </View>
          ))}
        </ScrollView>
      )}
      <View pointerEvents="none" style={styles.marker} />
    </View>
  )
}

const styles = StyleSheet.create({
  dial: { alignSelf: 'stretch', height: 62 },
  value: { color: colors.active, fontSize: 15, fontWeight: '600', textAlign: 'center', height: 24, fontVariant: ['tabular-nums'] },
  slot: { width: GAP, height: 34, alignItems: 'center', justifyContent: 'flex-end' },
  mark: { width: 1.5, height: 12, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.5)' },
  majorMark: { height: 20, backgroundColor: colors.text },
  marker: { position: 'absolute', bottom: 4, left: '50%', marginLeft: -1.25, width: 2.5, height: 30, borderRadius: 2, backgroundColor: colors.active },
})
