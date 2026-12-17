import net from 'node:net'
import { fetchLwaAccessToken } from './amazon/lwaToken.mjs'
import { testBitrix24Connection } from './bitrix24/bitrix24Api.mjs'

const REDACT =
  /(?:sk-[a-zA-Z0-9_-]{8,}|sk-ant-[a-zA-Z0-9_-]{8,}|Atz[ar]\|[A-Za-z0-9_\-./+=]+|xox[baprs]-\S+|Bearer\s+\S+|password[=:]\s*\S+|api[_-]?key[=:]\s*\S+)/gi

function redact(text) {
  return String(text).replace(REDACT, '[redacted]')
}

function formatLogTime(date = new Date()) {
  return date.toISOString().slice(11, 23)
}

/**
 * Same shape as vendor login lines: [time] SUCCESS|FAILED|WAITING — action — reason
 * @param {'SUCCESS' | 'FAILED' | 'WAITING'} status
 * @param {string} message
 * @param {string} [reason]
 */
export function formatCredentialTestLine(status, message, reason) {
  const extra = reason ? ` — ${reason}` : ''
  return redact(`[${formatLogTime()}] ${status} — ${message}${extra}`)
}

/**
 * @param {string[]} log
 * @param {((line: string) => void) | undefined} emit
 * @param {'SUCCESS' | 'FAILED' | 'WAITING'} status
 * @param {string} message
 * @param {string} [reason]
 */
function pushStep(log, emit, status, message, reason) {
  const line = formatCredentialTestLine(status, message, reason)
  log.push(line)
  try {
    emit?.(line)
  } catch {
    // ignore renderer errors
  }
}

function logLine(lines, message) {
  lines.push(redact(message))
}

function readResponse(socket) {
  return new Promise((resolve, reject) => {
    socket.once('data', (buf) => resolve(buf.toString('utf8')))
    socket.once('error', reject)
    socket.setTimeout(12_000, () => reject(new Error('SMTP response timed out.')))
  })
}

function writeLine(socket, line) {
  socket.write(`${line}\r\n`)
}

async function smtpAuthTest(values, config, log) {
  const host = values[config.hostKey]?.trim()
  const port = Number.parseInt(values[config.portKey]?.trim() ?? '', 10)
  const user = values[config.userKey]?.trim()
  const pass = values[config.passKey]?.trim()

  if (!host || !port || !user || !pass) {
    logLine(log, 'Missing SMTP host, port, username, or password.')
    return { ok: false, message: 'Save required SMTP credentials before testing.', log }
  }

  logLine(log, `Connecting to ${host}:${port}`)

  return await new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    const finish = (result) => {
      socket.destroy()
      resolve(result)
    }

    socket.setTimeout(15_000, () => {
      logLine(log, 'Connection timed out.')
      finish({ ok: false, message: 'SMTP connection timed out.', log })
    })

    socket.on('error', (err) => {
      logLine(log, err.message)
      finish({ ok: false, message: 'Could not connect to SMTP server.', log })
    })

    socket.on('connect', async () => {
      try {
        const greeting = await readResponse(socket)
        logLine(log, `Server: ${greeting.trim()}`)
        if (!greeting.startsWith('220')) {
          return finish({ ok: false, message: 'Unexpected SMTP greeting.', log })
        }

        writeLine(socket, 'EHLO qc-template')
        const ehlo = await readResponse(socket)
        logLine(log, 'EHLO accepted')

        writeLine(socket, 'AUTH LOGIN')
        const authPrompt = await readResponse(socket)
        if (!authPrompt.startsWith('334')) {
          logLine(log, `AUTH LOGIN: ${authPrompt.trim()}`)
          return finish({ ok: false, message: 'SMTP server did not accept AUTH LOGIN.', log })
        }

        writeLine(socket, Buffer.from(user, 'utf8').toString('base64'))
        await readResponse(socket)
        writeLine(socket, Buffer.from(pass, 'utf8').toString('base64'))
        const authResult = await readResponse(socket)
        logLine(log, `AUTH result code: ${authResult.slice(0, 3)}`)

        if (authResult.startsWith('235')) {
          writeLine(socket, 'QUIT')
          return finish({ ok: true, message: 'SMTP authentication succeeded.', log })
        }

        return finish({ ok: false, message: 'SMTP authentication failed.', log })
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'SMTP test failed.'
        logLine(log, msg)
        return finish({ ok: false, message: 'SMTP test failed.', log })
      }
    })
  })
}

async function anthropicErrorReason(res) {
  try {
    const json = await res.json()
    const errType = typeof json?.error?.type === 'string' ? json.error.type : ''
    const errMsg = typeof json?.error?.message === 'string' ? json.error.message : ''
    const reason = [errType, errMsg].filter(Boolean).join(' — ')
    return reason || res.statusText || `HTTP ${res.status}`
  } catch {
    return res.statusText || `HTTP ${res.status}`
  }
}

