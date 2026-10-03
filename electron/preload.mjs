import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  credentials: {
    getStatus: () => ipcRenderer.invoke('credentials:getStatus'),
    getDisplayValues: () => ipcRenderer.invoke('credentials:getDisplayValues'),
    save: (groupId, values) => ipcRenderer.invoke('credentials:save', { groupId, values }),
    saveAll: (items) => ipcRenderer.invoke('credentials:saveAll', { items }),
    clear: (groupId) => ipcRenderer.invoke('credentials:clear', { groupId }),
    test: (groupId) => ipcRenderer.invoke('credentials:test', { groupId }),
    encryptionAvailable: () => ipcRenderer.invoke('credentials:encryptionAvailable'),
  },
})
