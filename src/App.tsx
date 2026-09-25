import { useState, type ReactNode } from 'react'
import { Box } from '@mui/material'
import { ThemeContextProvider } from './theme'
import { BatchDemoProvider } from './context/BatchDemoContext'
import { AppHeader } from './components/layout/AppHeader'
import { AppSidebar, type NavItemKey } from './components/layout/AppSidebar'
import { UploadPage } from './pages/UploadPage'
import { LiveOutputPage } from './pages/LiveOutputPage'
import { ExportPage } from './pages/ExportPage'
import { LogsPage } from './pages/LogsPage'
import { SandboxPage } from './pages/SandboxPage'
import { AiCostsPage } from './pages/AiCostsPage'
import { SettingsPage } from './pages/SettingsPage'

const pages: Record<NavItemKey, ReactNode> = {
  upload: <UploadPage />,
  live: <LiveOutputPage />,
  export: <ExportPage />,
  logs: <LogsPage />,
  sandbox: <SandboxPage />,
  costs: <AiCostsPage />,
  settings: <SettingsPage />,
}

function App() {
  const [activeTab, setActiveTab] = useState<NavItemKey>('upload')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  return (
    <ThemeContextProvider>
      <BatchDemoProvider>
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
      </BatchDemoProvider>
    </ThemeContextProvider>
  )
}

export default App
