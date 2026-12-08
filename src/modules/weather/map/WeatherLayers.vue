<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Map as MLMap } from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import { IconCheck, IconChevronDown, IconChevronUp, IconFocusCentered, IconX } from '@tabler/icons-vue'
import { fromLocal } from '@/lib/geo'
import { useOpsStore } from '@/stores/ops'
import { FLEET_MAP_KEY } from '@/modules/types'
import type { LngLat } from '@/types'
import { useWeatherStore, type LayerId } from '../store'
import { sectorPoints } from '../context'
import { corridor, fromFrame, intervalsAt, pointInShape, shapeBounds, toFrame, circle } from '../engine/geometry'
import { intensity } from '../engine/storm'
import { SIZE, stormShort } from '../presets'
import type { Shape, Storm, XY } from '../types'
import { STORM_ICON, arrow, etaText, placeOf } from '../ui/labels'
import { addWeatherImages } from './patterns'
import { LAYER_GROUP, SOURCES, TOP_LAYERS, weatherLayers } from './layers'
import { CATEGORY_COLORS, RAMPS, categoryInk, tickColors } from './palettes'
import { SCALE_NAME, anchorOf, categoryOf } from '../engine/track'
import type { FieldId, PaletteId } from '../store'

const ctx = inject(FLEET_MAP_KEY)!
const ws = useWeatherStore()
const ops = useOpsStore()

// ── geometry → GeoJSON ────────────────────────────────────────

const W = (s: Storm, q: XY): LngLat => fromLocal(...fromFrame(s.center, s.headingDeg, q))
const ringOf = (s: Storm, pts: XY[]): LngLat[] => {
  const r = pts.map((q) => W(s, q))
  return [...r, r[0]]
}
const poly = (coordinates: LngLat[][], properties: Record<string, unknown> = {}): Feature => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates } })
const line = (coordinates: LngLat[], properties: Record<string, unknown> = {}): Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } })
const point = (coordinates: LngLat, properties: Record<string, unknown> = {}): Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } })
const fc = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features })

/** Outer outline of a union shape, by casting rays from its middle (cached per storm). */
const hulls = new WeakMap<Storm, XY[]>()
function hullOf(s: Storm): XY[] {
  const cached = hulls.get(s)
  if (cached) return cached
  const shape: Shape = s.hazard.map((p) => ({ outer: p.outer }))
  const b = shapeBounds(shape)
  const c: XY = [(b.minU + b.maxU) / 2, (b.minV + b.maxV) / 2]
  const rMax = Math.hypot(b.maxU - b.minU, b.maxV - b.minV)
  const out: XY[] = []
  const steps = 240
  for (let k = 0; k < 144; k++) {
    const a = (k / 144) * Math.PI * 2
    const d: XY = [Math.cos(a), Math.sin(a)]
    for (let i = steps; i >= 0; i--) {
      const r = (i / steps) * rMax
      const q: XY = [c[0] + d[0] * r, c[1] + d[1] * r]
      if (pointInShape(shape, q) || i === 0) {
        out.push(q)
        break
      }
    }
  }
  hulls.set(s, out)
  return out
}

function frontV(s: Storm, u: number): number {
  const iv = intervalsAt(s.hazard, u)
  return iv.length ? iv[iv.length - 1][1] : shapeBounds(s.hazard).maxV
}

