import { useCallback, useEffect, useRef, useState } from 'react'
import { Box } from '@mui/material'
import { ThemeContextProvider } from './theme'
import { AiUsageProvider } from './context/AiUsageContext'
import { QcToolConfigProvider } from './context/QcToolConfigContext'
import { BatchDemoProvider, useBatchActions, type StartQcPayload } from './context/BatchDemoContext'
import { ErrorEngineProvider } from './context/ErrorEngineContext'
import { LogsProvider } from './context/LogsContext'
import { BrandAliasProvider } from './context/BrandAliasContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './components/toast'
import { AppHeader } from './components/layout/AppHeader'
import { AppSidebar, type NavItemKey } from './components/layout/AppSidebar'
import { UploadPage } from './pages/UploadPage'
import { LiveOutputPage } from './pages/LiveOutputPage'
import { ExportPage } from './pages/ExportPage'
import { ExportCustomizationPage } from './pages/ExportCustomizationPage'
import { LogsPage } from './pages/LogsPage'
import { SandboxPage } from './pages/SandboxPage'
import { AiCostsPage } from './pages/AiCostsPage'
import { CredentialsPage } from './pages/CredentialsPage'
import { SettingsPage } from './pages/SettingsPage'
import { BrandAliasPage } from './pages/BrandAliasPage'
import { Bitrix24IntegrationPage } from './pages/Bitrix24IntegrationPage'
import { Bitrix24SettingsProvider } from './context/Bitrix24SettingsContext'
import { Bitrix24NotificationBridge } from './context/Bitrix24NotificationBridge'
import { QcLogBridge } from './components/logging/QcLogBridge'

const PERSISTENT_TABS = new Set<NavItemKey>(['upload', 'sandbox'])

/** Sandbox → Live handoff: fade out, brief hold, fade in. */
const SANDBOX_TO_LIVE_FADE_OUT_MS = 320
const SANDBOX_TO_LIVE_HOLD_MS = 60
const SANDBOX_TO_LIVE_FADE_IN_MS = 420
const SANDBOX_TO_LIVE_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'

function AppShell() {
  const [activeTab, setActiveTab] = useState<NavItemKey>('upload')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [contentOpacity, setContentOpacity] = useState(1)
  const [contentTransitionMs, setContentTransitionMs] = useState(SANDBOX_TO_LIVE_FADE_OUT_MS)
  const { start } = useBatchActions()
  const transitionTimersRef = useRef<number[]>([])

  const clearTransitionTimers = useCallback(() => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id))
    transitionTimersRef.current = []
  }, [])

  useEffect(() => () => clearTransitionTimers(), [clearTransitionTimers])

  const handleStartQc = useCallback(
    async (payload: StartQcPayload) => {
      await start(payload)
      setActiveTab('live')
    },
    [start],
  )

  const handleSandboxQcComplete = useCallback(() => {
    clearTransitionTimers()
    setContentTransitionMs(SANDBOX_TO_LIVE_FADE_OUT_MS)
    setContentOpacity(0)

    const switchAt = SANDBOX_TO_LIVE_FADE_OUT_MS + SANDBOX_TO_LIVE_HOLD_MS
    const fadeOutDone = window.setTimeout(() => {
      setActiveTab('live')
      setContentTransitionMs(SANDBOX_TO_LIVE_FADE_IN_MS)
      // Keep opacity 0 for one paint on Live, then ease in.
      const fadeInStart = window.setTimeout(() => {
        setContentOpacity(1)
      }, 24)
      transitionTimersRef.current.push(fadeInStart)
    }, switchAt)
    transitionTimersRef.current.push(fadeOutDone)
  }, [clearTransitionTimers])

  const handleSelectTab = useCallback(
    (tab: NavItemKey) => {
      clearTransitionTimers()
      setContentOpacity(1)
      setActiveTab(tab)
    },
    [clearTransitionTimers],
  )

  const renderPage = useCallback(
    (key: NavItemKey) => {
      switch (key) {
        case 'upload':
          return <UploadPage onStartQc={handleStartQc} />
        case 'live':
          return <LiveOutputPage />
        case 'export':
          return <ExportPage />
        case 'exportCustomize':
          return <ExportCustomizationPage />
        case 'logs':
          return <LogsPage />
        case 'sandbox':
          return <SandboxPage onQcComplete={handleSandboxQcComplete} />
        case 'costs':
          return <AiCostsPage />
        case 'credentials':
          return <CredentialsPage />
        case 'settings':
          return <SettingsPage />
        case 'brandAlias':
          return <BrandAliasPage />
        case 'bitrix24':
          return <Bitrix24IntegrationPage />
      }
    },
    [handleStartQc, handleSandboxQcComplete],
  )

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', bgcolor: 'background.default', color: 'text.primary' }}>
      <AppSidebar
        isOpen={sidebarOpen}
        currentTab={activeTab}
        onSelectTab={handleSelectTab}
        onToggle={() => setSidebarOpen((open) => !open)}
        menuLabel="MAIN MENU"
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <AppHeader />
        <Box
          component="main"
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            position: 'relative',
            opacity: contentOpacity,
            transform: contentOpacity < 1 ? 'translateY(8px)' : 'translateY(0)',
            transition: `opacity ${contentTransitionMs}ms ${SANDBOX_TO_LIVE_EASE}, transform ${contentTransitionMs}ms ${SANDBOX_TO_LIVE_EASE}`,
          }}
        >
          <Box
            sx={{
              display: activeTab === 'upload' ? 'block' : 'none',
              height: '100%',
              overflow: 'hidden',
            }}
            aria-hidden={activeTab !== 'upload'}
          >
            {renderPage('upload')}
          </Box>
          <Box
            sx={{
              display: activeTab === 'sandbox' ? 'block' : 'none',
              height: '100%',
              overflow: 'hidden',
            }}
            aria-hidden={activeTab !== 'sandbox'}
          >
            {renderPage('sandbox')}
          </Box>
          {!PERSISTENT_TABS.has(activeTab) && (
            <Box
              key={activeTab}
              sx={{
                display: 'block',
                height: '100%',
                overflow: 'hidden',
              }}
            >
              {renderPage(activeTab)}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}

function App() {
  return (
    <ThemeContextProvider>
      <ToastProvider>
        <LogsProvider>
          <SettingsProvider>
            <Bitrix24SettingsProvider>
              <QcToolConfigProvider>
                <BrandAliasProvider>
                  <AiUsageProvider>
                    <ErrorEngineProvider>
                      <BatchDemoProvider>
                        <QcLogBridge />
                        <Bitrix24NotificationBridge>
                          <AppShell />
                        </Bitrix24NotificationBridge>
                      </BatchDemoProvider>
                    </ErrorEngineProvider>
                  </AiUsageProvider>
                </BrandAliasProvider>
              </QcToolConfigProvider>
            </Bitrix24SettingsProvider>
          </SettingsProvider>
        </LogsProvider>
      </ToastProvider>
    </ThemeContextProvider>
  )
}

export default App
