/**
 * Weather module: storm generator, radar layers, weather alerts, auto-protection and
 * consequences. Plugged into the core only through the module registry
 * (src/modules/index.ts loads it with a dynamic import unless VITE_MODULE_WEATHER=off).
 */
import { IconCloudStorm } from '@tabler/icons-vue'
import type { C2Module } from '../types'
import './styles.css'
import { onTick } from './effects'
import StormGenerator from './ui/StormGenerator.vue'
import AlertChip from './ui/AlertChip.vue'
import AlertPanel from './ui/AlertPanel.vue'
import TimelineBand from './ui/TimelineBand.vue'
import WeatherEventDetail from './ui/WeatherEventDetail.vue'
import WeatherLayers from './map/WeatherLayers.vue'
import WeatherMode from './map/WeatherMode.vue'
import PlannerStrip from './ui/PlannerStrip.vue'
import PlannerStart from './ui/PlannerStart.vue'

const weather: C2Module = {
  id: 'weather',
  topbar: [StormGenerator, AlertChip],
  mapOverlays: [WeatherMode, WeatherLayers],
  opsOverlays: [AlertPanel],
  timelineBands: [TimelineBand],
  plannerPanels: [PlannerStart],
  plannerMapOverlays: [PlannerStrip],
  eventKinds: {
    weather: { icon: IconCloudStorm, label: 'Метео', detail: WeatherEventDetail },
  },
  onTick,
}

export default weather
