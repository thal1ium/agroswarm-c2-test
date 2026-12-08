<script setup lang="ts">
import { IconAlertTriangle, IconCircleX, IconInfoCircle } from '@tabler/icons-vue'
import type { Severity } from '@/types'
import { severityText } from '@/lib/format'

defineProps<{ severity: Severity; size?: number; withText?: boolean }>()
</script>

<template>
  <span class="sev" :data-sev="severity">
    <IconCircleX v-if="severity === 'critical'" :size="size ?? 14" :aria-label="withText ? undefined : severityText[severity]" />
    <IconAlertTriangle v-else-if="severity === 'warning'" :size="size ?? 14" :aria-label="withText ? undefined : severityText[severity]" />
    <IconInfoCircle v-else :size="size ?? 14" :aria-label="withText ? undefined : severityText[severity]" />
    <span v-if="withText">{{ severityText[severity] }}</span>
  </span>
</template>

<style scoped>
.sev {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--c-text-2);
}
.sev[data-sev='warning'] {
  color: var(--c-warning);
}
.sev[data-sev='critical'] {
  color: var(--c-critical);
}
</style>
