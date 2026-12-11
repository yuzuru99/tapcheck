import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ShareIntentProvider } from 'expo-share-intent'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { initLang } from '@/services/i18n'
import { reportError } from '@/services/telemetry'

export default function RootLayout() {
  // Loads the saved UI language once; screens subscribe via useLang().
  useEffect(() => {
    void initLang()
  }, [])

  // Report JS errors that reach RN's global handler (non-fatal ones never show).
  useEffect(() => {
    const errorUtils = (
      globalThis as unknown as {
        ErrorUtils?: {
          getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void
          setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void
        }
      }
    ).ErrorUtils
    if (!errorUtils?.setGlobalHandler) return
    const previous = errorUtils.getGlobalHandler?.()
    errorUtils.setGlobalHandler((error, isFatal) => {
      reportError(isFatal ? 'js_crash_fatal' : 'js_error', error)
      previous?.(error, isFatal)
    })
  }, [])

  return (
    <AppProviders>
      <ShareIntentProvider>
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="history" options={{ headerShown: false }} />
          <Stack.Screen name="compare" options={{ headerShown: false }} />
          <Stack.Screen name="about" options={{ headerShown: false }} />
        </Stack>
        <StatusBar style="light" />
      </ShareIntentProvider>
    </AppProviders>
  )
}
