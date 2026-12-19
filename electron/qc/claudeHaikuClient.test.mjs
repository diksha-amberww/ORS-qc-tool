import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CLAUDE_HAIKU_MODEL,
  CLAUDE_QC_IMAGE_MAX_TOKENS,
  CLAUDE_QC_IMAGE_SCORE_SCHEMA,
  CLAUDE_QC_SCORE_SCHEMA,
  CLAUDE_QC_TITLE_MAX_TOKENS,
  compareImagesWithClaude,
  compareTitlesWithClaude,
  parseClaudeScoreJson,
} from './claudeHaikuClient.mjs'

test('QC Claude calls use Haiku 5.5 model id', () => {
  assert.equal(CLAUDE_HAIKU_MODEL, 'claude-haiku-5-5')
})

test('parses score JSON from a fenced Claude reply', () => {
  const parsed = parseClaudeScoreJson('```json\n{"score": 88, "reason": "same pad"}\n```')
  assert.equal(parsed.score, 88)
  assert.equal(parsed.reason, 'same pad')
})

test('clamps scores to 1–100', () => {
  assert.equal(parseClaudeScoreJson('{"score": 140, "reason": "x"}').score, 100)
  assert.equal(parseClaudeScoreJson('{"score": 0, "reason": "x"}').score, 1)
})

function claudeResponse({ score = 90, reason = 'same', input = 11, output = 3, status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      content: [{ type: 'text', text: JSON.stringify({ score, reason }) }],
      usage: { input_tokens: input, output_tokens: output },
    }),
  }
}

test('title compare records actual usage tokens', async () => {
  const result = await compareTitlesWithClaude('Vendor pad', 'Amazon pad', {
    getApiKey: async () => 'sk-test',
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body)
      assert.equal(body.model, 'claude-haiku-5-5')
      assert.equal(body.max_tokens, CLAUDE_QC_TITLE_MAX_TOKENS)
      assert.deepEqual(body.thinking, { type: 'disabled' })
      assert.deepEqual(body.output_config, {
        format: { type: 'json_schema', schema: CLAUDE_QC_SCORE_SCHEMA },
      })
      return claudeResponse({ score: 91, reason: 'same product', input: 22, output: 7 })
    },
  })
  assert.equal(result.score, 91)
  assert.equal(result.reason, 'same product')
  assert.equal(result.inputTokens, 22)
  assert.equal(result.outputTokens, 7)
})

test('missing API key does not call Anthropic', async () => {
  let called = false
  const result = await compareTitlesWithClaude('A', 'B', {
    getApiKey: async () => '',
    fetch: async () => {
      called = true
      return claudeResponse()
    },
  })
  assert.equal(called, false)
  assert.equal(result.error, 'Claude API key is not stored')
  assert.equal(result.inputTokens, 0)
  assert.equal(result.outputTokens, 0)
})

test('image compare uses score-only schema and resized payloads', async () => {
  const result = await compareImagesWithClaude('https://vendor/a.jpg', 'https://amazon/b.jpg', {
    getApiKey: async () => 'sk-test',
    loadImage: async (url) => ({ mediaType: 'image/jpeg', data: `b64-${url}` }),
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body)
      assert.equal(body.max_tokens, CLAUDE_QC_IMAGE_MAX_TOKENS)
      assert.deepEqual(body.thinking, { type: 'disabled' })
      assert.deepEqual(body.output_config, {
        format: { type: 'json_schema', schema: CLAUDE_QC_IMAGE_SCORE_SCHEMA },
      })
      const images = body.messages[0].content.filter((part) => part.type === 'image')
      assert.equal(images.length, 2)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          content: [{ type: 'text', text: '{"score": 40}' }],
          usage: { input_tokens: 1200, output_tokens: 6 },
        }),
      }
    },
  })
  assert.equal(result.score, 40)
  assert.equal(result.reason, undefined)
  assert.equal(result.inputTokens, 1200)
  assert.equal(result.outputTokens, 6)
})

test('title QC requests use 512 max output tokens', () => {
  assert.equal(CLAUDE_QC_TITLE_MAX_TOKENS, 512)
})

test('image QC requests use 64 max output tokens', () => {
  assert.equal(CLAUDE_QC_IMAGE_MAX_TOKENS, 64)
})

test('parses JSON from a Haiku 5.5 reply that also contains a thinking block', async () => {
  const result = await compareTitlesWithClaude('Vendor pad', 'Amazon pad', {
    getApiKey: async () => 'sk-test',
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        stop_reason: 'end_turn',
        content: [
          { type: 'thinking', thinking: '', signature: 'sig' },
          { type: 'text', text: '{"score": 84, "reason": "same product"}' },
        ],
        usage: { input_tokens: 20, output_tokens: 40 },
      }),
    }),
  })
  assert.equal(result.score, 84)
  assert.equal(result.reason, 'same product')
})

test('truncated Haiku replies surface a max_tokens error instead of a silent parse miss', async () => {
  const result = await compareTitlesWithClaude('Vendor pad', 'Amazon pad', {
    getApiKey: async () => 'sk-test',
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        stop_reason: 'max_tokens',
        content: [{ type: 'thinking', thinking: '', signature: 'sig' }],
        usage: { input_tokens: 20, output_tokens: 512 },
      }),
    }),
  })
  assert.equal(result.error, 'Claude response truncated (max_tokens)')
  assert.equal(result.outputTokens, 512)
})

test('image download failure skips the vision call', async () => {
  let called = false
  const result = await compareImagesWithClaude('https://vendor/a.jpg', 'https://amazon/b.jpg', {
    getApiKey: async () => 'sk-test',
    loadImage: async () => {
      throw new Error('Image HTTP 404')
    },
    fetch: async () => {
      called = true
      return claudeResponse()
    },
  })
  assert.equal(called, false)
  assert.equal(result.error, 'Image HTTP 404')
  assert.equal(result.inputTokens, 0)
})
