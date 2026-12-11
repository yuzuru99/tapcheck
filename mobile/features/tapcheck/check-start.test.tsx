import { fireEvent, render, screen } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'
import { CheckStart } from './check-start'

vi.mock('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  ClipboardPaste: () => null,
  ScanLine: () => null,
  Search: () => null,
  ShieldCheck: () => null,
  TrendingUp: () => null,
}))

vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }))

function renderStart(overrides: Partial<React.ComponentProps<typeof CheckStart>> = {}) {
  const props = {
    input: '',
    clipboardCandidate: null,
    busy: false,
    error: null,
    examples: [{ label: 'BONK', value: 'example-address', tone: 'amber' as const }],
    onChange: vi.fn(),
    onInspect: vi.fn(),
    ...overrides,
  }
  return render(<CheckStart {...props} />).then(() => props)
}

describe('CheckStart', () => {
  it('does not submit an empty or whitespace-only query', async () => {
    const { onInspect } = await renderStart({ input: ' ' })
    await fireEvent.press(screen.getByTestId('check-submit'))
    expect(onInspect).not.toHaveBeenCalled()
  })

  it('sends the entered query to the inspector', async () => {
    const { onInspect } = await renderStart({ input: 'BONK' })
    await fireEvent.press(screen.getByTestId('check-submit'))
    expect(onInspect).toHaveBeenCalledWith('BONK')
  })

  it('fills a detected clipboard value for review without submitting it', async () => {
    const { onChange, onInspect } = await renderStart({ clipboardCandidate: 'example-address' })
    await fireEvent.press(screen.getByLabelText('Paste detected address or link'))
    expect(onChange).toHaveBeenCalledWith('example-address')
    expect(onInspect).not.toHaveBeenCalled()
  })

  it('passes a quick-scan address through unchanged', async () => {
    const { onInspect } = await renderStart()
    await fireEvent.press(screen.getByLabelText('Quick check BONK'))
    expect(onInspect).toHaveBeenCalledWith('example-address')
  })

  it('guards against a repeat tap while scanning', async () => {
    const { onInspect } = await renderStart({ input: 'BONK', busy: true })
    expect(screen.getByText('Scanning asset...')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('check-submit'))
    await fireEvent.press(screen.getByLabelText('Quick check BONK'))
    expect(onInspect).not.toHaveBeenCalled()
  })
})
