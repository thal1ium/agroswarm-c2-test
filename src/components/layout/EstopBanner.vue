<script setup lang="ts">
import { ref } from 'vue'
import { IconHandStop } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'

const store = useOpsStore()
const confirming = ref(false)

function release() {
  store.releaseEstop()
  confirming.value = false
}
</script>

<template>
  <div v-if="store.estop" class="estop" role="alert">
    <IconHandStop :size="18" stroke="2" />
    <strong>АВАРІЙНА ЗУПИНКА АКТИВНА.</strong>
    <span>Усю техніку зупинено. Дрони зависли на поточних позиціях.</span>
    <div class="grow"></div>
    <template v-if="!confirming">
      <button class="btn btn--sm estop__btn" @click="confirming = true">Зняти зупинку…</button>
    </template>
    <template v-else>
      <span>Переконайтеся, що причину усунено.</span>
      <button class="btn btn--sm estop__btn" @click="confirming = false">Скасувати</button>
      <button class="btn btn--sm estop__btn estop__btn--solid" @click="release">Підтвердити зняття</button>
    </template>
  </div>
</template>

<style scoped>
.estop {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
  background: var(--c-critical);
  color: var(--c-bg);
  font-size: var(--fs-md);
}
.estop__btn {
  background: transparent;
  border-color: var(--c-bg);
  color: var(--c-bg);
}
.estop__btn:hover:not(:disabled) {
  background: rgb(23 27 33 / 0.12);
}
.estop__btn--solid {
  background: var(--c-bg);
  color: var(--c-text);
}
.estop__btn--solid:hover:not(:disabled) {
  background: #2a3039;
}
</style>
