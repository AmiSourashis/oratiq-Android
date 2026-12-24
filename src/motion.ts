import { AccessibilityInfo } from 'react-native'

let reduced = false
AccessibilityInfo.isReduceMotionEnabled().then((value) => {
  reduced = value
})
AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
  reduced = value
})

/** Whether the person asked their phone for less movement. */
export const reduceMotion = () => reduced
