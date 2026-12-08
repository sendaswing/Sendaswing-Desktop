import type { BrowserWindow } from 'electron'
import { registerRecordingHandlers } from './recording'
import { registerFilesystemHandlers } from './filesystem'
import { registerTitlebarHandlers } from './titlebar'
import { registerSettingsHandlers } from './settings'
import { registerConvertHandlers } from './convert'
import { registerBufferedCaptureHandlers } from './bufferedCapture'
import { registerPlayerHandlers } from './players'
import { registerProLibraryHandlers } from './proLibrary'
import { registerSwingStoreHandlers } from './swingStore'
import { registerPhoneUploadHandlers } from './phoneUpload'
import { registerSystemStatsHandlers } from './systemStats'
import { registerScorecardHandlers } from './scorecard'
import { registerLaunchMonitorHandlers } from './launchMonitor'
import { registerGolferMoveHandlers } from './golferMove'
import { registerAppInfoHandlers } from './appInfo'
import { registerAutoCleanHandlers } from './autoClean'
import { registerOnlineHandlers } from './online'
import { registerLessonHandlers } from './lessons'

export function registerIpcHandlers(win: BrowserWindow): void {
  registerRecordingHandlers()
  registerFilesystemHandlers()
  registerTitlebarHandlers(win)
  registerSettingsHandlers()
  registerConvertHandlers(win)
  registerBufferedCaptureHandlers()
  registerPlayerHandlers()
  registerProLibraryHandlers(win)
  registerSwingStoreHandlers()
  registerPhoneUploadHandlers(win)
  registerSystemStatsHandlers()
  registerScorecardHandlers()
  registerLaunchMonitorHandlers(win)
  registerGolferMoveHandlers()
  registerAppInfoHandlers()
  registerAutoCleanHandlers(win)
  registerOnlineHandlers(win)
  registerLessonHandlers(win)
}
