import { useCallback, useMemo, useState } from 'react'
import { Box } from '@mui/material'
import { ThemeContextProvider } from './theme'
import { AiUsageProvider } from './context/AiUsageContext'
import { QcToolConfigProvider } from './context/QcToolConfigContext'
import { BatchDemoProvider, useBatchDemo } from './context/BatchDemoContext'
import { LogsProvider } from './context/LogsContext'
import { BrandAliasProvider } from './context/BrandAliasContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './components/toast'
import { AppHeader } from './components/layout/AppHeader'
import { AppSidebar, type NavItemKey } from './components/layout/AppSidebar'
import { UploadPage } from './pages/UploadPage'
import { LiveOutputPage } from './pages/LiveOutputPage'
import { ExportPage } from './pages/ExportPage'
import { LogsPage } from './pages/LogsPage'
import { SandboxPage } from './pages/SandboxPage'
import { AiCostsPage } from './pages/AiCostsPage'
import { CredentialsPage } from './pages/CredentialsPage'
import { SettingsPage } from './pages/SettingsPage'
import { BrandAliasPage } from './pages/BrandAliasPage'

const NAV_KEYS: NavItemKey[] = [
  'upload',
  'live',
  'export',
  'logs',
  'sandbox',
  'costs',
  'credentials',
  'settings',
  'brandAlias',
]

function AppShell() {
  const [activeTab, setActiveTab] = useState<NavItemKey>('upload')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const { start } = useBatchDemo()

  const handleStartQc = useCallback(() => {
    start()
    setActiveTab('live')
  }, [start])

  const pageNodes = useMemo(
    () => ({
      upload: <UploadPage onStartQc={handleStartQc} />,
      live: <LiveOutputPage />,
      export: <ExportPage />,
      logs: <LogsPage />,
      sandbox: <SandboxPage />,
      costs: <AiCostsPage />,
      credentials: <CredentialsPage />,
      settings: <SettingsPage />,
      brandAlias: <BrandAliasPage />,
    }),
    [handleStartQc],
  )

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', bgcolor: 'background.default', color: 'text.primary' }}>
      <AppSidebar
        isOpen={sidebarOpen}
        currentTab={activeTab}
        onSelectTab={setActiveTab}
        onToggle={() => setSidebarOpen((open) => !open)}
        menuLabel="MAIN MENU"
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <AppHeader />
        <Box component="main" sx={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
          {NAV_KEYS.map((key) => (
            <Box
              key={key}
              sx={{
                display: activeTab === key ? 'block' : 'none',
                height: '100%',
                overflow: 'hidden',
              }}
              aria-hidden={activeTab !== key}
            >
              {pageNodes[key]}
            </Box>
          ))}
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
            <QcToolConfigProvider>
              <BrandAliasProvider>
                <AiUsageProvider>
                  <BatchDemoProvider>
                    <AppShell />
                  </BatchDemoProvider>
                </AiUsageProvider>
              </BrandAliasProvider>
            </QcToolConfigProvider>
          </SettingsProvider>
        </LogsProvider>
      </ToastProvider>
    </ThemeContextProvider>
  )
}

export default App
