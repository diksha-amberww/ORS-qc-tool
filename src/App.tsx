import { useState, type ReactNode } from 'react'
import { Box } from '@mui/material'
import { ThemeContextProvider } from './theme'
import { AiUsageProvider } from './context/AiUsageContext'
import { QcToolConfigProvider } from './context/QcToolConfigContext'
import { BatchDemoProvider, useBatchDemo } from './context/BatchDemoContext'
import { LogsProvider } from './context/LogsContext'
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

function AppShell() {
  const [activeTab, setActiveTab] = useState<NavItemKey>('upload')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const { start } = useBatchDemo()

  const pages: Record<NavItemKey, ReactNode> = {
    upload: (
      <UploadPage
        onStartQc={() => {
          start()
          setActiveTab('live')
        }}
      />
    ),
    live: <LiveOutputPage />,
    export: <ExportPage />,
    logs: <LogsPage />,
    sandbox: <SandboxPage />,
    costs: <AiCostsPage />,
    credentials: <CredentialsPage />,
    settings: <SettingsPage />,
  }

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
        <Box component="main" sx={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {pages[activeTab]}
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
              <AiUsageProvider>
                <BatchDemoProvider>
                  <AppShell />
                </BatchDemoProvider>
              </AiUsageProvider>
            </QcToolConfigProvider>
          </SettingsProvider>
        </LogsProvider>
      </ToastProvider>
    </ThemeContextProvider>
  )
}

export default App
