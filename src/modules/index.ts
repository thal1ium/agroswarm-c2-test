import type { App } from 'vue'
import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import { registerModules } from './registry'
import type { C2Module } from './types'

/**
 * The only place that decides which optional modules exist.
 * Each module is loaded with a dynamic import() guarded by a build-time flag, so a
 * disabled module is dead code for the bundler and does not end up in dist/.
 *
 *   VITE_MODULE_WEATHER=off   — build/run without the weather module
 */
export async function loadModules(ctx: { app: App; pinia: Pinia; router: Router }): Promise<void> {
  const list: C2Module[] = []

  if (import.meta.env.VITE_MODULE_WEATHER !== 'off') {
    try {
      list.push((await import('./weather')).default)
    } catch (err) {
      console.error('[modules] weather module failed to load', err)
    }
  }

  registerModules(list)
  for (const m of list) m.setup?.(ctx)
}
