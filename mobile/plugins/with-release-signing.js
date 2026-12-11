const { withAppBuildGradle } = require('expo/config-plugins')

/**
 * Local release builds sign with the same upload key as EAS.
 *
 * Expo's Android template signs `release` with the debug keystore, so a local
 * `gradlew assembleRelease` APK could not update an EAS-built install and is not
 * fit for the dApp Store. When these Gradle properties are set (in the user's
 * ~/.gradle/gradle.properties, never in the repo), the release build uses them:
 *
 *   TAPCHECK_UPLOAD_STORE_FILE=C:/path/to/keystore.jks
 *   TAPCHECK_UPLOAD_STORE_PASSWORD=...
 *   TAPCHECK_UPLOAD_KEY_ALIAS=...
 *   TAPCHECK_UPLOAD_KEY_PASSWORD=...
 *
 * Without them nothing changes, and EAS cloud builds keep injecting their own
 * signing config.
 */
const MARKER = '// tapcheck: release signing'

function addReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle

  const signingBlock = /signingConfigs \{\n(\s+)debug \{/
  if (!signingBlock.test(gradle)) {
    throw new Error('with-release-signing: signingConfigs.debug not found in app/build.gradle')
  }
  gradle = gradle.replace(
    signingBlock,
    (match, indent) => `signingConfigs {
${indent}${MARKER}
${indent}release {
${indent}    if (project.hasProperty('TAPCHECK_UPLOAD_STORE_FILE')) {
${indent}        storeFile file(project.property('TAPCHECK_UPLOAD_STORE_FILE'))
${indent}        storePassword project.property('TAPCHECK_UPLOAD_STORE_PASSWORD')
${indent}        keyAlias project.property('TAPCHECK_UPLOAD_KEY_ALIAS')
${indent}        keyPassword project.property('TAPCHECK_UPLOAD_KEY_PASSWORD')
${indent}    }
${indent}}
${indent}debug {`,
  )

  // The release build type is the one after "release {" inside buildTypes.
  const releaseType = /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/
  if (!releaseType.test(gradle)) {
    throw new Error('with-release-signing: buildTypes.release signingConfig not found in app/build.gradle')
  }
  return gradle.replace(
    releaseType,
    `$1signingConfig project.hasProperty('TAPCHECK_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
  )
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('with-release-signing: expected a Groovy app/build.gradle')
    }
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents)
    return mod
  })
}

module.exports.addReleaseSigning = addReleaseSigning