function build() {
  const bands: Feature[] = []
  const hail: Feature[] = []
  const hazard: Feature[] = []
  const front: Feature[] = []
  const iso: Feature[] = []
  const lightning: Feature[] = []
  const track: Feature[] = []
  const tornado: Feature[] = []
  const forecast: Feature[] = []
  const palette = ws.mode.palette
  const sector = sectorPoints(ops)
  const sc: XY = [(Math.min(...sector.map((p) => p[0])) + Math.max(...sector.map((p) => p[0]))) / 2, (Math.min(...sector.map((p) => p[1])) + Math.max(...sector.map((p) => p[1]))) / 2]

  for (const s of ws.storms) {
    const k = intensity(s, ws.simNow)
    for (const b of s.bands) {
      bands.push(poly([ringOf(s, b.poly.outer), ...(b.poly.holes ?? []).map((h) => ringOf(s, h))], { level: b.level, k }))
    }
    if (s.hail) hail.push(poly([ringOf(s, s.hail.outer)], { k }))
    hazard.push(poly([ringOf(s, hullOf(s))]))
    if (s.eyeM) hazard.push(poly([ringOf(s, circle(0, 0, s.eyeM, 48))]))

    if (s.front?.length) {
      front.push(line(s.front.map((q) => W(s, q))))
      s.front.forEach((q, i) => {
        if (i % 4 === 2) front.push(point(W(s, q), { rot: s.headingDeg }))
      })
    }

    // ETA isochrones: where the front will be in +10/+20/+30 min, across the sector's line
    const b = shapeBounds(s.hazard)
    const [us] = toFrame(s.center, s.headingDeg, sc)
    const u = Math.max(b.minU, Math.min(b.maxU, us))
    const v0 = frontV(s, u)
    const half = Math.min(12_000, (b.maxU - b.minU) / 2)
    for (const t of [10, 20, 30]) {
      const v = v0 + s.speedMs * t * 60
      iso.push(line([W(s, [u - half, v]), W(s, [u + half, v])], { kind: 'iso' }))
      iso.push(point(W(s, [u + half, v]), { label: `+${t} хв` }))
    }
    // motion arrow from the leading edge
    const len = s.speedMs * 8 * 60
    const tip: XY = [u, v0 + len]
    iso.push(line([W(s, [u, v0 + 300]), W(s, tip)], { kind: 'arrow' }))
    iso.push(line([W(s, [u - len * 0.12, tip[1] - len * 0.16]), W(s, tip), W(s, [u + len * 0.12, tip[1] - len * 0.16])], { kind: 'arrow' }))

    for (const st of s.strikes) lightning.push(point(fromLocal(...st.p), { age: (ws.simNow - st.t) / 600_000 }))

    if (s.vortex && s.corridorM !== undefined) {
      const half = s.corridorM / 2
      if (s.track.length > 1) track.push(poly([corridor(s.track, half).map((p) => fromLocal(...p))].map((r) => [...r, r[0]])))
      const ahead: XY[] = [s.vortex, [s.vortex[0], s.vortex[1] + s.speedMs * 30 * 60]]
      tornado.push(poly([ringOf(s, corridor(ahead, half + SIZE.tornado.marginM))], { kind: 'forecast' }))
      tornado.push(point(W(s, s.vortex), { kind: 'vortex' }))
    }

    // W5: history (pale), forecast with category markers, uncertainty cone
    const ft = ws.forecasts.get(s.id)
    const here = anchorOf(s)
    const L = (p: XY): LngLat => fromLocal(...p)
    const cat = (p: XY, windMs: number, extra: Record<string, unknown>) => {
      const c = categoryOf(s.type, windMs, s.ef)
      const color = c.scale === 'dot' ? '#F0F2F5' : CATEGORY_COLORS[palette][Math.min(5, c.level)]
      forecast.push(point(L(p), { kind: 'cat', label: c.label, color, ink: categoryInk(color), dot: c.scale === 'dot', ...extra }))
    }
    const hist = s.history ?? []
    if (hist.length) {
      forecast.push(line([...hist.map((h) => L(h.pos)), L(here)], { kind: 'path', past: true }))
      for (const h of hist) cat(h.pos, h.windMs, { past: true, hits: false })
    }
    if (ft && ft.points.length > 1) {
      if (ft.cone.length) forecast.push(poly([[...ft.cone.map(L), L(ft.cone[0])]], { kind: 'cone' }))
      forecast.push(line(ft.points.map((p) => L(p.pos)), { kind: 'path', past: false }))
      for (const p of ft.points.slice(1)) cat(p.pos, p.windMs, { past: false, hits: p.hits, time: ws.labelIn(s.id, p.tMin) })
    }
    if (s.type === 'hurricane') forecast.push(point(L(here), { kind: 'eye' }))
  }
  bands.sort((a, b) => (a.properties!.level as number) - (b.properties!.level as number))
  return { bands, hail, hazard, front, iso, lightning, track, tornado, forecast }
}

// ── layers ────────────────────────────────────────────────────

