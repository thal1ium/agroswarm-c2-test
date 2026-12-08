<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useWeatherStore } from '../store'
import { stormShort } from '../presets'
import { STORM_ICON, etaText, placeOf } from './labels'

const ws = useWeatherStore()
const router = useRouter()

const view = computed(() => {
  const a = ws.top
  const s = a && ws.stormById.get(a.stormId)
  if (!a || !s) return null
  const i = a.impacts[0]
  const eta = i?.etaMin ?? a.sectorWindow?.from ?? 0
  return {
    a,
    icon: STORM_ICON[s.type],
    text: `${stormShort(s.type, s.ef)} · ${placeOf(i)}`,
    eta: eta < 0.5 ? 'зараз' : `через ${etaText(eta)}`,
  }
})

function open() {
  if (!view.value) return
  if (router.currentRoute.value.name !== 'ops') router.push('/')
  ws.openPanel(view.value.a.stormId)
}
</script>

<template>
  <button v-if="view" class="wx-chip" :data-level="view.a.level" :title="'Метеотривога: ' + view.text" @click="open">
    <component :is="view.icon" :size="15" stroke="1.75" />
    {{ view.text }} <span class="mono">{{ view.eta }}</span>
  </button>
</template>
