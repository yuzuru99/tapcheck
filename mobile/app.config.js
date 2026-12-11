const { existsSync, readFileSync } = require('node:fs')
const path = require('node:path')

module.exports = ({ config }) => {
  const supplied = process.env.GOOGLE_SERVICES_JSON || config.android?.googleServicesFile
  const localFile = path.join(__dirname, 'google-services.json')
  const file = supplied ? path.resolve(__dirname, supplied) : existsSync(localFile) ? localFile : null
  if (!file) return config

  let firebase
  try {
    firebase = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Provide a readable Firebase Android client JSON via GOOGLE_SERVICES_JSON.')
  }
  if (
    !firebase.client?.some(
      (client) => client.client_info?.android_client_info?.package_name === config.android?.package,
    )
  ) {
    throw new Error('Firebase Android client does not match the TapCheck application ID.')
  }

  return {
    ...config,
    android: { ...config.android, googleServicesFile: file },
    extra: { ...config.extra, radarPush: { androidConfigured: true } },
  }
}
