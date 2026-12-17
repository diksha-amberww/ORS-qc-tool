import { BrowserWindow } from 'electron'
import { CredentialDecryptError, getDecryptedValues } from '../credentialsStore.mjs'

const DEFAULT_PORTAL_URL = 'https://www.orsnasco.com/'
const CREDENTIAL_KEYS = ['QC_PORTAL_URL', 'QC_PORTAL_USERNAME', 'QC_PORTAL_PASSWORD']
const LOGIN_TIMEOUT_MS = 90_000
const PAGE_LOAD_TIMEOUT_MS = 20_000
const EXEC_JS_TIMEOUT_MS = 12_000

/** @type {BrowserWindow | null} */
let activeLoginWindow = null
let loginAbortRequested = false
let loginRunId = 0

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function formatLogTime(date = new Date()) {
  return date.toISOString().slice(11, 23)
}

/**
 * @param {'SUCCESS' | 'FAILED' | 'WAITING'} status
 * @param {string} message
 * @param {string} [reason]
 */
export function formatLoginLogLine(status, message, reason) {
  const extra = reason ? ` — ${reason}` : ''
  return `[${formatLogTime()}] ${status} — ${message}${extra}`
}

function normalizePortalUrl(raw) {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return DEFAULT_PORTAL_URL
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    // Always use site origin homepage for the screenshot flow (not /spcu/login).
    url.pathname = '/'
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return DEFAULT_PORTAL_URL
  }
}

function isAbortForRun(runId) {
  return loginAbortRequested || runId !== loginRunId
}

function stoppedResult() {
  return { ok: false, error: 'Vendor login stopped.', stopped: true }
}

function closeLoginWindow() {
  if (activeLoginWindow && !activeLoginWindow.isDestroyed()) {
    try {
      activeLoginWindow.webContents.stop()
      activeLoginWindow.destroy()
    } catch {
      // ignore
    }
  }
  activeLoginWindow = null
}

export function cancelOrsNascoVisibleLogin() {
  loginAbortRequested = true
  loginRunId += 1
  closeLoginWindow()
  return { ok: true, stopped: true }
}

async function delayAbortable(ms, runId) {
  const chunk = 50
  let left = ms
  while (left > 0) {
    if (isAbortForRun(runId)) throw new Error('Vendor login stopped.')
    await delay(Math.min(chunk, left))
    left -= chunk
  }
}

/**
 * @param {(status: 'SUCCESS' | 'FAILED' | 'WAITING', message: string, reason?: string) => void} emit
 */
function makeLogger(emit) {
  return (status, message, reason) => {
    emit(status, message, reason)
  }
}

async function execJs(win, expression, runId, log, timeoutMs = EXEC_JS_TIMEOUT_MS) {
  if (isAbortForRun(runId) || win.isDestroyed()) throw new Error('Vendor login stopped.')
  let settled = false
  const first = async (promise) => {
    try {
      const value = await promise
      settled = true
      return value
    } catch (err) {
      settled = true
      throw err
    }
  }
  return Promise.race([
    first(win.webContents.executeJavaScript(expression, true)),
    (async () => {
      while (!settled && !isAbortForRun(runId) && !win.isDestroyed()) await delay(40)
      if (settled) return undefined
      throw new Error('Vendor login stopped.')
    })(),
    (async () => {
      await delay(timeoutMs)
      if (settled) return undefined
      log?.('FAILED', 'Page script timed out', `${timeoutMs}ms waiting for executeJavaScript`)
      throw new Error(`Page script timed out after ${timeoutMs}ms.`)
    })(),
  ])
}

/**
 * After loadURL, do not wait for another did-finish-load (it often never fires again
 * while isLoading() is still true because of trackers). Prefer idle, then timeout.
 */
