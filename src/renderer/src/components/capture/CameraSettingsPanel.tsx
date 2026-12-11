import React, { useCallback, useEffect, useRef, useState } from 'react'
import { X, FlipHorizontal, FlipVertical } from 'lucide-react'
import { useCameraStore } from '../../store/cameraStore'
import { useCameraProfileStore } from '../../store/cameraProfileStore'
import { CONTROL_KEYS, nearestShutter, shutterOptions, type ControlKey } from '../../lib/camera/cameraControls'
import { DEFAULT_MODE_PREF, describeMode, maxFrameRate, shutterLimitedFps, type CameraModePref } from '../../lib/camera/cameraMode'
import { retryFastMode, useCameras } from '../../hooks/useCameras'

interface RangeCapability { min: number; max: number; step?: number }

interface ExtCapabilities {
  exposureMode?: string[]
  exposureTime?: RangeCapability
  exposureCompensation?: RangeCapability
  iso?: RangeCapability
  whiteBalanceMode?: string[]
  colorTemperature?: RangeCapability
  brightness?: RangeCapability
  contrast?: RangeCapability
  saturation?: RangeCapability
  sharpness?: RangeCapability
}

interface ExtSettings {
  exposureMode?: string
  exposureTime?: number
  exposureCompensation?: number
  iso?: number
  whiteBalanceMode?: string
  colorTemperature?: number
  brightness?: number
  contrast?: number
  saturation?: number
  sharpness?: number
}

interface Props {
  slotIndex: number
  stream: MediaStream
  onClose: () => void
}

function hasRange(cap: RangeCapability | undefined): cap is RangeCapability {
  return !!cap && cap.max > cap.min
}

