import { createRouter, createWebHashHistory } from 'vue-router'
import OperationsView from './views/OperationsView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'ops', component: OperationsView, meta: { title: 'Оперативна карта' } },
    { path: '/missions/new', name: 'mission-new', component: () => import('./views/MissionPlannerView.vue'), meta: { title: 'Нова місія' } },
    { path: '/units/:id', name: 'unit', component: () => import('./views/UnitView.vue'), props: true, meta: { title: 'Техніка' } },
    { path: '/events', name: 'events', component: () => import('./views/EventsView.vue'), meta: { title: 'Журнал подій' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.afterEach((to) => {
  document.title = `${(to.meta.title as string) ?? ''} · AgroSwarm C2`
})
