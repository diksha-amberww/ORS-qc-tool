import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { BrandAlias, BrandAliasPair } from '../types/brandAlias'
import { isCaseInsensitiveBrandMatch } from '../utils/brandCompanyMatch'
import {
  createEmptyBrandAliasRow,
  isDuplicateBrandPair,
  loadBrandAliases,
  normalizeBrandAliases,
  saveBrandAliases,
} from '../utils/brandAliasStorage'

type BrandAliasContextValue = {
  aliases: BrandAlias[]
  /** Saved pairs for QC (no empty rows). */
  aliasPairs: BrandAliasPair[]
  /** Same as aliasPairs — kept for QC call sites that still use this name. */
  brandCompanyTable: BrandAliasPair[]
  saveAliases: (rows: BrandAlias[]) => void
  /**
   * After QC: normalized-equal brands MATCH and the display pair is auto-saved.
   * Returns true when the brands normalized to the same letters/digits.
   */
  autoAcceptExactBrandMatchFromQc: (vendorBrand: string, amazonBrand: string) => boolean
}

const BrandAliasContext = createContext<BrandAliasContextValue | null>(null)

export function BrandAliasProvider({ children }: { children: ReactNode }) {
  const [aliases, setAliases] = useState<BrandAlias[]>(loadBrandAliases)
  const hydratedRef = useRef(!window.electronAPI?.brandAliases?.get)

  useEffect(() => {
    const bridge = window.electronAPI?.brandAliases
    if (!bridge?.get) {
      hydratedRef.current = true
      return
    }
    let cancelled = false
    void bridge
      .get()
      .then((result) => {
        if (cancelled) return
        if (result?.ok && Array.isArray(result.pairs) && result.pairs.length > 0) {
          setAliases((prev) => (prev.length > 0 ? prev : normalizeBrandAliases(result.pairs)))
        }
      })
      .finally(() => {
        if (!cancelled) hydratedRef.current = true
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    saveBrandAliases(aliases)
    if (!hydratedRef.current) return
    const bridge = window.electronAPI?.brandAliases
    if (bridge?.save) {
      void bridge.save(
        aliases.map((row) => ({
          vendorBrand: row.vendorBrand,
          amazonBrand: row.amazonBrand,
        })),
      )
    }
  }, [aliases])

  const saveAliases = useCallback((rows: BrandAlias[]) => {
    setAliases(normalizeBrandAliases(rows))
  }, [])

  const autoAcceptExactBrandMatchFromQc = useCallback((vendorBrand: string, amazonBrand: string) => {
    const vendor = String(vendorBrand ?? '').trim()
    const amazon = String(amazonBrand ?? '').trim()
    if (!isCaseInsensitiveBrandMatch(vendor, amazon)) return false

    // PORTER CABLE / PORTER-CABLE / DEWALT / DeWalt → MATCH + auto-save display pair.
    setAliases((prev) => {
      if (isDuplicateBrandPair(vendor, amazon, prev)) return prev
      return normalizeBrandAliases([
        { ...createEmptyBrandAliasRow(), vendorBrand: vendor, amazonBrand: amazon },
        ...prev,
      ])
    })
    return true
  }, [])

  const aliasPairs = useMemo(
    () =>
      aliases.map((row) => ({
        amazonBrand: row.amazonBrand,
        vendorBrand: row.vendorBrand,
      })),
    [aliases],
  )

  const value = useMemo(
    () => ({
      aliases,
      aliasPairs,
      brandCompanyTable: aliasPairs,
      saveAliases,
      autoAcceptExactBrandMatchFromQc,
    }),
    [aliases, aliasPairs, saveAliases, autoAcceptExactBrandMatchFromQc],
  )

  return <BrandAliasContext.Provider value={value}>{children}</BrandAliasContext.Provider>
}

export function useBrandAliases() {
  const ctx = useContext(BrandAliasContext)
  if (!ctx) throw new Error('useBrandAliases must be used within BrandAliasProvider')
  return ctx
}
