import type { RadarRule } from './tapcheck-api'

export function planRadarRuleAdd(rules: readonly RadarRule[], rule: RadarRule, limit: number) {
  if (rules.some((existing) => existing.id === rule.id)) return { status: 'duplicate' } as const
  if (rules.length >= limit) return { status: 'full' } as const
  const next = [rule, ...rules]
  return { status: 'added', rules: next } as const
}

export type RadarRuleAddStatus = ReturnType<typeof planRadarRuleAdd>['status'] | 'loading'