const visible = (id: string) => {
  // polygon bands are the fallback radar when no dBZ raster is drawn
  if (id === 'wx-bands') return ws.layers.radar && ws.mode.field === 'off'
  const g = LAYER_GROUP[id]
  if (g === 'always') return true
  if (g === 'track') return ws.mode.track
  return ws.layers[g]
}

function addLayers(m: MLMap) {
  if (m.getSource('wx-bands')) return
  addWeatherImages(m)
  for (const id of SOURCES) m.addSource(id, { type: 'geojson', data: fc([]) })
  // above the fields and their outlines, below coverage, NFZ, routes and field labels;
  // unit markers are DOM elements and always stay on top
  const before = m.getLayer('planned') ? 'planned' : undefined
  for (const layer of weatherLayers(visible)) m.addLayer(layer, TOP_LAYERS.has(layer.id) ? undefined : before)
}

function sync() {
  const f = build()
  ctx.setData('wx-bands', fc(f.bands))
  ctx.setData('wx-hail', fc(f.hail))
  ctx.setData('wx-hazard', fc(f.hazard))
  ctx.setData('wx-front', fc(f.front))
  ctx.setData('wx-isochrones', fc(f.iso))
  ctx.setData('wx-lightning', fc(f.lightning))
  ctx.setData('wx-track', fc(f.track))
  ctx.setData('wx-tornado', fc(f.tornado))
  ctx.setData('wx-forecast', fc(f.forecast))
  placeTags()
}

// ── storm tags (DOM, positioned over the map) ────────────────

interface Tag {
  id: string
  x: number
  y: number
  level: string
  title: string
  line: string
  icon: unknown
}
const tags = ref<Tag[]>([])
/** «кат. 4 · » for hurricanes, «Бофорт 11 · » for windstorms */
function catText(s: Storm): string {
  const c = categoryOf(s.type, s.windMs * intensity(s, ws.simNow), s.ef)
  if (c.scale === 'ss') return c.level === 0 ? 'тропічний шторм · ' : `кат. ${c.label} · `
  if (c.scale === 'bft') return `Бофорт ${c.label} · `
  return ''
}
function placeTags() {
  const m = ctx.map.value
  if (!m) return
  const box = m.getContainer()
  const w = box.clientWidth
  const h = box.clientHeight
  const out: Tag[] = []
  for (const s of ws.storms) {
    const p = m.project(W(s, [0, 0]))
    if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) continue
    const a = ws.assessmentById.get(s.id)
    const i = a?.impacts[0]
    const eta = i?.etaMin ?? a?.sectorWindow?.from
    out.push({
      id: s.id,
      x: p.x,
      y: p.y,
      level: a?.level ?? 'none',
      title: s.name ? `${s.name} · ${s.id}` : `${s.id} · ${stormShort(s.type, s.ef)}`,
      line: `${catText(s)}${arrow(s.headingDeg)} ${Math.round(s.speedMs * 3.6)} км/год${eta !== undefined ? ` · ${etaText(eta)} до ${placeOf(i)}` : ''}`,
      icon: STORM_ICON[s.type],
    })
  }
  tags.value = out
}

// ── camera ────────────────────────────────────────────────────

function showStorm() {
  const focus = ws.focus ? ws.stormById.get(ws.focus.stormId) : undefined
  const list = focus ? [focus] : ws.storms
  if (!list.length) return
  const pts: LngLat[] = sectorPoints(ops).map((p) => fromLocal(...p))
  for (const s of list) for (const q of hullOf(s)) pts.push(W(s, q))
  const pad = ctx.framePad()
  // the alert panel covers the right side of the stage
  if (ws.panelOpen && !ws.panelCollapsed) pad.right = Math.max(pad.right, 320 + 24 + 40)
  else if (ws.panelOpen) pad.top = Math.max(pad.top, 12 + 40 + 8 + 40 + 24) // the folded pill in the top-right corner
  // keep the storm clear of the weather controls and legend in the top-left corner
  const box = ctx.map.value?.getContainer().getBoundingClientRect()
  // the cluster box spans the free width; what covers the map is its children
  const kids = [...(clusterEl.value?.children ?? [])].map((e) => e.getBoundingClientRect())
  if (box && kids.length) {
    const below = Math.max(...kids.map((r) => r.bottom)) - box.top + 24
    const beside = Math.max(...kids.map((r) => r.right)) - box.left + 24
    // pad either from the top or from the left, whichever leaves the larger free area
    const areaTop = (box.width - pad.left - pad.right) * (box.height - Math.max(pad.top, below) - pad.bottom)
    const areaLeft = (box.width - Math.max(pad.left, beside) - pad.right) * (box.height - pad.top - pad.bottom)
    if (areaTop >= areaLeft) pad.top = Math.max(pad.top, below)
    else pad.left = Math.max(pad.left, beside)
  }
  // never ask for more padding than the map has room for (MapLibre then refuses to move)
  if (box) {
    const fitIn = (a: 'left' | 'top', b: 'right' | 'bottom', size: number) => {
      const room = size - 120
      const sum = pad[a] + pad[b]
      if (sum > room) {
        pad[a] = Math.floor((pad[a] * room) / sum)
        pad[b] = Math.floor((pad[b] * room) / sum)
      }
    }
    fitIn('left', 'right', box.width)
    fitIn('top', 'bottom', box.height)
  }
  ctx.fit(pts, pad, 900)
}

