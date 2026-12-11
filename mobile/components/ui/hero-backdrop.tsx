import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import { theme } from '@/constants/theme'

const accents = { check: theme.emerald, wallet: theme.purpleText } as const

export function HeroBackdrop({ variant }: { variant: keyof typeof accents }) {
  const accent = accents[variant]
  const glow = `hero-glow-${variant}`

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Svg width="100%" height="100%" viewBox="0 0 360 200" preserveAspectRatio="xMaxYMin slice">
        <Defs>
          <RadialGradient id={glow} cx="94%" cy="9%" rx="68%" ry="83%">
            <Stop offset="0%" stopColor={accent} stopOpacity={0.17} />
            <Stop offset="100%" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="360" height="200" fill={`url(#${glow})`} />
        <Path d="M247 0 V82 H360 M269 0 V60 H360 M291 0 V38 H360" fill="none" stroke={accent} strokeOpacity={0.12} />
        <Circle cx="269" cy="60" r="2.5" fill={accent} fillOpacity={0.36} />
        <Circle cx="314" cy="38" r="2.5" fill={accent} fillOpacity={0.29} />
      </Svg>
    </View>
  )
}
