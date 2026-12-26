import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { colors } from '../theme'

export function clock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}

/** Mount when recording starts. */
export function Timer() {
  const [startedAt] = useState(Date.now)
  const [now, setNow] = useState(startedAt)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  return (
    <View style={styles.pill} accessibilityRole="timer">
      <Text maxFontSizeMultiplier={1.3} style={styles.time}>{clock((now - startedAt) / 1000)}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: { backgroundColor: colors.record, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  time: { color: colors.text, fontSize: 17, fontWeight: '500', fontVariant: ['tabular-nums'] },
})
