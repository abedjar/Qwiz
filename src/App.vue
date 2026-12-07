<script setup>
import { onMounted } from 'vue'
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

async function newPool() {
  const name = await promptDialog({ title: 'New question pool', label: 'Name', placeholder: 'e.g. Data Structures II', confirm: 'Create pool' })
  if (!name) return
  try { const p = await api.post('/pools', { name }); await refreshLibrary(); router.push(`/pools/${p.id}`) } catch (e) { toast(e.message, 'error') }
}
async function newExam() {
  const title = await promptDialog({ title: 'New exam', label: 'Title', placeholder: 'e.g. COSC 2006 Final', confirm: 'Create exam' })
  if (!title) return
  try { const e = await api.post('/exams', { title }); await refreshLibrary(); router.push(`/exams/${e.id}`) } catch (e) { toast(e.message, 'error') }
}
async function backupNow() {
  try { const { blob, filename } = await exportBackup(); saveBlob(blob, filename); markBackup(); toast('Backup downloaded') } catch (e) { toast(e.message, 'error') }
}
onMounted(refreshLibrary)
</script>

<template>
  <router-view v-if="route.name === 'print'" />
  <div v-else class="app">
    <aside class="side">
      <router-link to="/" class="brand"><span class="brand-mark"><Icon name="check" :size="18" /></span>Exam Maker</router-link>
      <div class="side-scroll">
        <div class="side-h"><span>Question pools</span><button class="btn quiet sm icon" title="New pool" aria-label="New pool" @click="newPool"><Icon name="plus" :size="14" /></button></div>
        <router-link v-for="p in library.pools" :key="p.id" :to="`/pools/${p.id}`" class="link"><Icon name="folder" /><span class="clamp" style="-webkit-line-clamp:1">{{ p.name }}</span><span class="n">{{ p.questions }}</span></router-link>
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
    <main class="main"><router-view v-slot="{ Component }"><component :is="Component" :key="route.path" /></router-view></main>
  </div>
  <DialogHost />
</template>
