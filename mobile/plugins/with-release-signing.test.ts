import { describe, expect, it } from 'vitest'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { addReleaseSigning } = require('./with-release-signing.js') as { addReleaseSigning: (g: string) => string }

const TEMPLATE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}
`

describe('with-release-signing', () => {
  const out = addReleaseSigning(TEMPLATE)

  it('signs release with the upload key when the Gradle properties are present', () => {
    expect(out).toContain("storeFile file(project.property('TAPCHECK_UPLOAD_STORE_FILE'))")
    expect(out).toMatch(
      /release \{\n\s+signingConfig project\.hasProperty\('TAPCHECK_UPLOAD_STORE_FILE'\) \? signingConfigs\.release : signingConfigs\.debug/,
    )
  })

  it('leaves the debug build type on the debug key', () => {
    expect(out).toMatch(/debug \{\n\s+signingConfig signingConfigs\.debug\n/)
  })

  it('keeps passwords out of the file and is safe to apply twice', () => {
    expect(out).not.toMatch(/TAPCHECK_UPLOAD_\w+\s*=/)
    expect(addReleaseSigning(out)).toBe(out)
  })

  it('fails loudly if Expo changes the template', () => {
    expect(() => addReleaseSigning('android {}')).toThrow(/signingConfigs\.debug not found/)
  })
})
