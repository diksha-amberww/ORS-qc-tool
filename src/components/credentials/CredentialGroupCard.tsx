import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from '@mui/material'
import Visibility from '@mui/icons-material/Visibility'
import VisibilityOff from '@mui/icons-material/VisibilityOff'
import { ConfirmDialog } from '../confirm'
import {
  groupHasAnyConfigured,
  groupHasRequiredValues,
  groupUiFields,
  isFieldSecret,
  isGroupFullyConfigured,
} from '../../config/credentialManifest'
import type { CredentialFieldStatus, CredentialGroupDef } from '../../types/credentials'
import {
  clearCredentials,
  saveCredentials,
  stopVendorCredentialLogin,
  subscribeCredentialTestLogs,
  testCredentials,
} from '../../services/credentialsApi'
import { subscribeVendorLoginLogs } from '../../services/vendorSession/vendorSessionApi'
import { useSettings } from '../../context/SettingsContext'
import { fontFamilyMono } from '../../theme/typography'

const MASK = '••••••••'
const fieldSx = { '& .MuiInputBase-root': { borderRadius: 0.5, fontSize: '12px' } }

const CATEGORY_LABEL: Record<string, string> = {
  portal: 'Portal',
  amazon: 'Amazon',
  external_api: 'API',
  ai: 'AI',
  email: 'Email',
  integration: 'Integration',
  other: 'Other',
}

type Props = {
  group: CredentialGroupDef
  fieldStatus: Record<string, CredentialFieldStatus>
  draft: Record<string, string>
  onDraftChange: (storageKey: string, value: string) => void
  onDraftClearSecrets: () => void
  onSaved: (values: Record<string, string>) => void
  onCleared: () => void
  onToast: (message: string, type: 'success' | 'error' | 'info') => void
  onLog: (message: string, detail?: string) => void
  /** When true, section title is rendered by the parent Credentials page. */
  embeddedInSection?: boolean
}