// ── wiring ────────────────────────────────────────────────────

let mapRef: MLMap | null = null
ctx.whenReady((m) => {
  mapRef = m
  addLayers(m)
  sync()
  m.on('move', placeTags)
  m.on('resize', placeTags)
})
const fieldLabel = computed(() => FIELDS.find((f) => f.id === ws.mode.field)?.label ?? '')

// the popover closes on an outside click or Esc
function onDocDown(e: PointerEvent) {
  if (ws.mode.open && clusterEl.value && !clusterEl.value.contains(e.target as Node)) ws.mode.open = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && ws.mode.open) ws.mode.open = false
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocDown)
  document.addEventListener('keydown', onKey)
})

/** One-line field scale on the map (opt-in «Шкала на карті»), only while the popover is closed. */
const miniLegend = computed(() => {
  const f = ws.mode.field
  if (f === 'off' || !ws.mode.scale || ws.mode.open) return null
  const r = RAMPS[f][ws.mode.palette]
  return { name: FIELDS.find((x) => x.id === f)?.label ?? '', unit: f === 'dbz' && r.stepped ? 'мм/год' : r.unit, colors: tickColors(r), min: r.ticks[0], max: r.ticks[r.ticks.length - 1] }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocDown)
  document.removeEventListener('keydown', onKey)
  mapRef?.off('move', placeTags)
  mapRef?.off('resize', placeTags)
  mapRef = null
})

watch(() => ws.storms, () => ctx.whenReady(sync))
watch(() => ws.assessments, placeTags)
watch(() => ws.mode.palette, () => ctx.whenReady(sync))
watch(
  () => ({ ...ws.layers, field: ws.mode.field, track: ws.mode.track }),
  () =>
    ctx.whenReady((m) => {
      for (const id of Object.keys(LAYER_GROUP)) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', visible(id) ? 'visible' : 'none')
    }),
)
watch(
  () => ws.flyNonce,
  () => ctx.whenReady(() => setTimeout(showStorm, 0)),
)

const TOGGLES: { id: LayerId; label: string }[] = [
  { id: 'radar', label: 'Радар опадів' },
  { id: 'lightning', label: 'Блискавки' },
  { id: 'motion', label: 'Рух і ETA' },
]
const FIELDS: { id: FieldId; label: string }[] = [
  { id: 'off', label: 'Вимк' },
  { id: 'dbz', label: 'Опади' },
  { id: 'wind', label: 'Вітер' },
  { id: 'cape', label: 'CAPE' },
  { id: 'temp', label: 'Темп.' },
]
const PALETTES: { id: PaletteId; label: string }[] = [
  { id: 'operational', label: 'Оперативна' },
  { id: 'classic', label: 'Класична' },
]
const hasStorms = computed(() => ws.storms.length > 0)
const clusterEl = ref<HTMLElement | null>(null)
const toggle = (id: LayerId) => (ws.layers[id] = !ws.layers[id])

/** Legend of the active field (W5): one swatch per stop. */
const fieldLegend = computed(() => {
  const f = ws.mode.field
  if (f === 'off') return null
  const r = RAMPS[f][ws.mode.palette]
  return { title: r.title, source: r.source, colors: tickColors(r), ticks: r.ticks }
})