function waitForPageReady(win, runId, log, timeoutMs = PAGE_LOAD_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (isAbortForRun(runId)) {
      reject(new Error('Vendor login stopped.'))
      return
    }
    if (win.isDestroyed()) {
      reject(new Error('Vendor login window was closed.'))
      return
    }
    if (!win.webContents.isLoading()) {
      log('SUCCESS', 'Page loading status', 'Document is idle (isLoading=false)')
      resolve({ timedOut: false })
      return
    }

    log('WAITING', 'Page still loading after navigation', `timeout ${timeoutMs}ms — will continue if idle or on timeout`)
    let settled = false

    const finish = (timedOut, reason) => {
      if (settled) return
      settled = true
      cleanup()
      if (isAbortForRun(runId)) {
        reject(new Error('Vendor login stopped.'))
        return
      }
      if (timedOut) {
        log(
          'FAILED',
          'Page loading timeout',
          `${reason}. Homepage may still be usable; continuing login steps.`,
        )
      } else {
        log('SUCCESS', 'Page loading status', reason)
      }
      resolve({ timedOut })
    }

    const onStop = () => finish(false, 'did-stop-loading')
    const onFinish = () => finish(false, 'did-finish-load')
    const onFail = (_event, errorCode, errorDescription, url, isMainFrame) => {
      const target = String(url || '')
      if (isMainFrame === false) {
        log(
          'FAILED',
          'Subframe load error',
          `${errorCode}: ${errorDescription} (${target.slice(0, 160)})`,
        )
        return
      }
      if (settled) return
      settled = true
      cleanup()
      if (isAbortForRun(runId)) reject(new Error('Vendor login stopped.'))
      else {
        log('FAILED', 'Homepage main frame failed', `${errorCode}: ${errorDescription}`)
        reject(new Error(`Failed to load vendor portal (${errorCode}): ${errorDescription}`))
      }
    }

    const timer = setTimeout(() => {
      finish(true, `no did-stop-loading within ${timeoutMs}ms (isLoading=${win.webContents.isLoading()})`)
    }, timeoutMs)

    const poll = setInterval(() => {
      if (win.isDestroyed()) return
      if (!win.webContents.isLoading()) finish(false, 'isLoading became false')
    }, 150)

    const cleanup = () => {
      clearTimeout(timer)
      clearInterval(poll)
      win.webContents.removeListener('did-stop-loading', onStop)
      win.webContents.removeListener('did-finish-load', onFinish)
      win.webContents.removeListener('did-fail-load', onFail)
    }

    win.webContents.once('did-stop-loading', onStop)
    win.webContents.once('did-finish-load', onFinish)
    win.webContents.on('did-fail-load', onFail)
  })
}

function attachDiagnostics(win, runId, log) {
  const wc = win.webContents
  const onConsole = (...args) => {
    if (isAbortForRun(runId)) return
    const first = args[0]
    let level
    let message
    if (first && typeof first === 'object' && 'message' in first) {
      level = first.level
      message = first.message
    } else {
      level = args[1]
      message = args[2]
    }
    if (Number(level) < 2) return
    const text = String(message ?? '').slice(0, 240)
    const status = Number(level) >= 3 ? 'FAILED' : 'WAITING'
    log(status, Number(level) >= 3 ? 'Browser console error' : 'Browser console warning', text)
  }
  const onFail = (_event, errorCode, errorDescription, url, isMainFrame) => {
    if (isAbortForRun(runId)) return
    log(
      'FAILED',
      isMainFrame === false ? 'Network subframe error' : 'Network main-frame error',
      `${errorCode}: ${errorDescription} (${String(url || '').slice(0, 160)})`,
    )
  }
  let netListen = true
  const onNetErr = (details) => {
    if (!netListen || isAbortForRun(runId)) return
    const err = String(details?.error || '')
    if (err === 'net::ERR_ABORTED' || err === 'net::ERR_CACHE_MISS') return
    log(
      'FAILED',
      'Network error',
      `${err} ${details?.resourceType || ''} ${String(details?.url || '').slice(0, 140)}`,
    )
  }

  wc.on('console-message', onConsole)
  wc.on('did-fail-load', onFail)
  try {
    wc.session.webRequest.onErrorOccurred({ urls: ['*://*/*'] }, onNetErr)
  } catch {
    // ignore
  }

  return () => {
    netListen = false
    try {
      wc.removeListener('console-message', onConsole)
      wc.removeListener('did-fail-load', onFail)
    } catch {
      // ignore
    }
  }
}