export function CredentialGroupCard({
  group,
  fieldStatus,
  draft,
  onDraftChange,
  onDraftClearSecrets,
  onSaved,
  onCleared,
  onToast,
  onLog,
  embeddedInSection = false,
}: Props) {
  const { settings } = useSettings()
  const testRunIdRef = useRef(0)
  const testingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [editingSecrets, setEditingSecrets] = useState<Record<string, boolean>>({})
  const [visibleValues, setVisibleValues] = useState<Record<string, boolean>>({})
  const [testLog, setTestLog] = useState<string[]>([])
  const minimalUi = group.category === 'amazon'
  const [testMessage, setTestMessage] = useState<string | null>(null)
  const [testOk, setTestOk] = useState<boolean | null>(null)

  const fullyConfigured = useMemo(
    () => isGroupFullyConfigured(group, fieldStatus),
    [group, fieldStatus],
  )

  const anyConfigured = useMemo(
    () => groupHasAnyConfigured(group, fieldStatus),
    [group, fieldStatus],
  )

  const statusLabel = useMemo(() => {
    if (fullyConfigured) return 'Configured'
    if (anyConfigured) return 'Loaded'
    if (group.optional) return 'Optional'
    return 'Incomplete'
  }, [fullyConfigured, anyConfigured, group.optional])

  const statusColor = fullyConfigured ? 'success' : anyConfigured ? 'info' : 'default'

  const canTest = fullyConfigured
  const isVendorLoginTest = group.testHandler === 'portal_reachability'
  const isLiveCredentialTest =
    group.testHandler === 'amazon_sp_api' || group.testHandler === 'anthropic_api'

  useEffect(() => {
    if (!isVendorLoginTest) return undefined
    return subscribeVendorLoginLogs((line) => {
      if (!testingRef.current) return
      setTestLog((prev) => [...prev, line])
      onLog(line)
    })
  }, [isVendorLoginTest, onLog])

  useEffect(() => {
    if (!isLiveCredentialTest) return undefined
    return subscribeCredentialTestLogs((event) => {
      if (event.groupId !== group.id) return
      if (!testingRef.current) return
      setTestLog((prev) => [...prev, event.line])
      onLog(event.line)
    })
  }, [group.id, isLiveCredentialTest, onLog])

  const uiFields = useMemo(() => groupUiFields(group), [group])

  const hasDraftValues = useMemo(
    () => uiFields.some((f) => (draft[f.storageKey] ?? '').trim().length > 0),
    [uiFields, draft],
  )

  const hasRequiredForSave = useMemo(
    () => groupHasRequiredValues(group, draft, fieldStatus, editingSecrets),
    [group, draft, fieldStatus, editingSecrets],
  )

  const canSave = useMemo(() => {
    const hasChanges = hasDraftValues || Object.values(editingSecrets).some(Boolean)
    if (!hasChanges) return false
    return hasRequiredForSave
  }, [hasDraftValues, editingSecrets, hasRequiredForSave])

  const handleSave = async () => {
    if (!hasRequiredForSave) {
      onToast('Fill all required fields before saving.', 'error')
      return
    }
    setSaving(true)
    try {
      const result = await saveCredentials(group.id, draft)
      if (!result.ok) {
        onToast(result.error ?? 'Could not save credentials.', 'error')
        onLog(`Save failed for ${group.name}`, result.error)
        return
      }
      onSaved(draft)
      onDraftClearSecrets()
      setEditingSecrets({})
      setVisibleValues({})
      onToast(`${group.name} saved.`, 'success')
      onLog(`Credentials saved`, group.name)
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    const runId = ++testRunIdRef.current
    testingRef.current = true
    setTesting(true)
    setTestLog([])
    setTestMessage(null)
    setTestOk(null)
    try {
      onLog(`Connection test started`, group.name)
      const result = await testCredentials(group.id, {
        headlessScraping: settings.headlessScraping,
      })
      // Ignore late results after STOP (or a newer test run).
      if (runId !== testRunIdRef.current) return
      setTestLog((prev) => (prev.length > 0 ? prev : result.log))
      setTestMessage(result.message)
      setTestOk(result.ok)
      const stopped = /stopped/i.test(result.message)
      onToast(result.message, result.ok ? 'success' : stopped ? 'info' : 'error')
      onLog(
        result.ok
          ? `Connection test succeeded`
          : stopped
            ? `Connection test stopped`
            : `Connection test failed`,
        `${group.name} — ${result.message}`,
      )
    } finally {
      if (runId === testRunIdRef.current) {
        testingRef.current = false
        setTesting(false)
      }
    }
  }

  const handleStopVendorLogin = async () => {
    if (!isVendorLoginTest || !testing) return
    // Invalidate in-flight test immediately so the spinner clears and Test Login returns.
    testRunIdRef.current += 1
    setTesting(false)
    setTestOk(false)
    setTestMessage('Vendor login stopped.')
    const ts = new Date().toISOString().slice(11, 23)
    setTestLog((prev) => [...prev, `[${ts}] FAILED — Login aborted — STOP requested`])
    onToast('Vendor login stopped.', 'info')
    onLog(`Connection test stopped`, `${group.name} — STOP`)
    void stopVendorCredentialLogin().finally(() => {
      testingRef.current = false
    })
  }

  const handleClear = async () => {
    setClearing(true)
    try {
      const result = await clearCredentials(group.id)
      if (!result.ok) {
        onToast(result.error ?? 'Could not clear credentials.', 'error')
        onLog(`Clear failed for ${group.name}`, result.error)
        return
      }
      onCleared()
      onDraftClearSecrets()
      setEditingSecrets({})
      setVisibleValues({})
      setTestLog([])
      setTestMessage(null)
      setTestOk(null)
      onToast(`${group.name} credentials cleared.`, 'info')
      onLog(`Credentials cleared`, group.name)
    } finally {
      setClearing(false)
    }
  }

  const fieldValue = useCallback(
    (field: CredentialGroupDef['fields'][number]) => {
      const key = field.storageKey
      const configured = fieldStatus[key]?.configured
      const secret = isFieldSecret(field)
      const raw = draft[key] ?? ''

      if (secret && configured && !editingSecrets[key] && raw === '') {
        return MASK
      }
      return raw
    },
    [draft, editingSecrets, fieldStatus],
  )

  const onFieldFocus = (field: CredentialGroupDef['fields'][number]) => {
    if (!isFieldSecret(field)) return
    const key = field.storageKey
    if (fieldStatus[key]?.configured && !editingSecrets[key]) {
      setEditingSecrets((prev) => ({ ...prev, [key]: true }))
      onDraftChange(key, '')
    }
  }

  const onFieldChange = (field: CredentialGroupDef['fields'][number], value: string) => {
    if (value === MASK) return
    onDraftChange(field.storageKey, value)
  }

  return (
    <Box
      sx={{
        p: embeddedInSection ? 0 : 2,
        pt: embeddedInSection ? 0.5 : 2,
        borderRadius: 0.5,
        border: embeddedInSection ? 'none' : '1px solid',
        borderColor: 'divider',
        display: 'grid',
        gap: 1.25,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Box sx={{ minWidth: 0 }}>
          {!embeddedInSection && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
              <Typography sx={{ fontSize: '13px', fontWeight: 700 }}>{group.name}</Typography>
              <Chip
                size="small"
                label={CATEGORY_LABEL[group.category] ?? group.category}
                variant="outlined"
                sx={{ height: 20, fontSize: '9px', fontWeight: 700, borderRadius: 0.5 }}
              />
            </Box>
          )}
          {!minimalUi && group.description && (
            <Typography sx={{ fontSize: '11px', color: 'text.secondary', mt: embeddedInSection ? 0 : 0.25 }}>
              {group.description}
            </Typography>
          )}
        </Box>
        <Chip
          size="small"
          label={statusLabel}
          color={statusColor}
          variant="outlined"
          sx={{ height: 22, fontSize: '10px', fontWeight: 700, borderRadius: 0.5 }}
        />
      </Box>

      <Box sx={{ display: 'grid', gap: 1 }}>
        {uiFields.map((field) => {
          const secret = isFieldSecret(field)
          const configured = fieldStatus[field.storageKey]?.configured
          const display = fieldValue(field)
          const masked = secret && display === MASK
          const key = field.storageKey
          const showValue = Boolean(visibleValues[key])
          const inputType = secret && !showValue ? 'password' : field.kind === 'email' ? 'email' : 'text'

          const helperText =
            minimalUi
              ? undefined
              : secret && configured && !editingSecrets[key]
                ? 'Stored securely'
                : field.required === false
                  ? 'Optional'
                  : undefined

          return (
            <TextField
              key={field.storageKey}
              fullWidth
              size="small"
              label={field.label}
              required={field.required !== false}
              type={inputType}
              autoComplete="off"
              placeholder={minimalUi ? undefined : field.placeholder}
              value={display}
              onFocus={() => onFieldFocus(field)}
              onChange={(e) => onFieldChange(field, e.target.value)}
              sx={fieldSx}
              helperText={helperText}
              slotProps={{
                input: secret
                  ? {
                      readOnly: masked,
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            edge="end"
                            aria-label={showValue ? 'Hide value' : 'Show value'}
                            onClick={() =>
                              setVisibleValues((prev) => ({ ...prev, [key]: !prev[key] }))
                            }
                            onMouseDown={(e) => e.preventDefault()}
                          >
                            {showValue ? (
                              <VisibilityOff sx={{ fontSize: 18 }} />
                            ) : (
                              <Visibility sx={{ fontSize: 18 }} />
                            )}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }
                  : masked
                    ? { readOnly: true }
                    : undefined,
                formHelperText: helperText ? { sx: { fontSize: '10px', m: 0, mt: 0.35 } } : undefined,
              }}
            />
          )
        })}
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="contained"
          size="small"
          disabled={saving || !canSave}
          onClick={handleSave}
          sx={{ height: 30, fontSize: '11px', fontWeight: 600, borderRadius: 0.5 }}
        >
          {saving ? <CircularProgress size={16} color="inherit" /> : 'Save'}
        </Button>
        <Button
          variant="outlined"
          size="small"
          disabled={testing || !canTest}
          onClick={handleTest}
          sx={{ height: 30, fontSize: '11px', fontWeight: 600, borderRadius: 0.5 }}
        >
          {testing ? <CircularProgress size={16} /> : group.testActionLabel}
        </Button>
        {isVendorLoginTest && (
          <Button
            variant="outlined"
            size="small"
            color="error"
            disabled={!testing}
            onClick={() => void handleStopVendorLogin()}
            sx={{ height: 30, fontSize: '11px', fontWeight: 700, borderRadius: 0.5 }}
          >
            STOP
          </Button>
        )}
        <Button
          variant="outlined"
          size="small"
          color="error"
          disabled={clearing || !anyConfigured || testing}
          onClick={() => setClearConfirmOpen(true)}
          sx={{ height: 30, fontSize: '11px', fontWeight: 600, borderRadius: 0.5 }}
        >
          {clearing ? <CircularProgress size={16} /> : 'Forget'}
        </Button>
      </Box>

      {(testMessage || testLog.length > 0) && (
        <Box
          sx={{
            p: 1.25,
            borderRadius: 0.5,
            border: '1px solid',
            borderColor: testOk ? 'success.main' : testOk === false ? 'error.main' : 'divider',
            bgcolor: 'action.hover',
          }}
        >
          {testMessage && (
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 600,
                color: testOk ? 'success.main' : testOk === false ? 'error.main' : 'text.primary',
                mb: testLog.length ? 0.75 : 0,
              }}
            >
              {testMessage}
            </Typography>
          )}
          {testLog.length > 0 && (
            <Box
              component="pre"
              sx={{
                m: 0,
                fontSize: '10px',
                fontFamily: fontFamilyMono,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'text.secondary',
                maxHeight: 280,
                overflow: 'auto',
              }}
            >
              {testLog.join('\n')}
            </Box>
          )}
        </Box>
      )}

      <ConfirmDialog
        open={clearConfirmOpen}
        title={`Forget ${group.name} credentials?`}
        message="This permanently removes the saved values for the fields shown in this section from secure storage on this device."
        confirmLabel="Forget credentials"
        cancelLabel="Keep saved"
        confirmColor="error"
        onClose={() => setClearConfirmOpen(false)}
        onConfirm={handleClear}
      >
        <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 0.5, fontSize: '11px', py: 0.25 }}>
          Cleared secrets cannot be recovered. Hidden integration keys (if any) stay in storage and are not shown here.
        </Alert>
      </ConfirmDialog>
    </Box>
  )
}
