import type {
  CredentialClearResult,
  CredentialSaveAllResult,
  CredentialSaveResult,
  CredentialsStatusResponse,
  CredentialTestResult,
  CredentialDisplayValuesResponse,
} from './types/credentials'

export interface ElectronCredentialsBridge {
  getStatus: () => Promise<CredentialsStatusResponse>
  getDisplayValues: () => Promise<CredentialDisplayValuesResponse>
  save: (groupId: string, values: Record<string, string>) => Promise<CredentialSaveResult>
  saveAll: (items: { groupId: string; values: Record<string, string> }[]) => Promise<CredentialSaveAllResult>
  clear: (groupId: string) => Promise<CredentialClearResult>
  test: (groupId: string) => Promise<CredentialTestResult>
  encryptionAvailable: () => Promise<boolean>
}

export interface ElectronBridge {
  platform: string
  credentials?: ElectronCredentialsBridge
}

declare global {
  interface Window {
    electronAPI?: ElectronBridge
  }
}

export {}
