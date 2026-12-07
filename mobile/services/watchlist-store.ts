import AsyncStorage from '@react-native-async-storage/async-storage'
import type { RadarRule } from './tapcheck-api'

const STORAGE_KEY = 'tapcheck:radar_rules_v1'

export async function loadRadarRules(): Promise<RadarRule[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as RadarRule[]) : []
  } catch {
    return []
  }
}

export async function saveRadarRules(rules: RadarRule[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(rules.slice(0, 25)))
}
