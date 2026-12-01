/**
 * One club for the session: picking a club on Capture (tags the next swing)
 * also sets the Scorecard's club for the next shots, and the other way round.
 * '' = no club.
 */
import { useRecordingStore } from '../store/recordingStore'
import { useScorecardStore } from '../store/scorecardStore'
import { toClubKey } from '../../../shared/clubs'

export function selectClub(club: string): void {
  const key = club ? toClubKey(club) || club : ''
  useRecordingStore.getState().setPendingClub(key)
  useScorecardStore.getState().setClub(key)
}
