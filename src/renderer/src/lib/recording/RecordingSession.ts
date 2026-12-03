import type { Clip } from '../../types/clip'
import { usePlayerStore } from '../../store/playerStore'

export class RecordingSession {
  private recorder: MediaRecorder | null = null
  private sessionId: string | null = null
  private cameraLabel: string
  private cameraAngle: string
  private club: string

  private swingNumber: number
  private flipH: boolean
  private flipV: boolean

  constructor(_slotIndex: number, cameraLabel: string, cameraAngle: string, club: string, swingNumber: number, flipH = false, flipV = false) {
    this.cameraLabel = cameraLabel
    this.cameraAngle = cameraAngle
    this.club = club
    this.swingNumber = swingNumber
    this.flipH = flipH
    this.flipV = flipV
  }

  async start(stream: MediaStream): Promise<string> {
    const mimeType =
      MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E') ? 'video/mp4;codecs=avc1.42E01E' :
      MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')        ? 'video/mp4;codecs=avc1' :
      MediaRecorder.isTypeSupported('video/mp4;codecs=h264')        ? 'video/mp4;codecs=h264' :
      MediaRecorder.isTypeSupported('video/mp4')                    ? 'video/mp4' :
      MediaRecorder.isTypeSupported('video/webm;codecs=vp9')        ? 'video/webm;codecs=vp9' :
      'video/webm'

    // Only the extension matters: main names and places the file itself
    // (Swing Database: <Player>/<YYYY-MM-DD>/capture.<Angle>.NN / <Club>-<Angle>-NN).
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm'
    const filename = `recording.${ext}`

    // Flips are applied by ffmpeg in the main process when the recording is
    // finalized (same as Buffered mode), so the raw camera stream is recorded
    // at its full frame rate. The camera's fps is passed along because
    // MediaRecorder files often don't carry a usable one.
    const fps = stream.getVideoTracks()[0]?.getSettings?.().frameRate
    this.sessionId = await (window as any).electronAPI.recording.init({
      filename,
      cameraLabel: this.cameraLabel,
      cameraAngle: this.cameraAngle,
      club: this.club,
      flipH: this.flipH,
      flipV: this.flipV,
      fps,
      // Main names and places the file: <Swing Database>/<Player>/<today>/capture.<Angle>.NN…
      player: usePlayerStore.getState().activePlayer,
      swingNumber: this.swingNumber
    })

    this.recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 8_000_000
    })

    this.recorder.ondataavailable = async (e) => {
      if (e.data.size > 0 && this.sessionId) {
        const buffer = await e.data.arrayBuffer()
        await (window as any).electronAPI.recording.chunk(this.sessionId, new Uint8Array(buffer))
      }
    }

    this.recorder.start(500)
    return this.sessionId!
  }

  /** The saved clip (maybe with a `warning`), `{ error }` when nothing could be saved, or null. */
  async stop(): Promise<(Clip & { warning?: string }) | { error: string } | null> {
    if (!this.recorder || !this.sessionId) return null

    return new Promise((resolve) => {
      this.recorder!.onstop = async () => {
        const result = await (window as any).electronAPI.recording.finalize(this.sessionId!)
        resolve(result)
      }
      this.recorder!.stop()
    })
  }

  get isRecording(): boolean {
    return this.recorder?.state === 'recording'
  }
}
