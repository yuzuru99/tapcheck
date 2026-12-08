import { describe, expect, it, beforeEach } from 'vitest'
import { getLang, setLang, t, verdictText } from './i18n'

describe('i18n', () => {
  beforeEach(async () => {
    await setLang('en')
  })

  it('defaults to English', () => {
    expect(getLang()).toBe('en')
    expect(t('tab.check')).toBe('Check')
    expect(t('history.empty')).toContain('No checks yet')
  })

  it('switches to Indonesian when asked', async () => {
    await setLang('id')
    expect(t('tab.check')).toBe('Cek')
    expect(t('verdict.high')).toBe('RISIKO TINGGI')
  })

  it('maps every verdict to a label in the active language', async () => {
    expect(verdictText('LOW_RISK')).toBe('LOW RISK')
    expect(verdictText('MODERATE_RISK')).toBe('MODERATE')
    expect(verdictText('HIGH_RISK')).toBe('HIGH RISK')
    expect(verdictText('ISSUER_MANAGED')).toBe('ISSUER MANAGED')
    expect(verdictText('SOMETHING_ELSE')).toBe('SOMETHING ELSE')
    await setLang('id')
    expect(verdictText('HIGH_RISK')).toBe('RISIKO TINGGI')
  })
})
