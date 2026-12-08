/**
 * Canvas-drawn images for the radar layers: the hail hatch (fill-pattern), the lightning
 * bolt, the gust-front triangle and the tornado vortex. Drawn at 2× for crisp edges.
 */
import type { Map as MLMap } from 'maplibre-gl'

const PR = 2

function draw(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = w * PR
  canvas.height = h * PR
  const c = canvas.getContext('2d')
  if (!c) return null
  c.scale(PR, PR)
  paint(c)
  return c.getImageData(0, 0, canvas.width, canvas.height)
}

/** W4 hail: dark 45° hatch over the extreme band colour. Seamless 6×6 tile. */
function hail(c: CanvasRenderingContext2D) {
  c.fillStyle = '#C3A6F7'
  c.fillRect(0, 0, 6, 6)
  c.strokeStyle = 'rgba(23, 27, 33, 0.7)'
  c.lineWidth = 1.3
  c.beginPath()
  for (const o of [-6, 0, 6]) {
    c.moveTo(o, 6)
    c.lineTo(o + 6, 0)
  }
  c.stroke()
}

/** W1 lightning glyph: white with a dark outline. */
function bolt(c: CanvasRenderingContext2D) {
  c.translate(7, 8)
  c.beginPath()
  c.moveTo(1, -7)
  c.lineTo(-4, 1)
  c.lineTo(0, 1)
  c.lineTo(-2, 7)
  c.lineTo(4, -1)
  c.lineTo(0, -1)
  c.lineTo(2, -7)
  c.closePath()
  c.fillStyle = '#F0F2F5'
  c.strokeStyle = '#171B21'
  c.lineWidth = 0.9
  c.fill()
  c.stroke()
}

/** Gust-front tooth, pointing up (north); rotated by the storm heading on the map. */
function tooth(c: CanvasRenderingContext2D) {
  c.beginPath()
  c.moveTo(6, 1)
  c.lineTo(12, 10)
  c.lineTo(0, 10)
  c.closePath()
  c.fillStyle = '#F5A524'
  c.fill()
}

/** Tornado vortex marker: dark disc, red ring, curled arms. */
function vortex(c: CanvasRenderingContext2D) {
  c.translate(12, 12)
  c.beginPath()
  c.arc(0, 0, 10.5, 0, Math.PI * 2)
  c.fillStyle = '#171B21'
  c.fill()
  c.lineWidth = 1.6
  c.strokeStyle = '#F25C54'
  c.stroke()
  c.lineWidth = 1.4
  c.strokeStyle = '#F0F2F5'
  c.lineCap = 'round'
  for (let k = 0; k < 3; k++) {
    c.save()
    c.rotate((k * Math.PI * 2) / 3)
    c.beginPath()
    c.arc(2.2, 0, 4.6, Math.PI * 0.9, Math.PI * 1.75)
    c.stroke()
    c.restore()
  }
}

/** W5 hurricane symbol: dark disc, two white swirl arms, open eye. */
function hurricane(c: CanvasRenderingContext2D) {
  c.translate(27, 27)
  c.beginPath()
  c.arc(0, 0, 26, 0, Math.PI * 2)
  c.fillStyle = 'rgba(23, 27, 33, 0.55)'
  c.fill()
  c.fillStyle = '#F0F2F5'
  c.fill(new Path2D('M-4 -19 A 19 19 0 0 1 17 6 L 8 4 A 10 10 0 0 0 -2 -10 Z'))
  c.fill(new Path2D('M4 19 A 19 19 0 0 1 -17 -6 L -8 -4 A 10 10 0 0 0 2 10 Z'))
  c.beginPath()
  c.arc(0, 0, 5, 0, Math.PI * 2)
  c.fillStyle = '#171B21'
  c.fill()
}

export function addWeatherImages(m: MLMap) {
  const images: [string, number, number, (c: CanvasRenderingContext2D) => void][] = [
    ['wx-hail', 6, 6, hail],
    ['wx-bolt', 14, 16, bolt],
    ['wx-tooth', 12, 11, tooth],
    ['wx-vortex', 24, 24, vortex],
    ['wx-hurricane', 54, 54, hurricane],
  ]
  for (const [id, w, h, paint] of images) {
    if (m.hasImage(id)) continue
    const img = draw(w, h, paint)
    if (img) m.addImage(id, img, { pixelRatio: PR })
  }
}
