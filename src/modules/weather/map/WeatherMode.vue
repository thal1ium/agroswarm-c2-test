<script setup lang="ts">
/**
 * Weather map mode (W5): the scalar field raster, wind particles and the value under the
 * cursor. The raster is a small canvas handed to MapLibre as a canvas source; the browser
 * scales it bilinearly.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ImageSource, Map as MLMap, MapMouseEvent } from 'maplibre-gl'
import { toLocal } from '@/lib/geo'
import { useOpsStore } from '@/stores/ops'
import { FLEET_MAP_KEY } from '@/modules/types'
import type { LngLat } from '@/types'
import { useWeatherStore } from '../store'
import { fieldGrid, rainRate, sample, windGrid, windVector, dbzFromRate } from '../engine/fields'
import { PHENOMENON_ICON, STORM_ICON, arrow } from '../ui/labels'
import { stormAtPoint } from '../engine/phenomena'
import { etaToPoint } from '../engine/eta'
import { stormShort } from '../presets'
import type { Component } from 'vue'
import { RAMPS, rampLut } from './palettes'
import { WindParticles } from './particles'

const ctx = inject(FLEET_MAP_KEY)!
const ws = useWeatherStore()
const ops = useOpsStore()

const COLS = 160
const ROWS = 100
const WCOLS = 64
const WROWS = 40
const MIN_INTERVAL_MS = 1000

// ── field raster ──────────────────────────────────────────────

const raster = document.createElement('canvas')
raster.width = COLS
raster.height = ROWS
const r2d = raster.getContext('2d')
const image = r2d?.createImageData(COLS, ROWS)
const luts = new Map<string, ReturnType<typeof rampLut>>()

interface Extent {
  w: number
  e: number
  s: number
  n: number
}
function extentOf(m: MLMap): Extent {
  const b = m.getBounds()
  const dx = (b.getEast() - b.getWest()) * 0.1
  const dy = (b.getNorth() - b.getSouth()) * 0.1
  return {
    w: b.getWest() - dx,
    e: b.getEast() + dx,
    s: Math.max(-80, b.getSouth() - dy),
    n: Math.min(80, b.getNorth() + dy),
  }
}

function renderField(m: MLMap) {
  const field = ws.mode.field
  if (!m.getLayer('wx-field')) return
  m.setLayoutProperty('wx-field', 'visibility', field === 'off' ? 'none' : 'visible')
  if (field === 'off' || !r2d || !image) return
  const ext = extentOf(m)
  const at = (i: number, j: number) => toLocal([ext.w + ((i + 0.5) / COLS) * (ext.e - ext.w), ext.n - ((j + 0.5) / ROWS) * (ext.n - ext.s)])
  const grid = fieldGrid(field, COLS, ROWS, at, ws.simNow, ws.storms, ws.fieldBg())
  const key = `${field}:${ws.mode.palette}`
  let l = luts.get(key)
  if (!l) luts.set(key, (l = rampLut(RAMPS[field][ws.mode.palette])))
  const { lut, min, max } = l
  const d = image.data
  for (let k = 0; k < grid.length; k++) {
    const idx = Math.max(0, Math.min(511, Math.round(((grid[k] - min) / (max - min)) * 511))) * 4
    d[k * 4] = lut[idx]
    d[k * 4 + 1] = lut[idx + 1]
    d[k * 4 + 2] = lut[idx + 2]
    d[k * 4 + 3] = lut[idx + 3]
  }
  r2d.putImageData(image, 0, 0)
  // an image source keeps showing the previous picture until the new one is decoded, so
  // updates never flash; corners go top-left, top-right, bottom-right, bottom-left
  const src = m.getSource('wx-field') as ImageSource | undefined
  if (!src) return
  src.updateImage({ url: raster.toDataURL(), coordinates: corners(ext) })
  if (m.getPaintProperty('wx-field', 'raster-opacity') !== 1) src.once('data', () => m.setPaintProperty('wx-field', 'raster-opacity', 1))
}

const corners = (e: Extent): [[number, number], [number, number], [number, number], [number, number]] => [
  [e.w, e.n],
  [e.e, e.n],
  [e.e, e.s],
  [e.w, e.s],
]

// ── wind particles ────────────────────────────────────────────

let particles: WindParticles | null = null
const moving = ref(false)
const hidden = ref(typeof document !== 'undefined' && document.hidden)

function updateWindGrid(m: MLMap) {
  if (!particles) return
  const { w, h } = particles.size
  const grid = windGrid(
    WCOLS,
    WROWS,
    (i, j) => {
      const ll = m.unproject([(i / (WCOLS - 1)) * w, (j / (WROWS - 1)) * h])
      return toLocal([ll.lng, ll.lat])
    },
    ws.simNow,
    ws.storms,
    ws.fieldBg(),
  )
  particles.setGrid(grid, WCOLS, WROWS)
}

const particlesOn = computed(() => ws.mode.particles)
function syncParticles() {
  const m = ctx.map.value
  if (!m) return
  if (!particlesOn.value) {
    particles?.destroy()
    particles = null
    return
  }
  if (!particles) {
    particles = new WindParticles(m.getCanvasContainer(), m.getCanvas().nextSibling, m.getContainer())
    updateWindGrid(m)
    particles.restart()
  }
  if (moving.value) {
    particles.stop()
    particles.clear()
  } else if (ops.simPaused || hidden.value) particles.stop()
  else particles.start()
}

// ── refresh scheduling ────────────────────────────────────────

let last = 0
let pending = 0
function refresh(force = false) {
  const m = ctx.map.value
  if (!m || moving.value) return // moveend redraws for the new extent
  const now = performance.now()
  if (!force && now - last < MIN_INTERVAL_MS) {
    // run once more when the interval is over, so the last change is not lost
    if (!pending) pending = window.setTimeout(() => ((pending = 0), refresh()), MIN_INTERVAL_MS - (now - last))
    return
  }
  last = now
  renderField(m)
  if (particles && !moving.value) updateWindGrid(m)
}

function onMoveStart() {
  moving.value = true
  syncParticles()
}
/** While zooming the old raster would show as a box of the old extent: fade it out. */
function onZoomStart() {
  const m = ctx.map.value
  if (m?.getLayer('wx-field')) m.setPaintProperty('wx-field', 'raster-opacity', 0)
}
function onMoveEnd() {
  moving.value = false
  const m = ctx.map.value
  if (m) {
    renderField(m)
    if (particles) {
      updateWindGrid(m)
      particles.restart()
    }
  }
  syncParticles()
}
function onResize() {
  particles?.resize()
  onMoveEnd()
}
function onVisibility() {
  hidden.value = document.hidden
  syncParticles()
}

