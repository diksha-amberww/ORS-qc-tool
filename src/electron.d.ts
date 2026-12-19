import type {
  CredentialClearResult,
  CredentialSaveAllResult,
  CredentialSaveResult,
  CredentialsStatusResponse,
  CredentialTestResult,
  CredentialDisplayValuesResponse,
} from './types/credentials'
import type { ScrapeErrorKind } from './errorEngine/types'
import type { InputRow } from './utils/inputParse'
import type { CustomExcelExportRequest, CustomExcelExportResponse } from './types/customExport'
import type { QcExportRequest, QcExportResponse } from './types/qcExport'
import type {
  QcBatchControlRequest,
  QcBatchControlResponse,
  QcBatchSessionResponse,
  QcStartBatchRequest,
  QcStartBatchResponse,
  QcClearUploadResponse,
  QcValidateRequest,
  QcValidateResponse,
} from './types/qcUpload'
import type { QcProcessRowResponse } from './types/listingExtract'
import type { AppSettings } from './types/settings'
import type { BrandAliasPair } from './types/brandAlias'

export interface ElectronCredentialsBridge {
  getStatus: () => Promise<CredentialsStatusResponse>
  getDisplayValues: () => Promise<CredentialDisplayValuesResponse>
  save: (groupId: string, values: Record<string, string>) => Promise<CredentialSaveResult>
  saveAll: (items: { groupId: string; values: Record<string, string> }[]) => Promise<CredentialSaveAllResult>
  clear: (groupId: string) => Promise<CredentialClearResult>
  test: (groupId: string) => Promise<CredentialTestResult>
  onTestLog?: (callback: (event: { groupId: string; line: string }) => void) => () => void
  encryptionAvailable: () => Promise<boolean>
}

export type QcLiveOutputSnapshotPayload = {
  completed: unknown[]
  runSeq?: number
  currentBatchLabel?: string | null
  startedAt?: number | null
}

export interface ElectronQcLiveOutputBridge {
  get: () => Promise<{ ok: true; snapshot: unknown | null }>
  save: (payload: QcLiveOutputSnapshotPayload) => Promise<{ ok: true } | { ok: false; error: string }>
  clear: () => Promise<{ ok: true } | { ok: false; error: string }>
}

export interface ElectronBrandAliasBridge {
  get: () => Promise<{ ok: true; pairs: BrandAliasPair[] }>
  save: (pairs: BrandAliasPair[]) => Promise<{ ok: true; pairs: BrandAliasPair[] } | { ok: false; error: string }>
}

export type QcProcessRowRequest = {
  row: InputRow
  rowIndex: number
  headless: boolean
  batchLabel?: string
  vendorId: string
  settings: Pick<AppSettings, 'titleSimilarityPercent' | 'imageSimilarityPercent'>
  brandCompanyTable?: BrandAliasPair[]
  brandAliases?: BrandAliasPair[]
}

export type QcPipelineLogPayload = {
  at?: number
  category?: string
  message: string
  detail?: string
  batchLabel?: string
}

export interface ElectronQcBridge {
  clearUpload: () => Promise<QcClearUploadResponse>
  validateUpload: (request: QcValidateRequest) => Promise<QcValidateResponse>
  startBatch: (payload: QcStartBatchRequest) => Promise<QcStartBatchResponse>
  pauseBatch: (payload: QcBatchControlRequest) => Promise<QcBatchControlResponse>
  resumeBatch: (payload: QcBatchControlRequest) => Promise<QcBatchControlResponse>
  stopBatch: (payload: QcBatchControlRequest) => Promise<QcBatchControlResponse>
  getSession: (payload: { sessionId: string }) => Promise<QcBatchSessionResponse>
  exportBatch: (request: QcExportRequest) => Promise<QcExportResponse>
  processRow: (payload: QcProcessRowRequest) => Promise<QcProcessRowResponse>
  onPipelineLog?: (callback: (payload: QcPipelineLogPayload) => void) => () => void
}

export type ElectronVendorScrapePayload = {
  row: InputRow
  rowIndex: number
  headless: boolean
  batchLabel?: string
  vendorLoginRequired: boolean
}

export type ElectronVendorScrapeResponse =
  | { ok: true; extract?: unknown }
  | { ok: false; kind: ScrapeErrorKind; error: string }

export type VendorLoginRequest = {
  vendorLoginRequired: boolean
  reuseSession: boolean
  headless: boolean
  batchLabel?: string
}

export interface ElectronVendorSessionBridge {
  login: (
    request: VendorLoginRequest,
  ) => Promise<{ ok: true; skipped?: boolean; log?: string[] } | { ok: false; error: string; stopped?: boolean; log?: string[] }>
  cancelLogin: () => Promise<{ ok: true; stopped?: boolean }>
  onLoginLog?: (callback: (line: string) => void) => () => void
}

export interface ElectronErrorEngineBridge {
  cancelSession: () => Promise<{ ok: true }>
  relogin: (payload: { attempt: number; vendorLoginRequired?: boolean }) => Promise<
    { ok: true } | { ok: false; error: string }
  >
  executeScrape: (payload: ElectronVendorScrapePayload) => Promise<ElectronVendorScrapeResponse>
}

export type Bitrix24SendMessagePayload = {
  message: string
  dialogId?: string
}

export type Bitrix24SendMessageResult =
  | { ok: true; messageId?: unknown }
  | { ok: false; error: string }

export type Bitrix24TestConnectionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string }

export interface ElectronBitrix24Bridge {
  testConnection: () => Promise<Bitrix24TestConnectionResult>
  sendMessage: (payload: Bitrix24SendMessagePayload) => Promise<Bitrix24SendMessageResult>
}

export interface ElectronExportBridge {
  generateCustomExcel: (request: CustomExcelExportRequest) => Promise<CustomExcelExportResponse>
}

export interface ElectronBridge {
  platform: string
  qc?: ElectronQcBridge
  vendorSession?: ElectronVendorSessionBridge
  errorEngine?: ElectronErrorEngineBridge
  credentials?: ElectronCredentialsBridge
  qcLiveOutput?: ElectronQcLiveOutputBridge
  brandAliases?: ElectronBrandAliasBridge
  bitrix24?: ElectronBitrix24Bridge
  export?: ElectronExportBridge
}

declare global {
  interface Window {
    electronAPI?: ElectronBridge
  }
}

export {}
