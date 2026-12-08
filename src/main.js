import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import HomeView from './views/HomeView.vue'
import PoolOverview from './views/PoolOverview.vue'
import PoolView from './views/PoolView.vue'
import ExamEditor from './views/ExamEditor.vue'
import PrintView from './views/PrintView.vue'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github.css'
import './styles.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/pools/:id', component: PoolOverview },
    { path: '/pools/:id/questions', component: PoolView },
    { path: '/exams/:id', component: ExamEditor },
    { path: '/print/:id', name: 'print', component: PrintView },
  ],
})

import { seedIfEmpty } from './seed'
import { backup } from './store'

async function boot() {
  try {
    backup.persisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false
    await seedIfEmpty()
  } catch (e) {
    document.getElementById('app').innerHTML = `<div style="padding:32px;font:15px system-ui;max-width:560px"><h2>Qwiz could not open its local database</h2><p><code>${e.message}</code></p><p>If you are in a private or incognito window, or have strict privacy settings, the browser blocks the local database Qwiz needs. Try a normal window.</p></div>`
    return
  }
  createApp(App).use(router).mount('#app')
}
boot()
