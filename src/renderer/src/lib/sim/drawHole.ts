/** Draws a generated hole from above: surfaces with hill shading, trees, the line of play, tee and pins. */
import type { HoleView } from './courseTypes'

/** Surface colours by Surface id (OB, tee, fairway, fringe, green, rough, deep rough, bunker, water, trees, rock). */
const SURFACE_RGB: [number, number, number][] = [
  [70, 48, 44], [112, 170, 86], [92, 154, 70], [122, 186, 92], [146, 208, 106], [62, 118, 52], [50, 94, 43], [228, 214, 164], [58, 122, 176], [42, 82, 38], [138, 136, 126],
]
const TREE_COLOURS = ['#1f4a24', '#2d5f2a', '#3f6e2e', '#4f7a34']

/** Paint the hole at `scale` pixels per yard; the page fits the canvas to its box. */
export function drawHole(canvas: HTMLCanvasElement, h: HoleView, opts: { trees: boolean; scale: number }): void {
  const W = h.width
  const H = h.height
  const s = opts.scale
  canvas.width = W * s
  canvas.height = H * s
  const ctx = canvas.getContext('2d')!
  const ground = document.createElement('canvas')
  ground.width = W
  ground.height = H
  const gctx = ground.getContext('2d')!
  const img = gctx.createImageData(W, H)
  const e = h.elevation
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const [r, g, b] = SURFACE_RGB[h.surface[i]] ?? [255, 0, 255]
      // Light from the top left: slopes facing it brighter (elevation is in feet, cells are yards).
      const dx = (e[y * W + Math.min(W - 1, x + 1)] - e[y * W + Math.max(0, x - 1)]) / 6
      const dy = (e[Math.min(H - 1, y + 1) * W + x] - e[Math.max(0, y - 1) * W + x]) / 6
      const shade = Math.max(0.55, Math.min(1.35, 1 + (-dx - dy) * 1.6))
      const o = i * 4
      img.data[o] = Math.min(255, r * shade)
      img.data[o + 1] = Math.min(255, g * shade)
      img.data[o + 2] = Math.min(255, b * shade)
      img.data[o + 3] = 255
    }
  gctx.putImageData(img, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(ground, 0, 0, W * s, H * s)
  ctx.save()
  ctx.scale(s, s)

  if (opts.trees) {
    const t = h.trees
    // Shadows first, then crowns, smallest last so they stay visible.
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    for (let k = 0; k < t.length; k += 6) {
      ctx.beginPath()
      ctx.arc(t[k] + t[k + 2] * 0.35, t[k + 1] + t[k + 2] * 0.35, t[k + 2], 0, Math.PI * 2)
      ctx.fill()
    }
    for (let k = 0; k < t.length; k += 6) {
      ctx.beginPath()
      ctx.arc(t[k], t[k + 1], t[k + 2], 0, Math.PI * 2)
      ctx.fillStyle = TREE_COLOURS[t[k + 5] % TREE_COLOURS.length]
      ctx.fill()
      ctx.lineWidth = 0.3
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.stroke()
    }
  }

  // Line of play.
  ctx.setLineDash([3, 3])
  ctx.lineWidth = 0.8
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.beginPath()
  h.path.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.stroke()
  ctx.setLineDash([])

  // Pin spots, the pin, the tee.
  for (const p of h.pinCandidates) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 0.9, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(h.pin.x, h.pin.y, 1.6, 0, Math.PI * 2)
  ctx.fillStyle = '#e2bd6a'
  ctx.fill()
  ctx.strokeStyle = '#2a1d05'
  ctx.lineWidth = 0.5
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(h.tee.x, h.tee.y, 2, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()
}