const COOKIE_DISMISS_JS = `(() => {
  const textOf = (el) => (el?.innerText || el?.textContent || el?.value || '').replace(/\\s+/g, ' ').trim();
  const forceClick = (el) => {
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    if (typeof el.click === 'function') el.click();
    return true;
  };

  const accept = [...document.querySelectorAll('button, a, input[type="button"], input[type="submit"]')].find((el) => {
    const t = textOf(el);
    return /^accept$/i.test(t) || (/\\baccept\\b/i.test(t) && !/settings|cookie settings/i.test(t) && t.length < 20);
  });
  let clickedAccept = false;
  if (accept) clickedAccept = forceClick(accept);

  const remainingAccept = [...document.querySelectorAll('button, a')].some((el) => {
    const t = textOf(el);
    const r = el.getBoundingClientRect();
    return /^accept$/i.test(t) && r.width > 0 && r.height > 0;
  });
  const cookieCopy = /we use cookies on our website/i.test(document.body?.innerText || '');
  return { clickedAccept, remainingAccept, cookieCopy };
})()`

async function dismissCookieBanner(win, runId, log) {
  return execJs(win, COOKIE_DISMISS_JS, runId, log)
}

async function waitUntilCookiesCleared(win, runId, log, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs
  let attempt = 0
  while (Date.now() < deadline) {
    if (isAbortForRun(runId)) throw new Error('Vendor login stopped.')
    attempt += 1
    log('WAITING', 'Cookie ACCEPT banner search', `attempt ${attempt}`)
    const result = await dismissCookieBanner(win, runId, log)
    if (result?.clickedAccept) {
      log('SUCCESS', 'Cookie ACCEPT click', 'ACCEPT control clicked')
    }
    if (!result?.remainingAccept) {
      log('SUCCESS', 'Cookie ACCEPT banner', result?.cookieCopy ? 'ACCEPT no longer visible' : 'No ACCEPT banner found')
      return true
    }
    log('WAITING', 'Cookie ACCEPT still visible', 'retrying')
    await delayAbortable(300, runId)
  }
  await dismissCookieBanner(win, runId, log)
  log('FAILED', 'Cookie ACCEPT banner', `Still visible after ${timeoutMs}ms; continuing to Account click`)
  return false
}

async function checkLoginSuccess(win, runId, log) {
  return execJs(
    win,
    `(() => {
      const textOf = (el) => (el?.innerText || el?.textContent || '').replace(/\\s+/g, ' ').trim();
      const visible = (el) => {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const logout = [...document.querySelectorAll('a, button, span')].find(
        (el) => /^Logout$/i.test(textOf(el)) && visible(el),
      );
      if (logout) return { ok: true, via: 'logout' };

      const guestLink = [...document.querySelectorAll('a')].some(
        (el) => /Register OR Sign in/i.test(textOf(el)) && visible(el),
      );
      if (guestLink) return { ok: false };

      const emailEl = [...document.querySelectorAll('a, span, div')].find((el) => {
        const t = textOf(el);
        return t.includes('@') && t.length < 80 && visible(el) && !/your\\.email@company\\.com/i.test(t);
      });
      if (emailEl) return { ok: true, via: 'account-email' };
      return { ok: false };
    })()`,
    runId,
    log,
  )
}

async function isWelcomeBackModalOpen(win, runId, log) {
  return execJs(
    win,
    `(() => {
      const panel = document.querySelector('.ch-account__panel');
      const opened = Boolean(panel?.classList?.contains('ch-account__panel--opened'));
      const title = [...document.querySelectorAll('.ch-account__panel-title')].some((el) =>
        /^WELCOME BACK!$/i.test((el.innerText || '').trim()),
      );
      const email = document.querySelector(
        '.ch-account__panel--opened input[name="userName"], form.ch-account__form input[name="userName"]',
      );
      let emailVisible = false;
      if (email) {
        const r = email.getBoundingClientRect();
        const style = window.getComputedStyle(email);
        emailVisible = style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      }
      return {
        open: Boolean(opened && (title || emailVisible)) || Boolean(emailVisible),
        opened,
        title,
        emailVisible,
      };
    })()`,
    runId,
    log,
  )
}

