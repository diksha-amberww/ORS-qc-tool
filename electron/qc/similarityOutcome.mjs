/** Map a 1–100 similarity score onto MATCH / REVIEW / MISMATCH using Settings thresholds. */
export function outcomeFromSimilarityScore(score, thresholdPercent) {
  const n = Number(score)
  const threshold = Number(thresholdPercent)
  if (!Number.isFinite(n) || !Number.isFinite(threshold)) return 'REVIEW'
  if (n >= threshold) return 'MATCH'
  if (n >= Math.round(threshold * 0.65)) return 'REVIEW'
  return 'MISMATCH'
}
