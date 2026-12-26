import { useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import { colors } from '../theme'

type Props = { recording: boolean; disabled: boolean; onPress(): void }

/** The red disc closes into a square while recording. */
export function RecordButton({ recording, disabled, onPress }: Props) {
  const shape = useRef(new Animated.Value(recording ? 1 : 0)).current

  useEffect(() => {
    Animated.timing(shape, {
      toValue: recording ? 1 : 0,
      duration: 220,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: false,
    }).start()
  }, [recording, shape])

  const size = shape.interpolate({ inputRange: [0, 1], outputRange: [62, 30] })
  const radius = shape.interpolate({ inputRange: [0, 1], outputRange: [31, 7] })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
      disabled={disabled}
      onPress={onPress}
    >
      <View style={[styles.ring, disabled && styles.disabled]}>
        <Animated.View style={[styles.disc, { width: size, height: size, borderRadius: radius }]} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  ring: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  disc: { backgroundColor: colors.record },
  disabled: { opacity: 0.4 },
})