async function testAnthropic(values, log, emit) {
  const apiKey = values.ANTHROPIC_API_KEY?.trim()
  pushStep(log, emit, 'WAITING', 'Saved credentials', 'Checking API key is present (value not logged)')
  if (!apiKey) {
    pushStep(log, emit, 'FAILED', 'Saved credentials', 'API key is not stored')
    return { ok: false, message: 'Save an API key before testing.', log }
  }
  pushStep(log, emit, 'SUCCESS', 'Saved credentials', 'API key is present (value not logged)')

  pushStep(
    log,
    emit,
    'WAITING',
    'Anthropic API request',
    'POST https://api.anthropic.com/v1/messages (model claude-haiku-4-5-20251001, max_tokens 1, key not logged)',
  )

  let res
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ping' }],
      }),
    })
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Request failed.'
    pushStep(log, emit, 'FAILED', 'Anthropic API request', reason)
    return { ok: false, message: redact(reason), log }
  }

  const httpReason = `HTTP ${res.status} ${res.statusText}`.trim()
  if (res.status === 401 || res.status === 403) {
    const detail = await anthropicErrorReason(res)
    pushStep(log, emit, 'FAILED', 'Anthropic API response', `${httpReason} — ${detail}`)
    return { ok: false, message: 'Authentication failed. Check the API key.', log }
  }
  if (res.ok) {
    pushStep(log, emit, 'SUCCESS', 'Anthropic API response', httpReason)
    pushStep(log, emit, 'SUCCESS', 'Claude AI credentials', 'Anthropic API accepted the credentials')
    return { ok: true, message: 'Anthropic API accepted the credentials.', log }
  }
  if (res.status >= 400 && res.status < 500) {
    const detail = await anthropicErrorReason(res)
    pushStep(
      log,
      emit,
      'SUCCESS',
      'Anthropic API response',
      `${httpReason} — ${detail} — API key reached Anthropic`,
    )
    return { ok: true, message: 'API key reached Anthropic (see log for HTTP details).', log }
  }
  const detail = await anthropicErrorReason(res)
  pushStep(log, emit, 'FAILED', 'Anthropic API response', `${httpReason} — ${detail}`)
  return { ok: false, message: 'Could not verify Anthropic credentials.', log }
}

async function testOpenAi(values, log) {
  const apiKey = values.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    return { ok: false, message: 'Save an API key before testing.', log: ['Missing API key.'] }
  }

  logLine(log, 'GET api.openai.com/v1/models')
  const res = await fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  logLine(log, `HTTP ${res.status} ${res.statusText}`)
  if (res.status === 401) {
    return { ok: false, message: 'Authentication failed. Check the API key.', log }
  }
  if (res.ok) {
    return { ok: true, message: 'OpenAI API accepted the credentials.', log }
  }
  return { ok: false, message: 'Could not verify OpenAI credentials.', log }
}

async function testHttpBearer(values, config, log) {
  const baseUrl = values[config.baseUrlKey]?.trim().replace(/\/+$/, '')
  const token = values[config.tokenKey]?.trim()
  if (!baseUrl || !token) {
    logLine(log, 'Missing base URL or token.')
    return { ok: false, message: 'Save base URL and API token before testing.', log }
  }

  const healthPath = config.healthPath ?? '/health'
  const url = `${baseUrl}${healthPath.startsWith('/') ? healthPath : `/${healthPath}`}`
  logLine(log, `GET ${url}`)
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  logLine(log, `HTTP ${res.status} ${res.statusText}`)

  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: 'API authentication failed.', log }
  }
  if (res.ok) {
    return { ok: true, message: 'API health check succeeded.', log }
  }

  if (res.status === 404) {
    logLine(log, 'Health route not found; trying base URL.')
    const rootRes = await fetch(baseUrl, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
    logLine(log, `HTTP ${rootRes.status} ${rootRes.statusText}`)
    if (rootRes.status === 401 || rootRes.status === 403) {
      return { ok: false, message: 'API authentication failed.', log }
    }
    if (rootRes.ok || rootRes.status < 500) {
      return { ok: true, message: 'API responded (see log).', log }
    }
  }

  return { ok: false, message: 'API did not respond successfully.', log }
}

