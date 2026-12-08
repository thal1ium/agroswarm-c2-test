import { createApp } from 'vue'
import { createPinia } from 'pinia'
import '@fontsource/fira-sans/400.css'
import '@fontsource/fira-sans/500.css'
import '@fontsource/fira-sans/600.css'
import '@fontsource/fira-code/400.css'
import '@fontsource/fira-code/500.css'
import '@fontsource/fira-code/600.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/map.css'
import App from './App.vue'
import { router } from './router'
import { loadModules } from './modules'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia).use(router)
// optional modules register their UI and tick hooks before the first render
loadModules({ app, pinia, router }).finally(() => app.mount('#app'))
