import type { App, Component, InjectionKey, ShallowRef } from 'vue'
import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import type { Map as MLMap } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { LngLat, SprayParams } from '@/types'
import type { SprayPlan } from '@/lib/mission'

/**
 * Contract for optional feature modules. The core knows only this shape and renders
 * whatever modules register; it never imports a module directly.
 */
export interface C2Module {
  id: string
  /** called once after pinia/router are created, before mount */
  setup?(ctx: { app: App; pinia: Pinia; router: Router }): void
  /** items in the top bar, between the metrics and the clock */
  topbar?: Component[]
  /** overlays inside FleetMap; they get the map via inject(FLEET_MAP_KEY) */
  mapOverlays?: Component[]
  /** floating items on the operations map stage (over the map, next to the panels) */
  opsOverlays?: Component[]
  /** bands over the mission timeline tracks; receive `at(ts) → %` as a prop */
  timelineBands?: Component[]
  /** icon / label / detail panel for OpsEvent.kind */
  eventKinds?: Record<string, EventKindDef>
  /** panels in the mission planner's right column, above the preflight check */
  plannerPanels?: Component[]
  /** overlays over the mission planner's map, above the estimates bar */
  plannerMapOverlays?: Component[]
  /** called by the simulator after every core tick; dt is simulated seconds */
  onTick?(dt: number): void
}

export interface EventKindDef {
  icon: Component
  label: string
  /** replaces the event detail panel in the event log; receives `event` as a prop */
  detail?: Component
}

export type MapPad = { top: number; bottom: number; left: number; right: number }

/** What FleetMap exposes to its map overlays. */
export interface FleetMapCtx {
  map: ShallowRef<MLMap | null>
  whenReady(fn: (m: MLMap) => void): void
  setData(source: string, data: FeatureCollection): void
  fit(points: LngLat[], padding?: number | MapPad, duration?: number): void
  /** padding that keeps the camera clear of the floating panels */
  framePad(): MapPad
}

export const FLEET_MAP_KEY: InjectionKey<FleetMapCtx> = Symbol('fleet-map')

// ── mission planner extension point ──────────────────────────

/** One line of the planner's preflight check (core and module checks share it). */
export interface PlannerCheck {
  ok: boolean
  text: string
  value?: string
  /** a failed blocking check disables the launch; a failed non-blocking one needs acknowledgement */
  blocking?: boolean
  hint?: string
}

/** Replacement for the planner's main button (e.g. «Запланувати на 15:50»). */
export interface PlannerLaunch {
  label: string
  icon?: Component
  run: () => void
}

/** What the mission being planned looks like right now (reactive getters). */
export interface PlannerCtx {
  readonly fieldId: string
  readonly swarmId: string
  readonly crewIds: string[]
  readonly durationMin: number
  readonly params: SprayParams
  readonly plan: SprayPlan
}

export interface PlannerApi {
  ctx: PlannerCtx
  /** adds checks to the preflight list; returns an unregister function */
  registerChecks(source: () => PlannerCheck[]): () => void
  /** replaces the main button; null restores «Запустити місію» */
  setLaunch(o: PlannerLaunch | null): void
  /** the core launch: store.launchMission with the current plan, then back to the map */
  launchNow(): void
  /** whether the core would allow the launch now (all blocking checks pass, warnings acknowledged) */
  readonly canLaunch: boolean
}

export const PLANNER_KEY: InjectionKey<PlannerApi> = Symbol('planner')
