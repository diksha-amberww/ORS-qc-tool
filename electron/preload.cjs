const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  qc: {
    validateUpload: (request) => ipcRenderer.invoke('qc:validateUpload', request),
    startBatch: (payload) => ipcRenderer.invoke('qc:startBatch', payload),
    pauseBatch: (payload) => ipcRenderer.invoke('qc:pauseBatch', payload),
    resumeBatch: (payload) => ipcRenderer.invoke('qc:resumeBatch', payload),
    stopBatch: (payload) => ipcRenderer.invoke('qc:stopBatch', payload),
    completeBatch: (payload) => ipcRenderer.invoke('qc:completeBatch', payload),
    getSessionMeta: (payload) => ipcRenderer.invoke('qc:getSessionMeta', payload),
    getSession: (payload) => ipcRenderer.invoke('qc:getSession', payload),
    clearUpload: () => ipcRenderer.invoke('qc:clearUpload'),
    exportBatch: (request) => ipcRenderer.invoke('qc:exportBatch', request),
    processRow: (payload) => ipcRenderer.invoke('qc:processRow', payload),
    onPipelineLog: (callback) => {
      const listener = (_event, payload) => {
        if (typeof callback !== 'function' || !payload || typeof payload.message !== 'string') return
        callback(payload)
      }
      ipcRenderer.on('qc:pipelineLog', listener)
      return () => ipcRenderer.removeListener('qc:pipelineLog', listener)
    },
  },
  vendorSession: {
    login: (request) => ipcRenderer.invoke('vendorSession:login', request),
    cancelLogin: () => ipcRenderer.invoke('vendorSession:cancelLogin'),
    onLoginLog: (callback) => {
      const listener = (_event, line) => {
        if (typeof callback === 'function' && typeof line === 'string') callback(line)
      }
      ipcRenderer.on('vendorSession:loginLog', listener)
      return () => ipcRenderer.removeListener('vendorSession:loginLog', listener)
    },
  },
  errorEngine: {
    cancelSession: () => ipcRenderer.invoke('errorEngine:cancelSession'),
    relogin: (payload) => ipcRenderer.invoke('errorEngine:relogin', payload),
    executeScrape: (payload) => ipcRenderer.invoke('errorEngine:executeScrape', payload),
  },
  credentials: {
    getStatus: () => ipcRenderer.invoke('credentials:getStatus'),
    getDisplayValues: () => ipcRenderer.invoke('credentials:getDisplayValues'),
    save: (groupId, values) => ipcRenderer.invoke('credentials:save', { groupId, values }),
    saveAll: (items) => ipcRenderer.invoke('credentials:saveAll', { items }),
    clear: (groupId) => ipcRenderer.invoke('credentials:clear', { groupId }),
    test: (groupId) => ipcRenderer.invoke('credentials:test', { groupId }),
    onTestLog: (callback) => {
      const listener = (_event, payload) => {
        if (typeof callback !== 'function' || !payload || typeof payload.line !== 'string') return
        callback({ groupId: String(payload.groupId ?? ''), line: payload.line })
      }
      ipcRenderer.on('credentials:testLog', listener)
      return () => ipcRenderer.removeListener('credentials:testLog', listener)
    },
    encryptionAvailable: () => ipcRenderer.invoke('credentials:encryptionAvailable'),
  },
  qcLiveOutput: {
    getStats: () => ipcRenderer.invoke('qcLiveOutput:getStats'),
    startBatchMeta: (payload) => ipcRenderer.invoke('qcLiveOutput:startBatchMeta', payload),
    appendRow: (payload) => ipcRenderer.invoke('qcLiveOutput:appendRow', payload),
    getPage: (payload) => ipcRenderer.invoke('qcLiveOutput:getPage', payload),
    getDetail: (payload) => ipcRenderer.invoke('qcLiveOutput:getDetail', payload),
    getPreviewDetails: (payload) => ipcRenderer.invoke('qcLiveOutput:getPreviewDetails', payload),
    clear: () => ipcRenderer.invoke('qcLiveOutput:clear'),
  },
  qcLogs: {
    appendBatch: (entries) => ipcRenderer.invoke('qcLogs:appendBatch', { entries }),
    getPage: (payload) => ipcRenderer.invoke('qcLogs:getPage', payload),
    getFiltered: (payload) => ipcRenderer.invoke('qcLogs:getFiltered', payload),
    clear: () => ipcRenderer.invoke('qcLogs:clear'),
    onFlushed: (callback) => {
      const listener = (_event, payload) => {
        if (typeof callback === 'function') callback(payload)
      }
      ipcRenderer.on('qcLogs:flushed', listener)
      return () => ipcRenderer.removeListener('qcLogs:flushed', listener)
    },
  },
  brandAliases: {
    get: () => ipcRenderer.invoke('brandAliases:get'),
    save: (pairs) => ipcRenderer.invoke('brandAliases:save', { pairs }),
  },
  bitrix24: {
    testConnection: () => ipcRenderer.invoke('bitrix24:testConnection'),
    sendMessage: (payload) => ipcRenderer.invoke('bitrix24:sendMessage', payload),
  },
  export: {
    generateCustomExcel: (request) => ipcRenderer.invoke('export:generateCustomExcel', request),
  },
})
