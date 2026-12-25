import { Pressable, StyleSheet, Text } from 'react-native'
import { Glass, MAX_SCALE } from '../ui'
import { colors } from '../theme'
import { activeStop, type Lenses, zoomLabel } from './zoom'

type Props = { lenses: Lenses; zoom: number; onPick(zoom: number): void }

export function LensPicker({ lenses, zoom, onPick }: Props) {
  const active = activeStop(zoom, lenses.stops)
  return (
    <Glass clear style={styles.row}>
      {lenses.stops.map((stop) => {
        const selected = stop === active
        const label = zoomLabel(selected ? zoom : stop, lenses.base)
        return (
          <Pressable
            key={stop}
            accessibilityRole="button"
            accessibilityLabel={`Zoom ${label} times`}
            accessibilityState={{ selected }}
            onPress={() => onPick(stop)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.lens, selected && styles.selected]}
          >
            <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.label, selected && styles.selectedLabel]}>
              {label}
              {selected ? '×' : ''}
            </Text>
          </Pressable>
        )
      })}
    </Glass>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 22, padding: 4, gap: 4 },
  lens: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: 'rgba(0,0,0,0.4)' },
  label: { color: colors.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  selectedLabel: { color: colors.active },
})
