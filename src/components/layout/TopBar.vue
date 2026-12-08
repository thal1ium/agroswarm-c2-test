<script setup lang="ts">
import { computed } from 'vue'
import {
  IconAntennaBars5,
  IconDrone,
  IconDroplet,
  IconHandStop,
  IconPlayerPause,
  IconPlayerPlay,
  IconSatellite,
  IconTemperature,
  IconWind,
} from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { FARM_NAME } from '@/mock/sector'
import { clock, compass } from '@/lib/format'
import { useModules } from '@/modules/registry'

const store = useOpsStore()
const { topbar } = useModules()
const w = computed(() => store.weather)
const speeds = [1, 8, 20]
</script>

<template>
  <header class="topbar">
    <div class="topbar__logo" aria-hidden="true"><IconDrone :size="22" stroke="1.5" /></div>
    <div class="topbar__title">
      <span class="topbar__name">AgroSwarm C2</span>
      <span class="mono dim topbar__farm">{{ FARM_NAME.toUpperCase() }}</span>
    </div>
    <div class="grow"></div>
    <dl class="topbar__metrics">
      <div><dt><IconWind :size="15" /><span class="sr-only">Вітер</span></dt><dd><b class="mono">{{ w.windMs.toFixed(1) }} м/с</b> {{ compass(w.windDirDeg) }}</dd></div>
      <div><dt><IconTemperature :size="15" /><span class="sr-only">Температура</span></dt><dd><b class="mono">+{{ w.tempC }}°C</b></dd></div>
      <div><dt><IconDroplet :size="15" /><span class="sr-only">Вологість</span></dt><dd><b class="mono">{{ w.humidityPct }}%</b></dd></div>
      <span class="topbar__sep"></span>
      <div><dt><IconSatellite :size="15" /></dt><dd>RTK <b class="mono">FIX · 21</b></dd></div>
      <div><dt><IconAntennaBars5 :size="15" /></dt><dd>Mesh <b class="mono">−62 dBm</b></dd></div>
      <span class="topbar__sep"></span>
      <div class="topbar__sim" title="Швидкість симуляції мок-даних">
        <button class="icon-btn sim-btn" :aria-label="store.simPaused ? 'Продовжити симуляцію' : 'Пауза симуляції'" @click="store.simPaused = !store.simPaused">
          <IconPlayerPlay v-if="store.simPaused" :size="14" />
          <IconPlayerPause v-else :size="14" />
        </button>
        <div class="seg" role="radiogroup" aria-label="Швидкість симуляції">
          <button v-for="s in speeds" :key="s" role="radio" :aria-checked="store.simSpeed === s" class="mono" @click="store.simSpeed = s">×{{ s }}</button>
        </div>
      </div>
      <component :is="c" v-for="(c, i) in topbar" :key="i" />
      <span class="mono topbar__clock">{{ clock(store.now) }}</span>
    </dl>
    <button class="btn btn--estop" :disabled="store.estop" @click="store.engageEstop()">
      <IconHandStop :size="16" stroke="2" /> Аварійна зупинка
    </button>
  </header>
</template>

<style scoped>
.topbar {
  height: var(--topbar-h);
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  padding-right: 12px;
  border-bottom: 1px solid var(--c-line);
  background: var(--c-chrome);
}
.topbar__logo {
  width: var(--rail-w);
  height: var(--topbar-h);
  display: flex;
  align-items: center;
  justify-content: center;
  border-right: 1px solid var(--c-line);
  color: var(--c-accent);
}
.topbar__title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.topbar__name {
  font-weight: 600;
  font-size: var(--fs-lg);
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.topbar__farm {
  font-size: var(--fs-xs);
  white-space: nowrap;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.topbar__metrics {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 18px;
  font-size: var(--fs-sm);
  color: var(--c-text-2);
}
.topbar__metrics > div {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.topbar__metrics dt {
  display: flex;
}
.topbar__metrics dd {
  margin: 0;
}
.topbar__metrics b {
  color: var(--c-text);
  font-weight: 400;
}
.topbar__sep {
  width: 1px;
  height: 20px;
  background: var(--c-line);
}
.topbar__sim .seg > button {
  height: 26px;
  padding: 0 6px;
  font-size: var(--fs-xs);
}
.sim-btn {
  width: 26px;
  height: 26px;
}
.topbar__clock {
  color: var(--c-text);
  font-size: var(--fs-md);
}
@media (max-width: 1360px) {
  .topbar__farm,
  .topbar__metrics > div:nth-child(2),
  .topbar__metrics > div:nth-child(3) {
    display: none;
  }
}
</style>
