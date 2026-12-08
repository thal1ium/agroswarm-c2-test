import { markRaw, type Component } from 'vue'
import type { C2Module, EventKindDef } from './types'

/** Modules are registered once, before the app mounts, so a plain array is enough. */
const modules: C2Module[] = []

export function registerModules(list: C2Module[]) {
  for (const m of list) {
    if (modules.some((x) => x.id === m.id)) continue
    modules.push(markRaw(m))
  }
}

const collect = (pick: (m: C2Module) => Component[] | undefined): Component[] =>
  modules.flatMap((m) => pick(m) ?? []).map((c) => markRaw(c))

/** Read-only view of what the registered modules contribute to the core UI. */
export function useModules() {
  const eventKinds: Record<string, EventKindDef> = {}
  for (const m of modules) {
    for (const [k, v] of Object.entries(m.eventKinds ?? {})) {
      eventKinds[k] = markRaw({ ...v, icon: markRaw(v.icon), detail: v.detail && markRaw(v.detail) })
    }
  }
  return {
    list: modules as readonly C2Module[],
    topbar: collect((m) => m.topbar),
    mapOverlays: collect((m) => m.mapOverlays),
    opsOverlays: collect((m) => m.opsOverlays),
    timelineBands: collect((m) => m.timelineBands),
    plannerPanels: collect((m) => m.plannerPanels),
    plannerMapOverlays: collect((m) => m.plannerMapOverlays),
    eventKinds,
  }
}

export function runTickHooks(dt: number) {
  for (const m of modules) {
    try {
      m.onTick?.(dt)
    } catch (err) {
      // a broken module must never stop the core simulation
      console.error(`[module ${m.id}] onTick failed`, err)
    }
  }
}
