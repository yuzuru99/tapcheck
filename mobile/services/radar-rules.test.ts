import { describe, expect, it } from 'vitest'
import { planRadarRuleAdd } from './radar-rules'
import type { RadarRule } from './tapcheck-api'

function makeRule(id: number): RadarRule {
  return { id: String(id), symbol: 'TOKEN', tokenAddress: 'mint', type: 'PRICE_ABOVE', threshold: 1 }
}

describe('planRadarRuleAdd', () => {
  it.each([5, 25])('keeps all watchers when the cap of %d is reached', (limit) => {
    const rules = Object.freeze(Array.from({ length: limit }, (_, id) => makeRule(id)))
    expect(planRadarRuleAdd(rules, makeRule(limit), limit)).toEqual({ status: 'full' })
    expect(rules.map((rule) => rule.id)).toEqual(Array.from({ length: limit }, (_, id) => String(id)))
    const remaining = rules.slice(1)
    expect(planRadarRuleAdd(remaining, makeRule(limit), limit)).toEqual({
      status: 'added',
      rules: [makeRule(limit), ...remaining],
    })
  })

  it('preserves a duplicate watcher and its original threshold', () => {
    const existing = Object.freeze(makeRule(0))
    expect(planRadarRuleAdd([existing], { ...existing, threshold: 2 }, 5)).toEqual({ status: 'duplicate' })
    expect(existing.threshold).toBe(1)
  })

  it('does not evict existing watchers after a limit decreases', () => {
    const rules = Array.from({ length: 6 }, (_, id) => makeRule(id))
    expect(planRadarRuleAdd(rules, makeRule(6), 5)).toEqual({ status: 'full' })
  })
})
