import { Platform } from 'react-native'
import { AndroidHaptics, ImpactFeedbackStyle, impactAsync, performAndroidHapticsAsync, selectionAsync } from 'expo-haptics'

/** One mark of a dial. */
export function tick(): void {
  if (Platform.OS === 'android') performAndroidHapticsAsync(AndroidHaptics.Segment_Tick).catch(() => {})
  else selectionAsync().catch(() => {})
}

/** A recording starts or ends, or focus locks. */
export function thud(): void {
  if (Platform.OS === 'android') performAndroidHapticsAsync(AndroidHaptics.Confirm).catch(() => {})
  else impactAsync(ImpactFeedbackStyle.Medium).catch(() => {})
}
