import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type QcThresholdSettings,
  type ScrapingBehaviorSettings,
} from '../types/settings'

export const APP_SETTINGS_STORAGE_KEY = 'grand_qc_app_settings'

function clampPercent(value: unknown, fallback: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(100, Math.max(0, Math.round(n)))
}

function clampBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  return fallback
}

function normalizeThresholds(raw: Partial<QcThresholdSettings>): QcThresholdSettings {
  return {
    priceVariancePercent: clampPercent(
      raw.priceVariancePercent,
      DEFAULT_APP_SETTINGS.priceVariancePercent,
    ),
    titleSimilarityPercent: clampPercent(
      raw.titleSimilarityPercent,
      DEFAULT_APP_SETTINGS.titleSimilarityPercent,
    ),
    imageSimilarityPercent: clampPercent(
      raw.imageSimilarityPercent,
      DEFAULT_APP_SETTINGS.imageSimilarityPercent,
    ),
  }
}

function normalizeBehavior(raw: Partial<ScrapingBehaviorSettings>): ScrapingBehaviorSettings {
  return {
    reuseVendorSession: clampBool(raw.reuseVendorSession, DEFAULT_APP_SETTINGS.reuseVendorSession),
    headlessScraping: clampBool(raw.headlessScraping, DEFAULT_APP_SETTINGS.headlessScraping),
  }
}

export function normalizeAppSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_APP_SETTINGS }
  return {
    ...normalizeThresholds(raw),
    ...normalizeBehavior(raw),
  }
}

export function loadAppSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(APP_SETTINGS_STORAGE_KEY)
    if (!stored) return { ...DEFAULT_APP_SETTINGS }
    const parsed = JSON.parse(stored) as Partial<AppSettings>
    return normalizeAppSettings(parsed)
  } catch {
    return { ...DEFAULT_APP_SETTINGS }
  }
}

export function saveAppSettings(settings: AppSettings): void {
  localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}
