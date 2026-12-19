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
  QcBatchSessionMetaResponse,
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
import type { LiveOutputFilter, LiveOutputRowSummary, LiveOutputStats, QcResult } from './types/qc'
import type { QcLogEntry } from './types/log'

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

export type QcLiveOutputMetaPatch = {
  runSeq?: number
  currentBatchLabel?: string | null
  startedAt?: number | null
  batchLabel?: string | null
  source?: string
}

export interface ElectronQcLiveOutputBridge {
  getStats: () => Promise<{ ok: true; stats: LiveOutputStats }>
  startBatchMeta: (payload: {
    runSeq?: number
    currentBatchLabel?: string | null
    startedAt?: number | null
  }) => Promise<{ ok: true; stats: LiveOutputStats } | { ok: false; error: string }>
  appendRow: (payload: {
    result: QcResult
    metaPatch?: QcLiveOutputMetaPatch
  }) => Promise<
    { ok: true; summary: LiveOutputRowSummary; stats: LiveOutputStats } | { ok: false; error: string }
  >
  getPage: (payload: {
    page?: number
    pageSize?: number
    order?: 'desc' | 'asc'
    filter?: LiveOutputFilter
  }) => Promise<{ ok: true; items: LiveOutputRowSummary[]; totalItems: number }>
  getDetail: (payload: { id: string } | string) => Promise<{ ok: true; detail: QcResult | null }>
  getPreviewDetails: (payload: {
    filter?: LiveOutputFilter
    limit?: number
    order?: 'desc' | 'asc'
  }) => Promise<{ ok: true; items: QcResult[] }>
  clear: () => Promise<{ ok: true } | { ok: false; error: string }>
}

export interface ElectronQcLogsBridge {
  appendBatch: (entries: QcLogEntry[]) => Promise<{ ok: true; inserted: number } | { ok: false; error: string }>
  getPage: (payload: {
    page?: number
    pageSize?: number
    category?: string | null
    search?: string
  }) => Promise<{
    ok: true
    items: QcLogEntry[]
    totalItems: number
    totalAll: number
    categoryCounts: Record<string, number>
    categories: string[]
  }>
  getFiltered: (payload: {
    category?: string | null
    search?: string
    limit?: number
  }) => Promise<{ ok: true; items: QcLogEntry[] }>
  clear: () => Promise<{ ok: true } | { ok: false; error: string }>
  onFlushed?: (callback: (payload: { inserted: number }) => void) => () => void
}

export interface ElectronBrandAliasBridge {
  get: () => Promise<{ ok: true; pairs: BrandAliasPair[] }>
  save: (pairs: BrandAliasPair[]) => Promise<{ ok: true; pairs: BrandAliasPair[] } | { ok: false; error: string }>
}

export type QcProcessRowRequest = {
  row?: InputRow
  sessionId?: string
  rowIndex: number
  headless: boolean
  batchLabel?: string
  vendorId: string
  settings: Pick<AppSettings, 'titleSimilarityPercent' | 'imageSimilarityPercent'>
  brandCompanyTable?: BrandAliasPair[]
  brandAliases?: BrandAliasPair[]
  persistMeta?: {
    seq: number
    runSeq: number
    currentBatchLabel: string | null
    startedAt: number | null
    source?: string
  }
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
  completeBatch?: (payload: { sessionId: string }) => Promise<{ ok: boolean }>
  getSessionMeta?: (payload: { sessionId: string }) => Promise<QcBatchSessionMetaResponse>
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
  qcLogs?: ElectronQcLogsBridge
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
