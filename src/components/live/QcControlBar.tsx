import { useAppTheme } from '../../theme'
import type { QcProcessStatus } from '../../types/qc'

type QcControlBarProps = {
  status: QcProcessStatus
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onStop: () => void
}

/** Pure availability map — reusable for any vendor QC tool. */
export function getQcControlAvailability(status: QcProcessStatus) {
  const isIdleLike = status === 'idle' || status === 'done' || status === 'stopped'
  return {
    canStart: isIdleLike,
    canPause: status === 'running',
    canResume: status === 'paused',
    canStop: status === 'running' || status === 'paused',
  }
}

function statusLabel(status: QcProcessStatus): string {
  switch (status) {
    case 'running':
      return 'RUNNING'
    case 'paused':
      return 'PAUSED'
    case 'stopped':
      return 'STOPPED'
    case 'done':
      return 'DONE'
    default:
      return 'IDLE'
  }
}

const base =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-sm border px-3 text-xs font-bold uppercase tracking-wide transition-all duration-150 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500'

export function QcControlBar({ status, onStart, onPause, onResume, onStop }: QcControlBarProps) {
  const { mode } = useAppTheme()
  const isDark = mode === 'dark'
  const { canStart, canPause, canResume, canStop } = getQcControlAvailability(status)

  const disabled = isDark
    ? `${base} cursor-not-allowed border-zinc-800/80 bg-transparent text-zinc-600`
    : `${base} cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400`

  /** High-contrast action (START / RESUME) — white text, visible border + fill */
  const action = isDark
    ? `${base} cursor-pointer border-zinc-500 bg-zinc-800 text-white hover:border-zinc-400 hover:bg-zinc-700 active:scale-[0.98] active:border-zinc-600 active:bg-zinc-900`
    : `${base} cursor-pointer border-zinc-400 bg-white text-zinc-900 hover:border-zinc-500 hover:bg-zinc-50 active:scale-[0.98] active:bg-zinc-100`

  /** START gets primary emphasis when it is the next step */
  const startActive = isDark
    ? `${base} cursor-pointer border-blue-500 bg-blue-600 text-white hover:border-blue-400 hover:bg-blue-500 active:scale-[0.98] active:border-blue-600 active:bg-blue-700`
    : `${base} cursor-pointer border-blue-600 bg-blue-600 text-white hover:border-blue-500 hover:bg-blue-500 active:scale-[0.98] active:bg-blue-700`

  /** PAUSE — amber outline when running */
  const pauseActive = isDark
    ? `${base} cursor-pointer border-amber-600/70 bg-amber-950/45 text-amber-100 hover:border-amber-500 hover:bg-amber-900/55 active:scale-[0.98] active:bg-amber-950`
    : `${base} cursor-pointer border-amber-500 bg-amber-50 text-amber-900 hover:border-amber-600 hover:bg-amber-100 active:scale-[0.98] active:bg-amber-200/80`

  /** STOP — red outline + tint */
  const stopActive = isDark
    ? `${base} cursor-pointer border-red-700/80 bg-red-950/50 text-white hover:border-red-500 hover:bg-red-900/45 active:scale-[0.98] active:bg-red-950`
    : `${base} cursor-pointer border-red-500 bg-red-50 text-red-800 hover:border-red-600 hover:bg-red-100 active:scale-[0.98] active:bg-red-200/80`

  const statusChipBase =
    'inline-flex h-8 shrink-0 items-center justify-center rounded-sm border px-3 text-xs font-bold uppercase tracking-wide'

  const statusChip =
    status === 'running'
      ? isDark
        ? `${statusChipBase} border-blue-600/60 bg-blue-950/50 text-blue-300`
        : `${statusChipBase} border-blue-400 bg-blue-50 text-blue-700`
      : status === 'paused'
        ? isDark
          ? `${statusChipBase} border-amber-600/70 bg-amber-950/40 text-amber-400`
          : `${statusChipBase} border-amber-500 bg-amber-50 text-amber-800`
        : status === 'stopped'
          ? isDark
            ? `${statusChipBase} border-red-700/70 bg-red-950/40 text-red-400`
            : `${statusChipBase} border-red-400 bg-red-50 text-red-700`
          : status === 'done'
            ? isDark
              ? `${statusChipBase} border-emerald-600/60 bg-emerald-950/40 text-emerald-400`
              : `${statusChipBase} border-emerald-500 bg-emerald-50 text-emerald-700`
            : isDark
              ? `${statusChipBase} border-zinc-700 bg-zinc-900 text-zinc-400`
              : `${statusChipBase} border-zinc-300 bg-zinc-100 text-zinc-600`

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="QC process controls">
      <button
        type="button"
        className={canStart ? startActive : disabled}
        disabled={!canStart}
        onClick={onStart}
        aria-label="Start QC process"
        title={canStart ? 'Start QC' : 'QC is already in progress'}
      >
        START
      </button>
      <button
        type="button"
        className={canPause ? pauseActive : disabled}
        disabled={!canPause}
        onClick={onPause}
        aria-label="Pause QC process"
        title={canPause ? 'Pause QC' : 'Pause is only available while running'}
      >
        PAUSE
      </button>
      <button
        type="button"
        className={canResume ? action : disabled}
        disabled={!canResume}
        onClick={onResume}
        aria-label="Resume QC process"
        title={canResume ? 'Resume QC' : 'Resume is only available while paused'}
      >
        RESUME
      </button>
      <button
        type="button"
        className={canStop ? stopActive : disabled}
        disabled={!canStop}
        onClick={onStop}
        aria-label="Stop QC process"
        title={canStop ? 'Stop QC' : 'Stop is only available while running or paused'}
      >
        STOP
      </button>
      <span className={statusChip} aria-live="polite">
        {statusLabel(status)}
      </span>
    </div>
  )
}