ctx.whenReady((m) => {
  if (!m.getSource('wx-field')) {
    const b = extentOf(m)
    m.addSource('wx-field', { type: 'image', url: raster.toDataURL(), coordinates: corners(b) })
    // above the basemap and the field fills, under the field outlines and every vector layer
    m.addLayer(
      { id: 'wx-field', type: 'raster', source: 'wx-field', layout: { visibility: 'none' }, paint: { 'raster-opacity': 1, 'raster-opacity-transition': { duration: 250, delay: 0 }, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      m.getLayer('fields-line') ? 'fields-line' : undefined,
    )
  }
  m.on('movestart', onMoveStart)
  m.on('movestart', closePopup)
  m.on('click', onClick)
  m.on('zoomstart', onZoomStart)
  m.on('moveend', onMoveEnd)
  m.on('resize', onResize)
  m.on('mousemove', onHover)
  m.on('mouseout', onLeave)
  refresh(true)
  syncParticles()
})

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('pointerdown', onDocDown)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  document.removeEventListener('pointerdown', onDocDown)
  document.removeEventListener('keydown', onKey)
  clearTimeout(pending)
  particles?.destroy()
  particles = null
  const m = ctx.map.value
  if (m) {
    m.off('movestart', onMoveStart)
    m.off('movestart', closePopup)
    m.off('click', onClick)
    m.off('zoomstart', onZoomStart)
    m.off('moveend', onMoveEnd)
    m.off('resize', onResize)
    m.off('mousemove', onHover)
    m.off('mouseout', onLeave)
  }
})

watch(() => ws.storms, () => refresh())
watch(() => [ws.mode.field, ws.mode.palette], () => refresh(true))
watch(() => [ws.mode.particles, ops.simPaused], () => ctx.whenReady(syncParticles))

// ── value under the cursor ───────────────────────────────────

const hover = ref<{ x: number; y: number; text: string } | null>(null)
const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
let hoverRaf = 0
let lastEvt: MapMouseEvent | null = null

function onHover(e: MapMouseEvent) {
  lastEvt = e
  if (hoverRaf) return
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0
    if (lastEvt) hover.value = readout(lastEvt)
  })
}
function onLeave() {
  lastEvt = null
  hover.value = null
}

function readout(e: MapMouseEvent): { x: number; y: number; text: string } | null {
  const field = ws.mode.field
  if (field === 'off' && !ws.mode.particles) return null
  const p = toLocal([e.lngLat.lng, e.lngLat.lat] as LngLat)
  const bg = ws.fieldBg()
  const [u, v] = windVector(p, ws.simNow, ws.storms, bg)
  const sp = Math.hypot(u, v)
  const dir = (Math.atan2(u, v) * 180) / Math.PI
  const wind = `${arrow(dir)} ${Math.round(sp)} м/с`
  let value = ''
  switch (field) {
    case 'dbz': {
      const r = rainRate(p, ws.storms)
      value = r > 0 ? `${Math.round(dbzFromRate(r))} dBZ · ${r} мм/год` : 'без опадів'
      break
    }
    case 'cape':
      value = `${nf.format(sample('cape', p, ws.simNow, ws.storms, bg))} Дж/кг`
      break
    case 'temp': {
      const t = sample('temp', p, ws.simNow, ws.storms, bg)
      value = `${t >= 0 ? '+' : '−'}${Math.abs(t).toFixed(1)} °C`
      break
    }
  }
  return { x: e.point.x, y: e.point.y, text: value ? `${value} · ${wind}` : wind }
}

