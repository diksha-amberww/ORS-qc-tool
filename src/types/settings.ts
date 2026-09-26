/** Vendor-neutral application settings (persisted locally). */

export type QcThresholdSettings = {
  /** Max allowed price difference (0–100). */
  priceVariancePercent: number
  /** Min title similarity required to pass (0–100). */
  titleSimilarityPercent: number
  /** Min image similarity required to pass (0–100). */
  imageSimilarityPercent: number
}

export type ScrapingBehaviorSettings = {
  /** Reuse an authenticated vendor session when available. */
  reuseVendorSession: boolean
  /** Run vendor browser headless; when false, allow a visible window. */
  headlessScraping: boolean
}

export type AppSettings = QcThresholdSettings & ScrapingBehaviorSettings

export const DEFAULT_APP_SETTINGS: AppSettings = {
  priceVariancePercent: 15,
  titleSimilarityPercent: 70,
  imageSimilarityPercent: 70,
  reuseVendorSession: true,
  headlessScraping: true,
}

export const QC_THRESHOLD_KEYS: (keyof QcThresholdSettings)[] = [
  'priceVariancePercent',
  'titleSimilarityPercent',
  'imageSimilarityPercent',
]

export const SCRAPING_BEHAVIOR_KEYS: (keyof ScrapingBehaviorSettings)[] = [
  'reuseVendorSession',
  'headlessScraping',
]