async function findAccountLink(win, runId, log) {
  return execJs(
    win,
    `(() => {
      const visible = (el) => {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const link =
        document.querySelector('a.ch-account__link') ||
        [...document.querySelectorAll('a')].find((a) => /Register OR Sign in/i.test((a.textContent || '').trim()));
      if (!link) return { found: false, visible: false };
      return { found: true, visible: visible(link), text: (link.textContent || '').replace(/\\s+/g, ' ').trim() };
    })()`,
    runId,
    log,
  )
}

/** Working method: DOM click on Account → Register OR Sign in (no href; Kodaris JS handler). */
async function clickAccountRegisterOrSignIn(win, runId, log) {
  const clicked = await execJs(
    win,
    `(() => {
      const forceClick = (el) => {
        if (!el) return false;
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        if (typeof el.click === 'function') el.click();
        return true;
      };
      const link =
        document.querySelector('a.ch-account__link') ||
        [...document.querySelectorAll('a')].find((a) => /Register OR Sign in/i.test((a.textContent || '').trim()));
      return forceClick(link);
    })()`,
    runId,
    log,
  )
  return Boolean(clicked)
}

async function fillModalAndSignIn(win, email, password, runId, log) {
  return execJs(
    win,
    `(() => {
      const emailValue = ${JSON.stringify(email)};
      const passwordValue = ${JSON.stringify(password)};
      const root = document.querySelector('.ch-account__panel--opened') || document.querySelector('.ch-account__panel') || document;
      const emailInput =
        root.querySelector('input[name="userName"]') ||
        document.querySelector('form.ch-account__form input[name="userName"]');
      const passwordInput =
        root.querySelector('input[name="password"][type="password"]') ||
        document.querySelector('form.ch-account__form input[name="password"]');
      const submit =
        root.querySelector('button.ch-account__submit') ||
        [...root.querySelectorAll('button')].find((b) => /^SIGN IN$/i.test((b.innerText || '').trim())) ||
        document.querySelector('button.ch-account__submit');

      const emailRect = emailInput ? emailInput.getBoundingClientRect() : null;
      const passwordRect = passwordInput ? passwordInput.getBoundingClientRect() : null;
      const emailVisible = Boolean(emailRect && emailRect.width > 0 && emailRect.height > 0);
      const passwordVisible = Boolean(passwordRect && passwordRect.width > 0 && passwordRect.height > 0);

      if (!emailInput || !passwordInput || !submit) {
        return {
          ok: false,
          reason: 'modal-form-missing',
          emailFound: Boolean(emailInput),
          passwordFound: Boolean(passwordInput),
          submitFound: Boolean(submit),
          emailVisible,
          passwordVisible,
        };
      }

      const setValue = (input, value) => {
        const proto = window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        input.focus();
        if (setter) setter.call(input, value);
        else input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setValue(emailInput, emailValue);
      setValue(passwordInput, passwordValue);
      submit.click();
      return {
        ok: true,
        emailFound: true,
        passwordFound: true,
        submitFound: true,
        emailVisible,
        passwordVisible,
      };
    })()`,
    runId,
    log,
  )
}

async function loadHomepage(win, homeUrl, runId, log) {
  log('WAITING', 'Homepage navigation started', homeUrl)
  const loadPromise = win.loadURL(homeUrl)
  const outcome = await Promise.race([
    loadPromise.then(() => 'resolved').catch((err) => {
      throw err
    }),
    (async () => {
      await delayAbortable(PAGE_LOAD_TIMEOUT_MS, runId)
      return 'timeout'
    })(),
  ])

  if (outcome === 'timeout') {
    const current = win.isDestroyed() ? '' : win.webContents.getURL()
    log(
      'FAILED',
      'Homepage navigation timeout',
      `loadURL did not settle in ${PAGE_LOAD_TIMEOUT_MS}ms (url=${current || 'unknown'}). Continuing if homepage is painted.`,
    )
  } else {
    log('SUCCESS', 'Homepage navigation completed', win.webContents.getURL())
  }

  await waitForPageReady(win, runId, log, PAGE_LOAD_TIMEOUT_MS)
}

/**
 * Exact screenshot flow:
 * 1) Open https://www.orsnasco.com/
 * 2) Cookie ACCEPT if shown, then click Account → Register OR Sign in
 * 3) WELCOME BACK! modal
 * 4) Enter Email + Password
 * 5) Click SIGN IN
 * 6) Confirm Logout or signed-in email
 *
 * @param {(line: string) => void} [onLogLine]
 */
