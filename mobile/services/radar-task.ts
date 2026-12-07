import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { Platform } from 'react-native'
import { runRadarCheck } from '@/services/tapcheck-api'
import { notifyRadarTriggers } from '@/services/radar-notifications'
import { loadRadarRules } from '@/services/watchlist-store'

export const RADAR_BACKGROUND_TASK = 'tapcheck-radar-check'
/** Android WorkManager minimum is 15 minutes. */
const MIN_INTERVAL_MINUTES = 15

// Task definition must exist at module scope so the OS can boot the headless
// JS context and find it. index.js imports this file before expo-router/entry.
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(RADAR_BACKGROUND_TASK)) {
  TaskManager.defineTask(RADAR_BACKGROUND_TASK, async () => {
    try {
      const rules = await loadRadarRules()
      if (rules.length === 0) return BackgroundTask.BackgroundTaskResult.Success
      const res = await runRadarCheck(rules)
      await notifyRadarTriggers(res.results)
      return BackgroundTask.BackgroundTaskResult.Success
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed
    }
  })
}

export async function registerRadarBackgroundTask(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  try {
    const status = await BackgroundTask.getStatusAsync()
    if (status === BackgroundTask.BackgroundTaskStatus.Restricted) return false
    const already = await TaskManager.isTaskRegisteredAsync(RADAR_BACKGROUND_TASK)
    if (already) return true
    await BackgroundTask.registerTaskAsync(RADAR_BACKGROUND_TASK, {
      minimumInterval: MIN_INTERVAL_MINUTES,
    })
    return true
  } catch {
    // Background execution is a bonus: on devices where it is blocked the
    // foreground check still runs whenever the user opens Radar.
    return false
  }
}

export async function unregisterRadarBackgroundTask(): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    if (await TaskManager.isTaskRegisteredAsync(RADAR_BACKGROUND_TASK)) {
      await BackgroundTask.unregisterTaskAsync(RADAR_BACKGROUND_TASK)
    }
  } catch {
    // ignore
  }
}
