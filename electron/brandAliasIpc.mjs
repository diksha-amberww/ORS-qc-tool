import { ipcMain } from 'electron'
import { loadBrandAliasPairs, saveBrandAliasPairs } from './brandAliasStore.mjs'

export function registerBrandAliasIpc() {
  ipcMain.handle('brandAliases:get', async () => {
    const pairs = await loadBrandAliasPairs()
    return { ok: true, pairs }
  })

  ipcMain.handle('brandAliases:save', async (_event, payload) => {
    try {
      const pairs = await saveBrandAliasPairs(payload?.pairs ?? payload ?? [])
      return { ok: true, pairs }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save brand aliases.'
      return { ok: false, error: message }
    }
  })
}