async function testAmazonSpApi(values, log, emit) {
  const clientId = values.SP_API_CLIENT_ID?.trim()
  const clientSecret = values.SP_API_CLIENT_SECRET?.trim()
  const refreshToken = values.SP_API_REFRESH_TOKEN?.trim()
  pushStep(
    log,
    emit,
    'WAITING',
    'Saved credentials',
    'Checking Client ID, Client Secret, and Refresh Token (values not logged)',
  )
  if (!clientId || !clientSecret || !refreshToken) {
    const missing = [
      !clientId ? 'Client ID' : '',
      !clientSecret ? 'Client Secret' : '',
      !refreshToken ? 'Refresh Token' : '',
    ].filter(Boolean)
    pushStep(log, emit, 'FAILED', 'Saved credentials', `Missing ${missing.join(', ')}`)
    return { ok: false, message: 'Amazon LWA authentication failed. Check SP-API credentials.', log }
  }
  pushStep(
    log,
    emit,
    'SUCCESS',
    'Saved credentials',
    'Client ID, Client Secret, and Refresh Token are present (values not logged)',
  )

  pushStep(
    log,
    emit,
    'WAITING',
    'LWA token request',
    'POST https://api.amazon.com/auth/o2/token (refresh_token grant, values not logged)',
  )

  let lwa
  try {
    lwa = await fetchLwaAccessToken({
      clientId,
      clientSecret,
      refreshToken,
    })
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'LWA request failed.'
    pushStep(log, emit, 'FAILED', 'LWA token request', reason)
    return { ok: false, message: 'Amazon LWA authentication failed. Check SP-API credentials.', log }
  }

  if (!lwa.ok) {
    const status = lwa.status ? `HTTP ${lwa.status} — ` : ''
    pushStep(log, emit, 'FAILED', 'LWA token request', `${status}${lwa.error}`)
    return { ok: false, message: 'Amazon LWA authentication failed. Check SP-API credentials.', log }
  }

  pushStep(log, emit, 'SUCCESS', 'LWA token request', 'HTTP 200 — Access token issued (value not logged)')
  pushStep(log, emit, 'SUCCESS', 'Amazon API credentials', 'LWA token refresh accepted')
  return { ok: true, message: 'Amazon SP-API credentials validated (LWA token refresh).', log }
}

async function testPortalReachability(values, config, log) {
  const portalUrl = values.QC_PORTAL_URL?.trim().replace(/\/+$/, '')
  const username = values.QC_PORTAL_USERNAME?.trim()
  const password = values.QC_PORTAL_PASSWORD?.trim()

  if (!portalUrl || !username || !password) {
    logLine(log, 'Missing portal URL, username, or password.')
    return { ok: false, message: 'Save portal credentials before testing.', log }
  }

  logLine(log, `GET ${portalUrl}`)
  const rootRes = await fetch(portalUrl, { method: 'GET', redirect: 'follow' })
  logLine(log, `Portal root HTTP ${rootRes.status}`)

  const loginPath = config.loginPath ?? '/login'
  const loginUrl = `${portalUrl}${loginPath.startsWith('/') ? loginPath : `/${loginPath}`}`
  logLine(log, `GET ${loginUrl}`)
  const loginRes = await fetch(loginUrl, { method: 'GET', redirect: 'follow' })
  logLine(log, `Login page HTTP ${loginRes.status}`)

  if (rootRes.status >= 500 || loginRes.status >= 500) {
    return { ok: false, message: 'Portal returned a server error.', log }
  }

  if (rootRes.status === 401 || rootRes.status === 403) {
    return { ok: false, message: 'Portal rejected the request (check URL).', log }
  }

  return {
    ok: true,
    message:
      'Portal is reachable. Extend the portal test handler for vendor-specific login flows.',
    log,
  }
}

async function testBitrix24Webhook(values, _config, log) {
  const webhookUrl = values.BITRIX24_WEBHOOK_URL?.trim()
  const apiToken = values.BITRIX24_API_TOKEN?.trim()
  if (!webhookUrl && !apiToken) {
    logLine(log, 'Missing webhook URL and API token.')
    return { ok: false, message: 'Save webhook URL or API token before testing.', log }
  }
  logLine(log, 'GET user.current via Bitrix24 REST')
  const result = await testBitrix24Connection({ webhookUrl, apiToken })
  if (!result.ok) {
    logLine(log, result.error ?? 'Connection failed')
    return { ok: false, message: result.error ?? 'Bitrix24 connection failed.', log }
  }
  logLine(log, result.message ?? 'OK')
  return { ok: true, message: result.message ?? 'Bitrix24 connection verified.', log }
}

const HANDLERS = {
  bitrix24_webhook: (values, _config, log) => testBitrix24Webhook(values, _config, log),
  anthropic_api: (values, _config, log, emit) => testAnthropic(values, log, emit),
  openai_api: (values, _config, log) => testOpenAi(values, log),
  http_bearer: (values, config, log) => testHttpBearer(values, config, log),
  amazon_sp_api: (values, _config, log, emit) => testAmazonSpApi(values, log, emit),
  portal_reachability: (values, config, log) => testPortalReachability(values, config, log),
  smtp_auth: (values, config, log) => smtpAuthTest(values, config, log),
}

/**
 * @param {string} handlerId
 * @param {Record<string, string>} values
 * @param {Record<string, string>} testConfig
 * @param {(line: string) => void} [onLine]
 */
export async function runCredentialTestHandler(handlerId, values, testConfig, onLine) {
  const log = []
  const handler = HANDLERS[handlerId]
  if (!handler) {
    logLine(log, `No test handler registered for "${handlerId}".`)
    return {
      ok: false,
      message: 'No connection test is configured for this group.',
      log,
    }
  }

  try {
    return await handler(values, testConfig ?? {}, log, onLine)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection test failed.'
    logLine(log, msg)
    return { ok: false, message: redact(msg), log }
  }
}
