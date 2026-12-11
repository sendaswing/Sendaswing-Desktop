export type GridLayout = '1x1' | '2x1' | '2x2'
export type CameraAngle = 'FO' | 'DL' | 'Other' | ''

export interface CameraSlot {
  index: number
  deviceId: string | null
  label: string
  stream: MediaStream | null
  status: 'idle' | 'streaming' | 'error'
  error: string | null
  cameraAngle: CameraAngle
  flipH: boolean
  flipV: boolean
  /** The camera opened but shows no picture (lib/camera/pictureCheck.ts). */
  pictureIssue?: 'black' | 'no-frames' | null
}
