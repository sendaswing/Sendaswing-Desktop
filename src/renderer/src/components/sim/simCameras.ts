/** The Sim tab's 3D camera presets (kept apart from SimScene so three.js loads only when 3D opens). */
export type SimCamera = 'player' | 'landing' | 'green' | 'overhead' | 'free'
export const SIM_CAMERAS: { id: SimCamera; label: string }[] = [
  { id: 'player', label: 'Player' },
  { id: 'landing', label: 'Landing 45°' },
  { id: 'green', label: 'Green' },
  { id: 'overhead', label: 'Overhead' },
  { id: 'free', label: 'Free' },
]
