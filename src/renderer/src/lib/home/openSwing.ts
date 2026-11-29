/**
 * Open swings in Analyze from anywhere (Home, Profile tab).
 * Two clips → side by side and starting together, like a fresh capture.
 */
import { useAnalysisStore } from '../../store/analysisStore'
import { useComparisonStore } from '../../store/comparisonStore'
import { useClipStore } from '../../store/clipStore'
import { useUiStore } from '../../store/uiStore'
import { pairedStart } from '../replay/pairedStart'
import type { Swing } from './swings'
import type { Clip } from '../../types/clip'

export function openClips(left: Clip, right: Clip | null): void {
  const clipStore = useClipStore.getState()
  const resolve = (c: Clip): Clip => clipStore.clips.find((x) => x.filePath === c.filePath) ?? c
  const l = resolve(left)
  const r = right ? resolve(right) : null
  for (const c of [r, l]) {
    if (c && !useClipStore.getState().clips.some((x) => x.filePath === c.filePath)) clipStore.addClip(c)
  }
  const comparison = useComparisonStore.getState()
  if (r) {
    pairedStart.expect([l.filePath, r.filePath])
    comparison.setRightClip(r)
    comparison.setDualMode(true)
  } else {
    comparison.setDualMode(false)
  }
  useAnalysisStore.getState().setActiveClip(l)
  useUiStore.getState().setRoute('analyze')
}

/** A swing: both angles side by side. */
export function openSwing(swing: Swing): void {
  openClips(swing.clips[0], swing.clips[1] ?? null)
}

/** Newest swing on the left, last session's swing (same angle if there is one) on the right. */
export function compareSwings(latest: Swing, previous: Swing): void {
  const left = latest.clips[0]
  const right = previous.clips.find((c) => c.cameraAngle === left.cameraAngle) ?? previous.clips[0]
  openClips(left, right)
}