/** Category scale of the storm in focus (hurricane / tornado / windstorm). */
const categoryLegend = computed(() => {
  if (!ws.mode.track) return null
  const s = (ws.focus && ws.stormById.get(ws.focus.stormId)) ?? ws.storms.find((x) => x.type !== 'thunderstorm' && x.type !== 'squall')
  if (!s || s.type === 'thunderstorm' || s.type === 'squall') return null
  const colors = CATEGORY_COLORS[ws.mode.palette]
  const items =
    s.type === 'hurricane'
      ? ['TS', '1', '2', '3', '4', '5'].map((label, i) => ({ label, color: colors[i] }))
      : s.type === 'tornado'
        ? [0, 1, 2, 3, 4, 5].map((i) => ({ label: `EF${i}`, color: colors[i] }))
        : ['10', '11', '12'].map((label, i) => ({ label, color: colors[i + 1] }))
  const scale = s.type === 'hurricane' ? SCALE_NAME.ss : s.type === 'tornado' ? SCALE_NAME.ef : SCALE_NAME.bft
  return { scale, items: items.map((x) => ({ ...x, ink: categoryInk(x.color) })) }
})

function scaleKm(): string {
  const m = ctx.map.value
  if (!m) return ''
  const c = m.getCenter()
  const mPerPx = (40_075_016 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom())
  const km = (mPerPx * 80) / 1000
  const nice = [0.5, 1, 2, 5, 10, 20, 50, 100].find((x) => x >= km) ?? 100
  return `${nice} км`
}
const scale = ref('')
watch(tags, () => (scale.value = scaleKm()))
</script>

