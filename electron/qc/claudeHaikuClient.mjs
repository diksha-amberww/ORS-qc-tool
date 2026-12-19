export const CLAUDE_HAIKU_MODEL = 'claude-haiku-5-5'
export const CLAUDE_QC_TITLE_MAX_TOKENS = 512
export const CLAUDE_QC_IMAGE_MAX_TOKENS = 64
export const CLAUDE_QC_SCORE_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
    reason: { type: 'string' },
  },
  required: ['score', 'reason'],
  additionalProperties: false,
}
export const CLAUDE_QC_IMAGE_SCORE_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
  },
  required: ['score'],
  additionalProperties: false,
}
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'

const TITLE_PROMPT = `You compare two product titles (vendor catalog vs Amazon listing).
Decide whether they refer to the same actual product, not just similar wording.
Respond with JSON only: {"score": <integer 1-100>, "reason": "<short explanation>"}
score 100 means clearly the same product; 1 means clearly different.`

const IMAGE_PROMPT = `Compare these two product photos (vendor catalog vs Amazon listing).
Decide how likely they show the same actual product (ignoring angle, lighting, or multipack framing; placeholder/blank images score near 1).
Respond with JSON only: {"score": <integer 1-100>}
100 = clearly the same product; 1 = clearly different.`

export function parseClaudeScoreJson(text, { requireReason = true } = {}) {
  const raw = String(text ?? '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced ? fenced[1] : raw).trim()
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    const score = Math.round(Number(parsed.score))
    const reason = typeof parsed.reason === 'string' ? parsed.reason.trim() : ''
    if (!Number.isFinite(score)) return null
    return {
      score: Math.min(100, Math.max(1, score)),
      reason: reason || (requireReason ? 'Claude comparison' : ''),
    }
  } catch {
    return null
  }
}

function usageTokens(json) {
  const input = Number(json?.usage?.input_tokens)
  const output = Number(json?.usage?.output_tokens)
  return {
    inputTokens: Number.isFinite(input) && input > 0 ? input : 0,
    outputTokens: Number.isFinite(output) && output > 0 ? output : 0,
  }
}

function contentText(json) {
  const blocks = Array.isArray(json?.content) ? json.content : []
  return blocks
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
}

async function defaultGetApiKey() {
  const { getDecryptedValues } = await import('../credentialsStore.mjs')
  const values = await getDecryptedValues(['ANTHROPIC_API_KEY'])
  const key = values?.ANTHROPIC_API_KEY
  return typeof key === 'string' ? key.trim() : ''
}

async function postClaudeMessage(
  apiKey,
  content,
  maxTokens,
  fetchImpl,
  schema = CLAUDE_QC_SCORE_SCHEMA,
  requireReason = true,
) {
  const res = await fetchImpl(ANTHROPIC_MESSAGES_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: CLAUDE_HAIKU_MODEL,
      max_tokens: maxTokens,
      thinking: { type: 'disabled' },
      output_config: {
        format: { type: 'json_schema', schema },
      },
      messages: [{ role: 'user', content }],
    }),
  })

  let json = null
  try {
    json = await res.json()
  } catch {
    json = null
  }

  const tokens = usageTokens(json)
  if (!res.ok) {
    const errMsg =
      typeof json?.error?.message === 'string' && json.error.message.trim()
        ? json.error.message.trim()
        : `HTTP ${res.status}`
    return { ok: false, error: errMsg, ...tokens }
  }

  if (json?.stop_reason === 'refusal') {
    return { ok: false, error: 'Claude refused the comparison', ...tokens }
  }

  const parsed = parseClaudeScoreJson(contentText(json), { requireReason })
  if (!parsed) {
    const error =
      json?.stop_reason === 'max_tokens'
        ? 'Claude response truncated (max_tokens)'
        : 'Claude returned an unreadable comparison'
    return { ok: false, error, ...tokens }
  }
  return { ok: true, ...parsed, ...tokens }
}

/**
 * @returns {Promise<{ score?: number, reason?: string, error?: string, inputTokens: number, outputTokens: number }>}
 */
export async function compareTitlesWithClaude(vendorTitle, amazonTitle, options = {}) {
  const getApiKey = options.getApiKey ?? defaultGetApiKey
  const fetchImpl = options.fetch ?? globalThis.fetch
  const apiKey = await getApiKey()
  if (!apiKey) {
    return { error: 'Claude API key is not stored', inputTokens: 0, outputTokens: 0 }
  }

  try {
    const result = await postClaudeMessage(
      apiKey,
      [
        {
          type: 'text',
          text: `${TITLE_PROMPT}\n\nVendor title: ${String(vendorTitle ?? '')}\nAmazon title: ${String(amazonTitle ?? '')}`,
        },
      ],
      CLAUDE_QC_TITLE_MAX_TOKENS,
      fetchImpl,
    )
    if (!result.ok) {
      return { error: result.error, inputTokens: result.inputTokens, outputTokens: result.outputTokens }
    }
    return {
      score: result.score,
      reason: result.reason,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Claude title comparison failed'
    return { error: message, inputTokens: 0, outputTokens: 0 }
  }
}

/**
 * @returns {Promise<{ score?: number, reason?: string, error?: string, inputTokens: number, outputTokens: number }>}
 */
export async function compareImagesWithClaude(vendorImageUrl, amazonImageUrl, options = {}) {
  const getApiKey = options.getApiKey ?? defaultGetApiKey
  const fetchImpl = options.fetch ?? globalThis.fetch
  const loadImage =
    options.loadImage ?? (await import('./productImageForClaude.mjs')).fetchAndResizeProductImage
  const apiKey = await getApiKey()
  if (!apiKey) {
    return { error: 'Claude API key is not stored', inputTokens: 0, outputTokens: 0 }
  }

  let vendorImage
  let amazonImage
  try {
    vendorImage = await loadImage(vendorImageUrl, fetchImpl)
    amazonImage = await loadImage(amazonImageUrl, fetchImpl)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not download product images'
    return { error: message, inputTokens: 0, outputTokens: 0 }
  }

  try {
    const result = await postClaudeMessage(
      apiKey,
      [
        { type: 'text', text: IMAGE_PROMPT },
        { type: 'text', text: 'Vendor product image:' },
        {
          type: 'image',
          source: { type: 'base64', media_type: vendorImage.mediaType, data: vendorImage.data },
        },
        { type: 'text', text: 'Amazon product image:' },
        {
          type: 'image',
          source: { type: 'base64', media_type: amazonImage.mediaType, data: amazonImage.data },
        },
      ],
      CLAUDE_QC_IMAGE_MAX_TOKENS,
      fetchImpl,
      CLAUDE_QC_IMAGE_SCORE_SCHEMA,
      false,
    )
    if (!result.ok) {
      return { error: result.error, inputTokens: result.inputTokens, outputTokens: result.outputTokens }
    }
    return {
      score: result.score,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Claude image comparison failed'
    return { error: message, inputTokens: 0, outputTokens: 0 }
  }
}
