import React from 'react'
import { SimWorkbench } from '../sim/SimView'

/**
 * Test tab — TEMPORARY (Dec 4 2026, Brendan).
 *
 * The Sim workbench lives here for now (Dec 10 2026, Brendan: "the structure that is on the sim tab
 * right now is actually perfect to keep for awhile in the test tab"): Course (generator, map / 3D,
 * cameras, tuning), Trees, Rocks, Ground (the asset labs) and Performance. The Sim tab itself is
 * the player-facing game-mode page (components/sim/SimHome.tsx).
 *
 * Rule from CLAUDE.md still applies: nothing here may open a camera or touch the capture buffers.
 */
export function TestView() {
  return <SimWorkbench />
}
