export const theme = {
  bg: '#101117',
  surface: '#181A23',
  surfaceElevated: '#202331',
  border: '#2E3343',
  text: '#E7EAF1',
  textMuted: '#A1A9BB',
  emerald: '#84C9AF',
  emeraldBg: 'rgba(132, 201, 175, 0.11)',
  accent: '#A7B4DF',
  accentWash: '#232B43',
  accentStroke: '#434F75',
  purple: '#9945FF',
  purpleText: '#D7B5FF',
  purpleBg: 'rgba(153, 69, 255, 0.18)',
  blue: '#38BDF8',
  blueBg: 'rgba(56, 189, 248, 0.16)',
  red: '#FF4D6A',
  redBg: 'rgba(255, 77, 106, 0.18)',
  amber: '#FFB020',
  amberBg: 'rgba(255, 176, 32, 0.18)',
  neutralBg: 'rgba(139, 148, 158, 0.16)',
  // ── added by the UI v2 token pass (additive, legacy keys untouched) ──
  bgSoft: '#13151D',
  surfaceRaised: '#252A3A',
  borderStrong: '#3C4357',
  borderSoft: '#242835',
  textDisabled: '#8490A4',
  emeraldDeep: '#6BAF96',
  emeraldBorder: 'rgba(132, 201, 175, 0.30)',
  purpleBorder: 'rgba(153, 69, 255, 0.32)',
  blueBorder: 'rgba(56, 189, 248, 0.28)',
  redBorder: 'rgba(255, 77, 106, 0.32)',
  amberBorder: 'rgba(255, 176, 32, 0.30)',
  neutralBorder: 'rgba(139, 148, 158, 0.24)',
  /** Ink colour used on solid accent buttons. */
  inkOnAccent: '#04170F',
} as const

/** 4-pt spacing scale. */
export const space = { xxs: 2, xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, xxxl: 32 } as const

export const radius = { xs: 10, sm: 12, md: 14, lg: 20, xl: 24, pill: 999 } as const

/** Type scale (RN numeric unitless px). */
export const type = {
  micro: 10,
  tiny: 11,
  caption: 11.5,
  body: 12.5,
  label: 13,
  title: 16,
  h2: 18,
  h1: 22,
  display: 31,
} as const

export type Tone = 'emerald' | 'purple' | 'amber' | 'red' | 'blue' | 'neutral'

/** Foreground / background / border triplet for a badge tone. */
export function toneColors(tone: Tone): { fg: string; bg: string; border: string } {
  switch (tone) {
    case 'emerald':
      return { fg: theme.emerald, bg: theme.emeraldBg, border: theme.emeraldBorder }
    case 'purple':
      return { fg: theme.purpleText, bg: theme.purpleBg, border: theme.purpleBorder }
    case 'amber':
      return { fg: theme.amber, bg: theme.amberBg, border: theme.amberBorder }
    case 'red':
      return { fg: theme.red, bg: theme.redBg, border: theme.redBorder }
    case 'blue':
      return { fg: theme.blue, bg: theme.blueBg, border: theme.blueBorder }
    default:
      return { fg: theme.textMuted, bg: theme.neutralBg, border: theme.neutralBorder }
  }
}