export async function performOrsNascoVisibleLogin(onLogLine) {
  loginAbortRequested = false
  const runId = ++loginRunId
  const lines = []
  const emit = (status, message, reason) => {
    const line = formatLoginLogLine(status, message, reason)
    lines.push(line)
    try {
      onLogLine?.(line)
    } catch {
      // ignore renderer errors
    }
  }
  const log = makeLogger(emit)

  let values
  try {
    values = await getDecryptedValues(CREDENTIAL_KEYS)
  } catch (err) {
    const message =
      err instanceof CredentialDecryptError
        ? 'Saved Vendor portal password can no longer be read. Enter it again on Credentials, then save.'
        : err instanceof Error
          ? err.message
          : 'Could not read saved Vendor Credentials.'
    log('FAILED', 'Saved credentials', message)
    return { ok: false, error: message, log: lines }
  }
  const email = String(values.QC_PORTAL_USERNAME ?? '').trim()
  const password = String(values.QC_PORTAL_PASSWORD ?? '').trim()
  const homeUrl = normalizePortalUrl(values.QC_PORTAL_URL || DEFAULT_PORTAL_URL)

  if (!email || !password) {
    log('FAILED', 'Saved credentials', 'Email and Password are not saved on the Credentials page')
    return {
      ok: false,
      error: 'Save Vendor Credentials (Email and Password) on the Credentials page before login.',
      log: lines,
    }
  }
  log('SUCCESS', 'Saved credentials', 'Email and password are present (values not logged)')

  if (isAbortForRun(runId)) {
    log('FAILED', 'Login aborted', 'STOP before browser launch')
    return { ...stoppedResult(), log: lines }
  }

  let detachDiagnostics = () => {}

  try {
    if (activeLoginWindow && !activeLoginWindow.isDestroyed()) {
      log('WAITING', 'Browser launch', 'Reusing existing vendor login window')
      activeLoginWindow.focus()
      log('SUCCESS', 'Browser launch completed', 'Existing window focused')
    } else {
      log('WAITING', 'Browser launch started', 'Opening visible ORS NASCO window')
      activeLoginWindow = new BrowserWindow({
        width: 1280,
        height: 900,
        show: true,
        autoHideMenuBar: true,
        title: 'ORS NASCO — Vendor Login',
        backgroundColor: '#ffffff',
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: false,
          partition: 'persist:ors-nasco-vendor',
        },
      })
      activeLoginWindow.on('closed', () => {
        activeLoginWindow = null
      })
      log('SUCCESS', 'Browser launch completed', 'Visible window created')
    }

    const win = activeLoginWindow
    detachDiagnostics = attachDiagnostics(win, runId, log)

    await loadHomepage(win, homeUrl, runId, log)
    await delayAbortable(400, runId)

    await waitUntilCookiesCleared(win, runId, log, 15_000)
    await delayAbortable(300, runId)

    const already = await checkLoginSuccess(win, runId, log)
    if (already?.ok) {
      log('SUCCESS', 'Login verification result', `Already signed in (${already.via})`)
      win.focus()
      return { ok: true, log: lines }
    }
    log('WAITING', 'Login verification', 'Not signed in yet — opening Account modal')

    let modal = await isWelcomeBackModalOpen(win, runId, log)
    let openAttempts = 0
    while (!modal?.open && openAttempts < 25) {
      if (isAbortForRun(runId)) {
        log('FAILED', 'Login aborted', 'STOP during Account click')
        return { ...stoppedResult(), log: lines }
      }
      await dismissCookieBanner(win, runId, log)
      const found = await findAccountLink(win, runId, log)
      if (!found?.found) {
        log('FAILED', 'Account button search', 'Register OR Sign in link not in DOM')
      } else if (!found.visible) {
        log('FAILED', 'Account button search', 'Register OR Sign in found but not visible')
      } else {
        log('SUCCESS', 'Account button search', found.text || 'Register OR Sign in visible')
      }
      const clicked = await clickAccountRegisterOrSignIn(win, runId, log)
      log(
        clicked ? 'SUCCESS' : 'FAILED',
        'Register OR Sign in click result',
        clicked ? 'DOM click dispatched on Account link' : 'Click did not run (control missing)',
      )
      await delayAbortable(500, runId)
      modal = await isWelcomeBackModalOpen(win, runId, log)
      if (modal?.open) {
        log('SUCCESS', 'Login modal detection result', 'WELCOME BACK! panel is open')
        break
      }
      openAttempts += 1
      log('WAITING', 'Login modal detection result', `Not open yet — retry ${openAttempts}/25`)
    }

    if (!modal?.open) {
      log('FAILED', 'Login modal detection result', 'WELCOME BACK! modal did not open')
      return {
        ok: false,
        error:
          'Could not open Account → Register OR Sign in (WELCOME BACK! modal). Dismiss cookies with ACCEPT if shown, then try again.',
        log: lines,
      }
    }

    if (isAbortForRun(runId)) {
      log('FAILED', 'Login aborted', 'STOP after modal opened')
      return { ...stoppedResult(), log: lines }
    }

    log('WAITING', 'Email and password field detection', 'Looking for userName and password inputs (values not logged)')
    const submitted = await fillModalAndSignIn(win, email, password, runId, log)
    if (!submitted?.emailFound) log('FAILED', 'Email field detection', 'input[name=userName] not found')
    else log(submitted.emailVisible ? 'SUCCESS' : 'FAILED', 'Email field detection', submitted.emailVisible ? 'Visible' : 'Found but not visible')
    if (!submitted?.passwordFound) log('FAILED', 'Password field detection', 'password input not found')
    else log(submitted.passwordVisible ? 'SUCCESS' : 'FAILED', 'Password field detection', submitted.passwordVisible ? 'Visible' : 'Found but not visible')

    if (!submitted?.ok) {
      log('FAILED', 'Credential filling status', submitted?.reason || 'modal-form-missing')
      return {
        ok: false,
        error: 'WELCOME BACK! modal opened, but Email/Password/SIGN IN controls were not found.',
        log: lines,
      }
    }
    log('SUCCESS', 'Credential filling status', 'Email and password filled (values not logged)')
    log(
      submitted.submitFound ? 'SUCCESS' : 'FAILED',
      'SIGN IN click result',
      submitted.submitFound ? 'SIGN IN clicked' : 'SIGN IN button not found',
    )

    log('WAITING', 'Login verification result', `Polling for Logout or signed-in email (up to ${LOGIN_TIMEOUT_MS}ms)`)
    const deadline = Date.now() + LOGIN_TIMEOUT_MS
    let lastVerifyLog = 0
    while (Date.now() < deadline) {
      if (isAbortForRun(runId) || win.isDestroyed()) {
        log('FAILED', 'Login aborted', 'STOP during verification')
        closeLoginWindow()
        return { ...stoppedResult(), log: lines }
      }
      const success = await checkLoginSuccess(win, runId, log)
      if (success?.ok) {
        log('SUCCESS', 'Login verification result', `Signed in (${success.via})`)
        win.focus()
        return { ok: true, log: lines }
      }
      if (Date.now() - lastVerifyLog >= 2000) {
        log('WAITING', 'Login verification result', 'Logout / signed-in email not visible yet')
        lastVerifyLog = Date.now()
      }
      await delayAbortable(400, runId)
    }

    if (isAbortForRun(runId)) {
      log('FAILED', 'Login aborted', 'STOP after verification timeout')
      closeLoginWindow()
      return { ...stoppedResult(), log: lines }
    }

    log('FAILED', 'Login verification result', 'Timed out waiting for Logout / signed-in email')
    return {
      ok: false,
      error:
        'Signed in was submitted, but Logout / signed-in email was not detected in time. Check credentials and try again.',
      log: lines,
    }
  } catch (err) {
    if (isAbortForRun(runId) || /stopped/i.test(err instanceof Error ? err.message : '')) {
      log('FAILED', 'Login aborted', 'STOP — vendor login automation cancelled')
      closeLoginWindow()
      return { ...stoppedResult(), log: lines }
    }
    const message = err instanceof Error ? err.message : 'Vendor login failed.'
    log('FAILED', 'Vendor login failed', message)
    return { ok: false, error: message, log: lines }
  } finally {
    try {
      detachDiagnostics()
    } catch {
      // ignore
    }
  }
}
