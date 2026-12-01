import type { AnnotationLayer } from './drawing'

export type CameraAngle = 'FO' | 'DL' | 'Other' | ''
/** A club key from shared/clubs.ts (7i, DR, 52deg …), an older broad tag (FW, Iron …), or '' */
export type ClubType = string

export interface Clip {
  id: string
  name: string
  filePath: string
  duration: number
  fps: number
  frameCount: number
  thumbnailPath: string | null
  recordedAt: string
  cameraLabel: string
  cameraAngle: CameraAngle
  club: ClubType
  tags: string[]
  annotations: AnnotationLayer[]
}

export interface ClipMeta {
  name: string
  tags: string[]
  cameraLabel: string
  cameraAngle: CameraAngle
  club: ClubType
}
