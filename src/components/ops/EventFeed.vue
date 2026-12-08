<script setup lang="ts">
import { computed } from 'vue'
import { IconChevronRight } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { clock } from '@/lib/format'
import SeverityIcon from './SeverityIcon.vue'
import { useModules } from '@/modules/registry'

const store = useOpsStore()
const { eventKinds } = useModules()
const sevClass = { critical: 't-critical', warning: 't-warning', info: 'muted' } as const
const items = computed(() => store.events.slice(0, 5))
</script>

<template>
  <section class="feed" aria-label="Останні події">
    <div class="feed__head">
      <span class="label">Події</span>
      <RouterLink to="/events" class="feed__all">Журнал <IconChevronRight :size="14" /></RouterLink>
    </div>
    <ol class="feed__list">
      <li v-for="e in items" :key="e.id" :class="{ 'is-new': e.status === 'new' }">
        <span class="mono dim">{{ clock(e.ts, false) }}</span>
        <component
          :is="eventKinds[e.kind].icon"
          v-if="e.kind && eventKinds[e.kind]"
          :size="14"
          :class="sevClass[e.severity]"
          :aria-label="eventKinds[e.kind].label"
        />
        <SeverityIcon v-else :severity="e.severity" />
        <span class="feed__text">{{ e.text }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.feed {
  width: 380px;
  flex: none;
  border-left: 1px solid var(--c-line);
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.feed__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 6px;
}
.feed__all {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: var(--fs-sm);
}
.feed__list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: auto;
  font-size: var(--fs-sm);
}
.feed__list li {
  display: grid;
  grid-template-columns: 44px 16px 1fr;
  gap: 8px;
  align-items: center;
  padding: 6px 16px;
  border-top: 1px solid var(--c-line-soft);
}
.feed__text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.feed__list li:not(.is-new) .feed__text {
  color: var(--c-text-2);
}
</style>
