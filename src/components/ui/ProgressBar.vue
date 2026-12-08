<script setup lang="ts">
withDefaults(defineProps<{ value: number; tone?: 'accent' | 'neutral' | 'strong' | 'warning'; height?: number; marker?: number; label?: string }>(), {
  tone: 'neutral',
  height: 4,
})
</script>

<template>
  <div
    class="pb"
    role="progressbar"
    :aria-label="label"
    :aria-valuenow="Math.round(value * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :style="{ height: `${height}px` }"
  >
    <div class="pb__fill" :data-tone="tone" :style="{ width: `${Math.min(100, Math.max(0, value * 100))}%` }"></div>
    <div v-if="marker !== undefined" class="pb__marker" :style="{ left: `${marker * 100}%` }"></div>
  </div>
</template>

<style scoped>
.pb {
  position: relative;
  background: var(--c-line);
  border-radius: 3px;
}
.pb__fill {
  height: 100%;
  border-radius: 3px;
  background: var(--c-text-2);
  transition: width 400ms linear;
}
.pb__fill[data-tone='accent'] {
  background: var(--c-accent);
}
.pb__fill[data-tone='strong'] {
  background: var(--c-text);
}
.pb__fill[data-tone='warning'] {
  background: var(--c-warning);
}
.pb__marker {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 1px;
  background: var(--c-warning);
}
</style>
