/** Map a 1–100 similarity score onto MATCH / MISMATCH (or REVIEW if non-numeric) using Settings thresholds. */
export function outcomeFromSimilarityScore(score, thresholdPercent) {
  const n = Number(score)
  const threshold = Number(thresholdPercent)
  if (!Number.isFinite(n) || !Number.isFinite(threshold)) return 'REVIEW'
  return n >= threshold ? 'MATCH' : 'MISMATCH'
}
