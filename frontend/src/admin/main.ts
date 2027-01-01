import './admin.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import { createWebHistory } from 'vue-router'

import AdminApp from './AdminApp.vue'
import { createAdminRouter } from './router'
import { watchRefusals } from './useAdminSession'

const app = createApp(AdminApp)
const pinia = createPinia()
pinia.use(piniaPluginPersistedstate)

app.use(pinia)
app.use(createAdminRouter(createWebHistory()))
watchRefusals()

app.mount('#app')
