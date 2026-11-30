import { createApp } from 'vue'
import { createPinia } from 'pinia'

// Import Leaflet
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Import global mobile-first styles
import './styles/mobile.css'

// Import our components and stores
import App from './App.vue'
import { i18n } from './i18n/index.js'
import router from './router/index.js'
import { getInitialColorStyle, getInitialTheme } from './theme.js'

document.documentElement.dataset.theme = getInitialTheme()
document.documentElement.dataset.palette = getInitialColorStyle()

// Create Vue app with Pinia
const app = createApp(App)

// Use Pinia for state management
app.use(createPinia())
app.use(i18n)
app.use(router)

// Mount the application
app.mount('#app')