export function CameraSettingsPanel({ slotIndex, stream, onClose }: Props) {
  const slot = useCameraStore((s) => s.slots[slotIndex])
  const setFlip = useCameraStore((s) => s.setFlip)
  const track = stream.getVideoTracks()[0]
  const caps = (track?.getCapabilities?.() ?? {}) as ExtCapabilities
  const [settings, setSettings] = useState<ExtSettings>(() => (track?.getSettings?.() ?? {}) as ExtSettings)

  const applyRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const deviceId = slot.deviceId
  const { startStream } = useCameras()
  const savedPref = useCameraProfileStore((s) => (deviceId ? s.profiles[deviceId]?.modePref : undefined))
  const modePref: CameraModePref = savedPref ?? DEFAULT_MODE_PREF
  const chooseMode = (pref: CameraModePref): void => {
    if (!deviceId || pref === modePref) return
    if (pref === 'speed') retryFastMode(deviceId)
    useCameraProfileStore.getState().updateProfile(deviceId, { modePref: pref })
    // Reopen the camera in the new mode (this panel closes with the old stream)
    void startStream(slotIndex)
  }
  const liveFps = track?.getSettings?.().frameRate ?? 0
  const cameraMaxFps = track ? maxFrameRate(track) : 0
  const shutterCap = settings.exposureMode === 'manual' ? shutterLimitedFps(settings.exposureTime, liveFps) : 0

  const apply = useCallback((key: string, value: unknown) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
    if (applyRef.current) clearTimeout(applyRef.current)
    applyRef.current = setTimeout(async () => {
      try {
        await track.applyConstraints({ advanced: [{ [key]: value } as any] })
        // Remember it for this camera (what the camera actually took, if it snapped the value)
        if (deviceId && (CONTROL_KEYS as readonly string[]).includes(key)) {
          const actual = (track.getSettings() as Record<string, unknown>)[key]
          const saved = typeof actual === 'number' || typeof actual === 'string' ? actual : value
          if (typeof saved === 'number' || typeof saved === 'string') {
            useCameraProfileStore.getState().setControl(deviceId, key as ControlKey, saved)
          }
        }
      } catch { /* camera rejected constraint — ignore */ }
    }, 150)
  }, [track, deviceId])

  useEffect(() => () => { if (applyRef.current) clearTimeout(applyRef.current) }, [])

  const hasExposureMode = (caps.exposureMode?.length ?? 0) > 1
  const hasWbMode = (caps.whiteBalanceMode?.length ?? 0) > 1
  const isManualExposure = settings.exposureMode === 'manual'
  const isManualWb = settings.whiteBalanceMode === 'manual'

  const sliders: Array<{ key: keyof ExtCapabilities & keyof ExtSettings; label: string; show: boolean; format?: (n: number) => string }> = [
    // Shutter is its own row of buttons (below); on Windows this is the camera's gain
    { key: 'exposureCompensation', label: 'Gain', show: true },
    { key: 'iso', label: 'ISO', show: isManualExposure },
    { key: 'colorTemperature', label: 'White Balance', show: isManualWb, format: (n) => `${Math.round(n)}K` },
    { key: 'brightness', label: 'Brightness', show: true },
    { key: 'contrast', label: 'Contrast', show: true },
    { key: 'saturation', label: 'Saturation', show: true },
    { key: 'sharpness', label: 'Sharpness', show: true },
  ]

  const visibleSliders = sliders.filter(({ key, show }) => show && hasRange(caps[key] as RangeCapability | undefined))
  const hasAnyControl = hasExposureMode || hasWbMode || visibleSliders.length > 0

  return (
    <div className="absolute inset-0 z-20 bg-black/80 backdrop-blur-sm flex flex-col text-xs text-white/80 overflow-y-auto">
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 shrink-0">
        <span className="font-semibold text-white/70 uppercase tracking-wider text-xs">Camera Settings</span>
        <button onClick={onClose} className="p-1 rounded hover:bg-white/10 text-white/50 hover:text-white transition-colors">
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 px-3 py-3 space-y-4">
        {/* Flip controls — always visible */}
        <div className="space-y-1">
          <span className="text-white/40 text-xs uppercase tracking-wider">Flip</span>
          <div className="flex gap-2">
            <button
              onClick={() => setFlip(slotIndex, 'H', !slot.flipH)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors ${
                slot.flipH ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:bg-white/10'
              }`}
            >
              <FlipHorizontal size={12} /> Horizontal
            </button>
            <button
              onClick={() => setFlip(slotIndex, 'V', !slot.flipV)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors ${
                slot.flipV ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:bg-white/10'
              }`}
            >
              <FlipVertical size={12} /> Vertical
            </button>
          </div>
        </div>

        {/* Size vs frame rate (Dec 11 2026, global shutter camera) */}
        <div className="space-y-1">
          <div className="flex justify-between">
            <span className="text-white/40 text-xs uppercase tracking-wider">Camera mode</span>
            <span className="text-white/60 font-mono text-xs">{track ? describeMode(track) : ''}</span>
          </div>
          <div className="flex gap-1">
            {([['picture', 'Biggest picture'], ['speed', 'Fastest']] as const).map(([v, label]) => (
              <button
                key={v}
                onClick={() => chooseMode(v)}
                className={`px-2 py-0.5 rounded text-xs transition-colors ${
                  modePref === v ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {modePref === 'picture' && cameraMaxFps > liveFps * 1.2 && (
            <p className="text-white/40 text-xs">This camera can go up to {Math.round(cameraMaxFps)} fps at a smaller size. Pick Fastest for that.</p>
          )}
          {shutterCap > 0 && (
            <p className="text-amber-300/90 text-xs">
              The shutter is slower than one frame, so the camera can only run about {Math.round(shutterCap)} fps. Pick a faster shutter below.
            </p>
          )}
          {settings.exposureMode && settings.exposureMode !== 'manual' && (
            <p className="text-white/40 text-xs">Auto exposure can slow the camera down in dim light. Set Exposure to manual to keep the full frame rate.</p>
          )}
        </div>

        {!hasAnyControl ? (
          <p className="text-white/30 text-xs text-center pt-4">No adjustable settings for this camera.</p>
        ) : (
          <>
            {hasExposureMode && (
              <ToggleRow
                label="Exposure"
                options={caps.exposureMode!}
                value={settings.exposureMode ?? 'continuous'}
                onChange={(v) => apply('exposureMode', v)}
              />
            )}

            {hasWbMode && (
              <ToggleRow
                label="White Balance"
                options={caps.whiteBalanceMode!}
                value={settings.whiteBalanceMode ?? 'continuous'}
                onChange={(v) => apply('whiteBalanceMode', v)}
              />
            )}

            {isManualExposure && hasRange(caps.exposureTime) && (() => {
              const options = shutterOptions(caps.exposureTime!)
              const current = nearestShutter(options, settings.exposureTime)
              return options.length > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-white/40 text-xs uppercase tracking-wider">Shutter</span>
                    <span className="text-white/30 text-xs">faster = less blur, darker</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {options.map((o) => (
                      <button
                        key={o.label}
                        onClick={() => apply('exposureTime', o.value)}
                        className={`px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                          current?.label === o.label ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:bg-white/10'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}

            {visibleSliders.map(({ key, label, format }) => {
              const cap = caps[key] as RangeCapability
              const val = (settings[key] as number) ?? cap.min
              return (
                <SliderRow
                  key={key}
                  label={label}
                  min={cap.min}
                  max={cap.max}
                  step={cap.step ?? 1}
                  value={val}
                  display={format ? format(val) : String(Math.round(val))}
                  onChange={(n) => apply(key, n)}
                />
              )
            })}
          </>
        )}
      </div>

      <p className="px-3 pb-2 text-white/20 text-xs shrink-0">
        Settings are saved for this camera and come back next time. Available controls depend on camera and OS driver.
      </p>
    </div>
  )
}

function ToggleRow({ label, options, value, onChange }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void
}) {
  return (
    <div className="space-y-1">
      <span className="text-white/40 text-xs uppercase tracking-wider">{label}</span>
      <div className="flex gap-1">
        {options.map((opt) => (
          <button
            key={opt}
            onClick={() => onChange(opt)}
            className={`px-2 py-0.5 rounded text-xs capitalize transition-colors ${
              value === opt ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:bg-white/10'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  )
}

function SliderRow({ label, min, max, step, value, display, onChange }: {
  label: string; min: number; max: number; step: number
  value: number; display: string; onChange: (n: number) => void
}) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between">
        <span className="text-white/40 text-xs uppercase tracking-wider">{label}</span>
        <span className="text-white/60 font-mono text-xs">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 accent-gold-500 cursor-pointer"
      />
    </div>
  )
}