<template>
  <div ref="clusterEl" class="wxl" aria-label="Метеошари">
    <div class="wxl__row">
      <button class="wxl__btn wxl__main" :aria-expanded="ws.mode.open" aria-haspopup="dialog" @click="ws.mode.open = !ws.mode.open">
        <component :is="ws.mode.open ? IconChevronUp : IconChevronDown" :size="14" />Метео · {{ fieldLabel }}
      </button>
      <button v-if="hasStorms" class="wxl__btn" aria-label="Показати шторм" title="Показати шторм разом із сектором" @click="showStorm"><IconFocusCentered :size="14" /></button>
    </div>
    <div v-if="ws.mode.open" class="wxl__pop" role="dialog" aria-label="Метеошари">
    <div class="wxl__row">
      <div class="wxl__seg" role="radiogroup" aria-label="Метеополе">
        <button v-for="f in FIELDS" :key="f.id" role="radio" :aria-checked="ws.mode.field === f.id" @click="ws.mode.field = f.id">{{ f.label }}</button>
      </div>
      <div class="wxl__seg" role="radiogroup" aria-label="Палітра">
        <button v-for="p in PALETTES" :key="p.id" role="radio" :aria-checked="ws.mode.palette === p.id" @click="ws.mode.palette = p.id">{{ p.label }}</button>
      </div>
    </div>
    <div class="wxl__row">
      <div class="wxl__toggles" role="group" aria-label="Шари">
        <button :aria-pressed="ws.mode.particles" @click="ws.mode.particles = !ws.mode.particles">
          <IconCheck v-if="ws.mode.particles" :size="13" stroke="2" />Лінії вітру
        </button>
        <template v-if="hasStorms">
          <button :aria-pressed="ws.mode.track" @click="ws.mode.track = !ws.mode.track"><IconCheck v-if="ws.mode.track" :size="13" stroke="2" />Трек і конус</button>
          <button v-for="t in TOGGLES" :key="t.id" :aria-pressed="ws.layers[t.id]" @click="toggle(t.id)">
            <IconCheck v-if="ws.layers[t.id]" :size="13" stroke="2" />{{ t.label }}
          </button>
        </template>
      </div>
      <button :aria-pressed="ws.mode.scale" class="wxl__btn wxl__scalebtn" :disabled="ws.mode.field === 'off'" @click="ws.mode.scale = !ws.mode.scale">
        <IconCheck v-if="ws.mode.scale" :size="13" stroke="2" />Шкала на карті
      </button>
    </div>

    <div v-if="fieldLegend || hasStorms" class="wxl__legend">
      <div class="wxl__lh">
        <span>{{ fieldLegend ? fieldLegend.title : 'Легенда' }}<span v-if="fieldLegend" class="dim"> · {{ fieldLegend.source }}</span></span>
      </div>
      <template v-if="fieldLegend">
        <div class="wxl__sw" :style="{ gridTemplateColumns: `repeat(${fieldLegend.colors.length}, minmax(0, 1fr))` }">
          <i v-for="(c, k) in fieldLegend.colors" :key="k" :style="{ background: c }"></i>
        </div>
        <div class="mono wxl__tk" :style="{ gridTemplateColumns: `repeat(${fieldLegend.ticks.length}, minmax(0, 1fr))` }">
          <span v-for="t in fieldLegend.ticks" :key="t">{{ t }}</span>
        </div>
      </template>
      <template v-else-if="ws.layers.radar">
        <div class="wxl__scale"><span>Опади, мм/год</span><span class="wx-scale grow"><i></i><i></i><i></i><i></i></span></div>
        <div class="mono wxl__ticks"><span></span><span>0.5</span><span>4</span><span>16</span><span>50+</span></div>
      </template>

      <div v-if="categoryLegend" class="wxl__cats">
        <span v-for="c in categoryLegend.items" :key="c.label" class="wxl__cat mono" :style="{ background: c.color, color: c.ink }">{{ c.label }}</span>
        <span class="wxl__catname">{{ categoryLegend.scale }}</span>
      </div>
      <div v-if="hasStorms && ws.mode.track" class="wxl__keys">
        <span><i class="wxl__ring"></i>зачіпає сектор</span>
        <span><svg width="18" height="10" aria-hidden="true"><path d="M1 9 L17 1" stroke="#F0F2F5" stroke-opacity=".75" stroke-width="1.2" stroke-dasharray="4 3" /></svg>конус прогнозу</span>
        <span><svg width="18" height="4" aria-hidden="true"><path d="M0 2H18" stroke="#F0F2F5" stroke-opacity=".45" stroke-width="1.5" /></svg>пройдено</span>
      </div>
      <div v-if="hasStorms" class="wxl__keys">
        <span><svg width="14" height="10" aria-hidden="true"><rect width="14" height="10" fill="#C3A6F7" /><path d="M-2 8L4 -2M2 12L10 -2M8 12L16 -2" stroke="#171B21" stroke-opacity=".7" stroke-width="1.3" /></svg>Град</span>
        <span><svg width="10" height="14" viewBox="-5 -7 10 14" aria-hidden="true"><path d="M1 -7 L-4 1 L0 1 L-2 7 L4 -1 L0 -1 L2 -7 Z" fill="#F0F2F5" /></svg>Блискавка</span>
        <span><svg width="18" height="8" aria-hidden="true"><path d="M0 3H18" stroke="#F5A524" stroke-width="2" stroke-dasharray="5 3" /><path d="M6 3L12 3L9 8Z" fill="#F5A524" /></svg>Шквал</span>
        <span><svg width="16" height="4" aria-hidden="true"><path d="M0 2H16" stroke="#F0F2F5" stroke-opacity=".6" stroke-dasharray="2 3" /></svg>ETA</span>
        <span class="mono wxl__km">{{ scale }}</span>
      </div>
    </div>
    </div>
  </div>

  <div v-if="miniLegend" class="wxl__mini" aria-label="Шкала метеополя">
    <span class="wxl__mini-t">{{ miniLegend.name }}</span>
    <span class="mono dim">{{ miniLegend.min }}</span>
    <span class="wxl__mini-sw"><i v-for="(c, k) in miniLegend.colors" :key="k" :style="{ background: c }"></i></span>
    <span class="mono dim">{{ miniLegend.max }} {{ miniLegend.unit }}</span>
    <button class="wxl__mini-x" aria-label="Сховати шкалу" title="Сховати шкалу" @click="ws.mode.scale = false"><IconX :size="12" /></button>
  </div>

  <button
    v-for="t in tags"
    :key="t.id"
    class="wxl__tag"
    :data-level="t.level"
    :style="{ left: `${t.x}px`, top: `${t.y}px` }"
    :aria-label="`${t.title}: відкрити панель тривоги`"
    @click="ws.openPanel(t.id)"
  >
    <span class="wxl__tag-title wx-level" :data-level="t.level"><component :is="t.icon" :size="14" />{{ t.title }}</span>
    <span class="mono muted">{{ t.line }}</span>
  </button>
