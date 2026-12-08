import { computed, inject, watch } from 'vue'
import { useOpsStore } from '@/stores/ops'
import { clock } from '@/lib/format'
import { PLANNER_KEY } from '@/modules/types'
import { useWeatherStore } from '../store'
import { analyzeField } from '../planner'
import type { StartOption } from '../engine/window'

/** Weather window over the planned field, shared by the strip and the start panel. */
export function usePlannerWeather() {
  const api = inject(PLANNER_KEY)!
  const ws = useWeatherStore()
  const ops = useOpsStore()

  const analysis = computed(() => {
    void ws.storms // swapped every tick while storms move
    return analyzeField(ws.storms, ops, api.ctx.fieldId, api.ctx.durationMin, ws.simNow, ws.fieldBg().windMs)
  })
  const hasStorms = computed(() => ws.storms.length > 0)
  const options = computed(() => analysis.value.options)

  /** The option in effect: the operator's choice if it is available, else the recommended one. */
  const chosen = computed<StartOption>(() => {
    const o = options.value
    return o.find((x) => x.id === ws.planner.choice && x.available) ?? o.find((x) => x.recommended) ?? o[0]
  })
  watch(
    () => options.value.map((o) => `${o.id}:${o.available}`).join(),
    () => {
      const o = options.value.find((x) => x.id === ws.planner.choice)
      if (!o?.available) ws.planner.choice = (options.value.find((x) => x.recommended) ?? options.value[0]).id
    },
    { immediate: true },
  )

  /** Mission interval for the chosen start, minutes from now. */
  const interval = computed(() => {
    const c = chosen.value
    const a = c.startMin
    const b = c.id === 'partial' ? (c.untilMin ?? 0) : a + api.ctx.durationMin
    return { a, b }
  })

  /**
   * Label of a moment `min` from now. «Now» is the live clock; future moments come from
   * the storms, so they use the first storm's frozen anchor and don't drift at ×8/×20.
   */
  const at = (min: number) => (min < 0.5 ? clock(ops.now, false) : ws.labelIn(ws.storms[0]?.id ?? 'planner', min))

  return { api, ws, ops, analysis, hasStorms, options, chosen, interval, at }
}
