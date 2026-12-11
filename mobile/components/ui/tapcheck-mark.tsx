import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'

export function TapCheckMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" aria-hidden={true}>
      <Defs>
        <LinearGradient id="tapcheck-tile" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#183847" />
          <Stop offset="100%" stopColor="#11172A" />
        </LinearGradient>
        <LinearGradient id="tapcheck-shield" x1="0%" y1="100%" x2="100%" y2="0%">
          <Stop offset="0%" stopColor="#20F1A9" />
          <Stop offset="100%" stopColor="#9EF9FF" />
        </LinearGradient>
      </Defs>
      <Rect x="1" y="1" width="62" height="62" rx="17" fill="url(#tapcheck-tile)" stroke="#35546B" strokeWidth="2" />
      <Path
        d="M32 12 L49 19 V32 C49 41 42 47 32 52 C22 47 15 41 15 32 V19 Z"
        fill="none"
        stroke="url(#tapcheck-shield)"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <Path
        d="M23 32 L29 38 L41 26"
        fill="none"
        stroke="#8FFFE0"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