</template>

<style scoped>
.wxl {
  position: absolute;
  z-index: 3;
  top: 12px;
  /* next to the core «Схема · Супутник» switch */
  left: calc(var(--cl, 12px) + 142px);
  /* stop before the zoom column on the right, wrap inside the free width */
  right: calc(var(--cr, 12px) + 44px);
  transition:
    left 160ms ease,
    right 160ms ease;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  pointer-events: none;
}
.wxl > * {
  pointer-events: auto;
  max-width: 100%;
}
.wxl__main {
  height: 32px;
}
.wxl__pop {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
}
.wxl__scalebtn {
  height: 34px;
}
.wxl__scalebtn[aria-pressed='true'] {
  color: var(--c-text);
}
.wxl__scalebtn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.wxl__mini {
  position: absolute;
  z-index: 2;
  left: var(--ll, 12px);
  bottom: 54px;
  height: 26px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px 0 8px;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: var(--r-md);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
  font-size: var(--fs-xs);
  color: var(--c-text-2);
  transition: left 160ms ease;
}
.wxl__mini-sw {
  display: flex;
  gap: 1px;
}
.wxl__mini-sw i {
  width: 14px;
  height: 8px;
}
.wxl__mini-x {
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-text-3);
  cursor: pointer;
}
.wxl__mini-x:hover {
  color: var(--c-text);
}
.wxl__row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.wxl__toggles,
.wxl__btn,
.wxl__legend,
.wxl__tag {
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: var(--r-md);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
}
.wxl__toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
}
.wxl__seg {
  display: flex;
  flex-wrap: wrap;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: var(--r-md);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
}
.wxl__seg button {
  height: 30px;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: var(--c-text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.wxl__seg button + button {
  border-left: 1px solid var(--c-line);
}
.wxl__seg button[aria-checked='true'] {
  background: var(--c-raised);
  color: var(--c-text);
  font-weight: 500;
}
.wxl__lh {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.wxl__sw {
  display: grid;
  gap: 2px;
}
.wxl__sw i {
  height: 8px;
}
.wxl__tk {
  display: grid;
  margin-top: -4px;
  color: var(--c-text-3);
  font-size: 10px;
}
.wxl__cats {
  display: flex;
  align-items: center;
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--c-line);
}
.wxl__cat {
  min-width: 20px;
  height: 20px;
  padding: 0 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #171b21;
  border-radius: 10px;
  font-size: 9px;
  font-weight: 600;
}
.wxl__catname {
  margin-left: 4px;
}
.wxl__ring {
  width: 14px;
  height: 14px;
  border: 2px solid var(--c-critical);
  border-radius: 50%;
}
.wxl__toggles button {
  height: 26px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.wxl__toggles button[aria-pressed='true'] {
  background: var(--c-raised);
  color: var(--c-text);
  font-weight: 500;
}
.wxl__btn {
  height: 34px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  color: var(--c-text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.wxl__btn:hover {
  color: var(--c-text);
}
.wxl__legend {
  width: 356px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  font-size: var(--fs-xs);
  color: var(--c-text-2);
}
.wxl__scale {
  display: flex;
  align-items: center;
  gap: 8px;
}
.wxl__ticks {
  display: grid;
  grid-template-columns: 88px repeat(4, minmax(0, 1fr));
  margin-top: -6px;
  color: var(--c-text-3);
  font-size: 10px;
}
.wxl__keys {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--c-line);
}
.wxl__keys span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.wxl__km {
  margin-left: auto;
  padding-left: 10px;
  border-left: 1px solid var(--c-line-strong);
}
.wxl__tag {
  position: absolute;
  z-index: 1;
  transform: translate(-50%, calc(-100% - 22px));
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 9px;
  font-size: var(--fs-xs);
  text-align: left;
  color: var(--c-text);
  white-space: nowrap;
  cursor: pointer;
}
.wxl__tag[data-level='warning'] {
  border-color: var(--c-warning-line);
}
.wxl__tag[data-level='critical'] {
  border-color: var(--wx-critical-line);
}
.wxl__tag-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
</style>
