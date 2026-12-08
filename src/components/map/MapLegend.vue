<script setup lang="ts">
defineProps<{ satellite?: boolean }>()
</script>

<template>
  <div class="legend" aria-label="Легенда карти">
    <span><svg width="10" height="10" aria-hidden="true"><path d="M5 0l5 5-5 5-5-5z" fill="#a8e33a" /></svg>Дрон</span>
    <span><svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="#f0f2f5" /></svg>Трактор</span>
    <span><svg width="10" height="11" aria-hidden="true"><path d="M5 0l5 3v5l-5 3-5-3v-5z" fill="#f0f2f5" /></svg>Комбайн</span>
    <span><i class="swatch swatch--done"></i>Оброблено</span>
    <span><i class="swatch swatch--nfz"></i>NFZ</span>
    <span><i class="swatch swatch--rtb"></i>Повернення</span>
    <span class="attrib">© OpenStreetMap · OpenFreeMap<template v-if="satellite"> · Esri</template></span>
  </div>
</template>

<style scoped>
.legend {
  display: flex;
  gap: 14px;
  align-items: center;
  padding: 8px 10px;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: var(--r-md);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
  flex-wrap: wrap;
  font-size: var(--fs-xs);
  color: var(--c-text-2);
}
.legend span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.attrib {
  padding-left: 12px;
  border-left: 1px solid var(--c-line-strong);
  color: var(--c-text-3);
  font-size: 10px;
}
.swatch {
  display: inline-block;
  width: 14px;
  height: 8px;
}
.swatch--done {
  background: var(--c-accent);
  opacity: 0.4;
}
.swatch--nfz {
  width: 10px;
  height: 10px;
  border: 1px dashed var(--c-critical);
  border-radius: 50%;
}
.swatch--rtb {
  height: 0;
  border-top: 1.5px dashed var(--c-warning);
}
</style>
