import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { groupDays, type Day, type RecordingFile } from './swings'
import { useSwingDbStore } from '../../store/swingDbStore'

const api = (): any => (window as any).electronAPI

/**
 * Recordings in the Swing Database grouped into days → swings. Re-reads when
 * the window regains focus (new swings from Capture, imports, a phone upload).
 */
export function useRecordings(): { files: RecordingFile[] | null; days: Day[]; loading: boolean; reload: () => Promise<void> } {
  const [files, setFiles] = useState<RecordingFile[] | null>(null)
  const [loading, setLoading] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setFiles((await api()?.fs.listRecordings?.()) ?? [])
    } catch {
      setFiles([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])
  // A swing was renamed/moved in My Swings or Analyze: read the folders again
  const dbVersion = useSwingDbStore((s) => s.renameVersion)
  const firstVersion = useRef(dbVersion)
  useEffect(() => { if (dbVersion !== firstVersion.current) void reload() }, [dbVersion, reload])
  useEffect(() => {
    const onFocus = (): void => { void reload() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  const days = useMemo(() => groupDays(files ?? []), [files])
  return { files, days, loading, reload }
}
