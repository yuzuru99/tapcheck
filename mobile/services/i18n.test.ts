import { describe, expect, it, beforeEach } from 'vitest'
import { getLang, setLang, t, verdictText } from './i18n'

describe('i18n', () => {
  beforeEach(async () => {
    await setLang('id')
  })

  it('defaults to Indonesian and translates core labels', () => {
    expect(getLang()).toBe('id')
    expect(t('tab.check')).toBe('Cek')
    expect(t('history.empty')).toContain('Belum ada cek')
  })

  it('switches to English', async () => {
    await setLang('en')
    expect(t('tab.check')).toBe('Check')
    expect(t('verdict.high')).toBe('HIGH RISK')
  })

  it('maps every verdict to a localised label', () => {
    expect(verdictText('LOW_RISK')).toBe('RISIKO RENDAH')
    expect(verdictText('MODERATE_RISK')).toBe('SEDANG')
    expect(verdictText('HIGH_RISK')).toBe('RISIKO TINGGI')
    expect(verdictText('ISSUER_MANAGED')).toBe('DIKELOLA ISSUER')
    expect(verdictText('SOMETHING_ELSE')).toBe('SOMETHING ELSE')
  })
})
