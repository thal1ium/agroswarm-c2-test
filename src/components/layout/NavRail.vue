<script setup lang="ts">
import { IconBell, IconMap2, IconRoute, IconSettings, IconTractor, IconUserCircle } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'

const store = useOpsStore()
const items = [
  { to: '/', label: 'Оперативна карта', icon: IconMap2, exact: true },
  { to: '/missions/new', label: 'Планувальник місій', icon: IconRoute },
  { to: '/units/K-01', label: 'Техніка', icon: IconTractor, match: '/units' },
  { to: '/events', label: 'Журнал подій', icon: IconBell, badge: true },
]
</script>

<template>
  <nav class="rail" aria-label="Розділи">
    <RouterLink
      v-for="it in items"
      :key="it.to"
      :to="it.to"
      class="rail__item"
      :class="{ 'is-active': it.exact ? $route.path === it.to : $route.path.startsWith(it.match ?? it.to) }"
      :aria-label="it.label"
      :title="it.label"
    >
      <component :is="it.icon" :size="20" stroke="1.75" />
      <span v-if="it.badge && store.openEvents.length" class="rail__badge" :aria-label="`${store.openEvents.length} відкритих подій`"></span>
    </RouterLink>
    <div class="grow"></div>
    <button class="rail__item" aria-label="Налаштування" title="Налаштування"><IconSettings :size="20" stroke="1.75" /></button>
    <button class="rail__item" aria-label="Оператор" title="Оператор 1"><IconUserCircle :size="20" stroke="1.75" /></button>
  </nav>
</template>

<style scoped>
.rail {
  width: var(--rail-w);
  flex: none;
  border-right: 1px solid var(--c-line);
  background: var(--c-chrome);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 0;
}
.rail__item {
  position: relative;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-lg);
  border: 0;
  background: transparent;
  color: var(--c-text-2);
  cursor: pointer;
  transition:
    color var(--dur-fast),
    background var(--dur-fast);
}
.rail__item:hover {
  color: var(--c-text);
  background: var(--c-hover);
}
.rail__item.is-active {
  background: var(--c-accent-bg);
  color: var(--c-accent);
}
.rail__badge {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-warning);
}
</style>
