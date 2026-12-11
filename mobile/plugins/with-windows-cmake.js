const { withAppBuildGradle } = require('expo/config-plugins')

/**
 * Local Windows builds compile the app's native code with a newer CMake.
 *
 * AGP falls back to CMake 3.22.1 for the app module, whose bundled ninja cannot
 * handle paths over 260 characters even with Windows long paths enabled, and
 * React Native's codegen object paths go past that ("Filename longer than 260
 * characters"). CMake 3.30.5 is the version React Native itself pins and ships
 * a ninja that is long-path aware. Only Windows hosts are affected, so EAS and
 * Linux/macOS builds keep the AGP default.
 */
const MARKER = '// tapcheck: windows cmake'
const CMAKE_VERSION = '3.30.5'

function pinWindowsCmake(gradle) {
  if (gradle.includes(MARKER)) return gradle
  const anchor = /(\n(\s+)ndkVersion rootProject\.ext\.ndkVersion\n)/
  if (!anchor.test(gradle)) {
    throw new Error('with-windows-cmake: ndkVersion line not found in app/build.gradle')
  }
  return gradle.replace(
    anchor,
    (match, line, indent) => `${line}${indent}${MARKER}
${indent}if (System.getProperty('os.name').toLowerCase().contains('windows')) {
${indent}    externalNativeBuild { cmake { version '${CMAKE_VERSION}' } }
${indent}}
`,
  )
}

module.exports = function withWindowsCmake(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('with-windows-cmake: expected a Groovy app/build.gradle')
    }
    mod.modResults.contents = pinWindowsCmake(mod.modResults.contents)
    return mod
  })
}

module.exports.pinWindowsCmake = pinWindowsCmake
