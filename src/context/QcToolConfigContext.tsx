import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { DEFAULT_QC_TOOL_CODENAME, formatQcToolCodename } from '../config/qcTool'

type QcToolConfigContextValue = {
  /** Always exactly four characters for layout-stable display. */
  codename: string
}

const QcToolConfigContext = createContext<QcToolConfigContextValue>({
  codename: formatQcToolCodename(DEFAULT_QC_TOOL_CODENAME),
})

export type QcToolConfigProviderProps = {
  children: ReactNode
  /** Optional 4-character codename for this vendor QC tool build. */
  codename?: string
}

export function QcToolConfigProvider({ children, codename }: QcToolConfigProviderProps) {
  const value = useMemo(
    () => ({
      codename: formatQcToolCodename(codename ?? DEFAULT_QC_TOOL_CODENAME),
    }),
    [codename],
  )

  return <QcToolConfigContext.Provider value={value}>{children}</QcToolConfigContext.Provider>
}

export function useQcToolCodename(): string {
  return useContext(QcToolConfigContext).codename
}