// ── click popup: what is happening at this point ─────────────

interface Popup {
  x: number
  y: number
  head?: { icon: Component; text: string }
  items: { icon: Component; label: string; value: string }[]
  bg: string
  hazard: string
}
const popup = ref<Popup | null>(null)
const popupEl = ref<HTMLElement | null>(null)
const POP_W = 290

function closePopup() {
  popup.value = null
}
function onDocDown(e: PointerEvent) {
  if (!popup.value) return
  const t = e.target as Node
  const m = ctx.map.value
  // a click on the map itself re-anchors the popup (handled by the map click)
  if (popupEl.value?.contains(t) || m?.getCanvas().contains(t)) return
  popup.value = null
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') popup.value = null
}

function onClick(e: MapMouseEvent) {
  const m = ctx.map.value
  if (!m) return
  const p = toLocal([e.lngLat.lng, e.lngLat.lat] as LngLat)
  const bg = ws.fieldBg()
  const found = stormAtPoint(ws.storms, p, ws.simNow)
  const [u, v] = windVector(p, ws.simNow, ws.storms, bg)
  const t = sample('temp', p, ws.simNow, ws.storms, bg)
  const bgLine = `${arrow((Math.atan2(u, v) * 180) / Math.PI)} ${Math.round(Math.hypot(u, v))} м/с · CAPE ${nf.format(sample('cape', p, ws.simNow, ws.storms, bg))} Дж/кг · ${t >= 0 ? '+' : '−'}${Math.abs(t).toFixed(1)} °C`
  // the earliest hazard window over this point from any storm
  let win: { from: number; to: number } | null = null
  let owner = 'live'
  for (const s of ws.storms) {
    const w = etaToPoint(s, p, { simNow: ws.simNow })
    if (w && (!win || w.from < win.from)) {
      win = w
      owner = s.id
    }
  }
  const at = (min: number) => ws.labelIn(owner, min)
  const box = m.getContainer()
  const x = e.point.x + POP_W + 16 > box.clientWidth ? e.point.x - POP_W - 12 : e.point.x + 12
  const y = Math.min(e.point.y + 12, box.clientHeight - 200)
  popup.value = {
    x: Math.max(8, x),
    y: Math.max(8, y),
    head: found ? { icon: STORM_ICON[found.storm.type], text: `${found.storm.id} · ${found.storm.name ? `${stormShort(found.storm.type)} «${found.storm.name}»` : stormShort(found.storm.type, found.storm.ef)}` } : undefined,
    items: (found?.items ?? []).map((i) => ({ icon: PHENOMENON_ICON[i.icon], label: i.label, value: i.value })),
    bg: bgLine,
    hazard: win ? `Небезпека тут: ${win.from < 0.5 ? 'зараз' : at(win.from)}–${at(win.to)}` : 'Поза зоною небезпеки',
  }
}
</script>

<template>
  <div v-if="popup" ref="popupEl" class="wx-pop glass" role="dialog" aria-label="Метеоявища в точці" :style="{ left: `${popup.x}px`, top: `${popup.y}px`, width: `${POP_W}px` }">
    <div v-if="popup.head" class="wx-pop__head"><component :is="popup.head.icon" :size="15" />{{ popup.head.text }}</div>
    <ul v-if="popup.items.length" class="wx-pop__list">
      <li v-for="(i, k) in popup.items" :key="k"><component :is="i.icon" :size="15" class="muted" /><span class="grow">{{ i.label }}</span><span class="mono muted">{{ i.value }}</span></li>
    </ul>
    <p v-else class="wx-pop__none">Без небезпечних явищ</p>
    <p class="mono dim wx-pop__bg">{{ popup.bg }}</p>
    <p class="wx-pop__hz" :class="popup.hazard.startsWith('Небезпека') ? 't-warning' : 'muted'">{{ popup.hazard }}</p>
  </div>
  <div v-if="hover" class="wx-readout mono" :style="{ left: `${hover.x + 16}px`, top: `${hover.y + 16}px` }" aria-hidden="true">{{ hover.text }}</div>
</template>

<style scoped>
.wx-pop {
  position: absolute;
  z-index: 3;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--fs-sm);
}
.wx-pop p {
  margin: 0;
}
.wx-pop__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.wx-pop__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wx-pop__list li {
  display: grid;
  grid-template-columns: 16px auto 1fr;
  gap: 8px;
  align-items: center;
}
.wx-pop__list li .mono {
  text-align: right;
  font-size: var(--fs-xs);
}
.wx-pop__none {
  color: var(--c-text-2);
}
.wx-pop__bg {
  font-size: var(--fs-xs);
  padding-top: 6px;
  border-top: 1px solid var(--c-line);
}
.wx-readout {
  position: absolute;
  z-index: 2;
  padding: 5px 10px;
  border: 1px solid rgb(255 255 255 / 0.12);
  border-radius: 14px;
  background: rgb(30 35 43 / 0.9);
  color: var(--c-text);
  font-size: var(--fs-sm);
  white-space: nowrap;
  pointer-events: none;
}
</style>
