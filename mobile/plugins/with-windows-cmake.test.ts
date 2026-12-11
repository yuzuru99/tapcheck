import { describe, expect, it } from 'vitest'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pinWindowsCmake } = require('./with-windows-cmake.js') as { pinWindowsCmake: (g: string) => string }

const TEMPLATE = `android {
    ndkVersion rootProject.ext.ndkVersion
    buildToolsVersion rootProject.ext.buildToolsVersion
}
`

describe('with-windows-cmake', () => {
  const out = pinWindowsCmake(TEMPLATE)

  it('pins CMake 3.30.5 for the app only on Windows hosts', () => {
    expect(out).toContain("if (System.getProperty('os.name').toLowerCase().contains('windows')) {")
    expect(out).toContain("externalNativeBuild { cmake { version '3.30.5' } }")
  })

  it('is safe to apply twice and fails loudly if the template changes', () => {
    expect(pinWindowsCmake(out)).toBe(out)
    expect(() => pinWindowsCmake('android {}')).toThrow(/ndkVersion line not found/)
  })
})
