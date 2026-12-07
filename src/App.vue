<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { library, refreshLibrary, backup, backupLabel, backupStale, markBackup } from './store'
import { exportBackup } from './files'
import { saveBlob } from './download'
import { api } from './api'
import { promptDialog, toast } from './ui'
import Icon from './components/Icon.vue'
import DialogHost from './components/DialogHost.vue'

const route = useRoute()
const router = useRouter()
const sidebarCollapsed = ref(false)
const sidebarHovered = ref(false)
const sidebarRearm = ref(false)
const openPools = ref(new Set())
const sidebarPools = ref([])
function togglePool(id) { const next = new Set(openPools.value); next.has(id) ? next.delete(id) : next.add(id); openPools.value = next }
async function loadSidebarPools() { sidebarPools.value = await Promise.all(library.pools.map((p) => api.get(`/pools/${p.id}`))) }
async function refreshSidebar() { await refreshLibrary(); await loadSidebarPools() }
function collapseSidebar() { sidebarCollapsed.value = true; sidebarHovered.value = false; sidebarRearm.value = true }
function showSidebar() { sidebarCollapsed.value = false; sidebarRearm.value = false }
function sidebarButtonLabel() {
  if (!sidebarCollapsed.value) return 'Hide sidebar'
  return sidebarHovered.value && !sidebarRearm.value ? 'Keep sidebar open' : 'Show sidebar'
}
function toggleSidebar() { sidebarCollapsed.value ? showSidebar() : collapseSidebar() }
function sidebarLeave() { sidebarHovered.value = false }
function rearmSidebarAfterPointerMoves(event) {
  if (sidebarCollapsed.value && sidebarRearm.value && event.clientX > 44) sidebarRearm.value = false
}

async function newPool() {
  const name = await promptDialog({ title: 'New question pool', label: 'Name', placeholder: 'e.g. Data Structures II', confirm: 'Create pool' })
  if (!name) return
  try { const p = await api.post('/pools', { name }); await refreshSidebar(); router.push(`/pools/${p.id}`) } catch (e) { toast(e.message, 'error') }
}
async function newExam() {
  const title = await promptDialog({ title: 'New exam', label: 'Title', placeholder: 'e.g. COSC 2006 Final', confirm: 'Create exam' })
  if (!title) return
  try { const e = await api.post('/exams', { title }); await refreshLibrary(); router.push(`/exams/${e.id}`) } catch (e) { toast(e.message, 'error') }
}
async function backupNow() {
  try { const { blob, filename } = await exportBackup(); saveBlob(blob, filename); markBackup(); toast('Backup downloaded') } catch (e) { toast(e.message, 'error') }
}
onMounted(() => { refreshSidebar(); window.addEventListener('pointermove', rearmSidebarAfterPointerMoves) })
onBeforeUnmount(() => window.removeEventListener('pointermove', rearmSidebarAfterPointerMoves))
watch(() => route.fullPath, refreshSidebar)
watch(() => library.pools, loadSidebarPools)
</script>

<template>
  <router-view v-if="route.name === 'print'" />
  <div v-else class="app" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
    <aside class="side" :class="{ collapsed: sidebarCollapsed, revealed: sidebarCollapsed && sidebarHovered && !sidebarRearm }" @mouseenter="sidebarHovered = true" @mouseleave="sidebarLeave">
      <router-link to="/" class="brand"><span class="brand-mark"><Icon name="check" :size="18" /></span><span>Qwiz</span></router-link>
      <button class="sidebar-toggle btn quiet sm" :aria-label="sidebarButtonLabel()" :title="sidebarButtonLabel()" @click="toggleSidebar"><Icon name="panel" :size="14" /><span>{{ sidebarButtonLabel() }}</span></button>
      <div class="side-scroll">
        <div class="side-h"><span>Question pools</span><button class="btn quiet sm icon" title="New pool" aria-label="New pool" @click="newPool"><Icon name="plus" :size="14" /></button></div>
        <div v-for="p in sidebarPools" :key="p.id" class="pool-nav">
          <div class="pool-nav-head"><button class="btn quiet sm icon pool-toggle" :aria-label="`${openPools.has(p.id) ? 'Collapse' : 'Expand'} ${p.name}`" @click="togglePool(p.id)"><Icon name="right" :size="13" :class="{ open: openPools.has(p.id) }" /></button><router-link :to="`/pools/${p.id}`" class="link"><Icon name="folder" /><span class="clamp" style="-webkit-line-clamp:1">{{ p.name }}</span><span class="n">{{ p.questions }}</span></router-link></div>
          <div v-if="openPools.has(p.id)" class="pool-nav-cats"><router-link v-for="c in p.categories || []" :key="c.id" :to="{ path: `/pools/${p.id}`, query: { category: c.id } }" class="link sub-link"><span class="cat-dot">·</span><span class="clamp" style="-webkit-line-clamp:1">{{ c.name }}</span><span class="n">{{ c.questions }}</span></router-link></div>
        </div>
        <div v-if="library.loaded && !library.pools.length" class="empty-note">No pools yet</div>
        <div class="side-h"><span>Exams</span><button class="btn quiet sm icon" title="New exam" aria-label="New exam" @click="newExam"><Icon name="plus" :size="14" /></button></div>
        <router-link v-for="e in library.exams" :key="e.id" :to="`/exams/${e.id}`" class="link"><Icon name="file" /><span class="clamp" style="-webkit-line-clamp:1">{{ e.title }}</span></router-link>
        <div v-if="library.loaded && !library.exams.length" class="empty-note">No exams yet</div>
      </div>
      <div class="side-foot">
        <div class="small" :class="{ warn: backupStale() }">Last backup: {{ backupLabel() }}</div>
        <button class="btn sm" @click="backupNow"><Icon name="download" :size="14" /> Back up data</button>
      </div>
    </aside>
    <main class="main"><router-view v-slot="{ Component }"><component :is="Component" :key="route.fullPath" /></router-view></main>
  </div>
  <DialogHost />
</template>
