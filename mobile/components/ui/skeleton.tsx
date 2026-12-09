import React, { useEffect, useState } from 'react'
import { Animated, Easing, StyleSheet, View, type DimensionValue } from 'react-native'
import { radius, space, theme } from '@/constants/theme'

interface SkeletonProps {
  width?: DimensionValue
  height?: number
  radiusSize?: number
  style?: React.ComponentProps<typeof View>['style']
}

/** Shimmering placeholder block — replaces the bare spinner on first load. */
export function Skeleton({ width = '100%', height = 12, radiusSize = 8, style }: SkeletonProps) {
  const [pulse] = useState(() => new Animated.Value(0.35))

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radiusSize, backgroundColor: theme.surfaceRaised, opacity: pulse },
        style,
      ]}
    />
  )
}

/** A ready-made list-row skeleton (avatar + two lines + trailing block). */
export function SkeletonRow() {
  return (
    <View style={skeletonStyles.row}>
      <Skeleton width={34} height={34} radiusSize={11} />
      <View style={skeletonStyles.mid}>
        <Skeleton width="62%" height={11} />
        <Skeleton width="38%" height={9} style={{ marginTop: space.sm }} />
      </View>
      <Skeleton width={34} height={34} radiusSize={17} />
    </View>
  )
}

const skeletonStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.lg },
  mid: { flex: 1 },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.xl },
})
