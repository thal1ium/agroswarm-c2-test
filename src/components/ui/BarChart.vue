<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ values: number[]; max: number; target?: number; label: string; unit: string }>()
const ticks = computed(() => [props.max, (props.max * 3) / 4, props.max / 2, props.max / 4, 0])
</script>

<template>
  <figure class="bc" role="img" :aria-label="`${label}: останнє значення ${values[values.length - 1]?.toFixed(1)} ${unit}`">
    <div class="bc__y mono" aria-hidden="true">
      <span v-for="t in ticks" :key="t">{{ t % 1 ? t.toFixed(1) : t }}</span>
    </div>
    <div class="bc__plot" aria-hidden="true">
      <div v-if="target" class="bc__target" :style="{ bottom: `${(target / max) * 100}%` }"></div>
      <div
        v-for="(v, i) in values"
        :key="i"
        class="bc__bar"
        :data-last="i === values.length - 1"
        :style="{ height: `${Math.min(100, (v / max) * 100)}%` }"
        :title="`${v.toFixed(2)} ${unit}`"
      ></div>
    </div>
  </figure>
</template>

<style scoped>
.bc {
  margin: 0;
  display: flex;
  gap: 10px;
  height: 150px;
}
.bc__y {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-size: 10px;
  color: var(--c-text-3);
  text-align: right;
  margin: -6px 0;
}
.bc__plot {
  position: relative;
  flex: 1;
  display: flex;
  align-items: flex-end;
  gap: 4px;
  border-bottom: 1px solid var(--c-line-strong);
}
.bc__bar {
  flex: 1;
  background: var(--c-line-max);
  border-radius: 2px 2px 0 0;
  transition: height 300ms;
}
.bc__bar[data-last='true'] {
  background: var(--c-accent);
}
.bc__target {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1px dashed var(--c-line-max);
}
</style>
