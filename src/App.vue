<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { startSimulation } from '@/services/simulator'
import TopBar from '@/components/layout/TopBar.vue'
import NavRail from '@/components/layout/NavRail.vue'
import EstopBanner from '@/components/layout/EstopBanner.vue'

let stop: (() => void) | undefined
onMounted(() => (stop = startSimulation()))
onBeforeUnmount(() => stop?.())
</script>

<template>
  <div class="shell">
    <TopBar />
    <EstopBanner />
    <div class="shell__body">
      <NavRail />
      <RouterView v-slot="{ Component }">
        <component :is="Component" class="shell__view" />
      </RouterView>
    </div>
  </div>
</template>

<style scoped>
.shell {
  height: 100%;
  min-height: 600px;
  display: flex;
  flex-direction: column;
  background: var(--c-bg);
  overflow: hidden;
}
.shell__body {
  flex: 1;
  min-height: 0;
  display: flex;
}
.shell__view {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
</style>
