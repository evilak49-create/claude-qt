import { createApp } from 'vue'
import '@fontsource-variable/noto-sans-sc'
import App from './App.vue'
import './style.css'
import './feature.css'
import './detail-pages.css'
import './theme.js'

createApp(App).mount('#app')

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'static-cache.js')
    .catch((error) => console.warn('Static cache unavailable', error))
}
