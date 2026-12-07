<script setup>
import { useRouter } from 'vue-router'
import { library, refreshLibrary, backup, backupLabel, backupStale, markBackup } from '../store'
import { exportBackup, importBackup } from '../files'
import { saveBlob } from '../download'
import { loadSamples } from '../seed'
import { api } from '../api'
import { promptDialog, confirmDialog, toast } from '../ui'
import Icon from '../components/Icon.vue'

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
async function restore(ev) {
  const file = ev.target.files[0]
  ev.target.value = ''
  if (!file) return
  if (!(await confirmDialog({ title: 'Restore this backup?', message: 'Everything currently in this browser is replaced by the contents of the backup.', confirm: 'Replace everything' }))) return
  try { await importBackup(file); await refreshLibrary(); toast('Backup restored') } catch (e) { toast(e.message, 'error') }
}
async function addSamples() {
  const n = await loadSamples()
  await refreshLibrary()
  toast(n ? `Added ${n} sample pool${n === 1 ? '' : 's'}` : 'Sample pools are already here')
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div class="grow">
        <h1 style="cursor:default">Your workspace</h1>
        <p class="muted" style="margin-top:4px">Write questions in pools, then assemble them into exams and print every form.</p>
      </div>
    </div>
    <div class="home-grid">
      <section class="card">
        <div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line)">
          <h2 class="grow">Question pools</h2>
          <button class="btn sm" @click="newPool"><Icon name="plus" :size="14" /> New pool</button>
        </div>
        <router-link v-for="p in library.pools" :key="p.id" :to="`/pools/${p.id}`" class="list-row">
          <Icon name="folder" /><span class="title grow">{{ p.name }}</span>
          <span class="badge plain">{{ p.questions }} questions</span>
        </router-link>
        <div v-if="library.loaded && !library.pools.length" class="empty">
          <h2>Start with a pool</h2>
          <p>A pool holds your questions, grouped by category.</p>
          <button class="btn primary" @click="newPool">Create your first pool</button>
        </div>
      </section>
      <section class="card">
        <div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line)">
          <h2 class="grow">Exams</h2>
          <button class="btn sm" @click="newExam"><Icon name="plus" :size="14" /> New exam</button>
        </div>
        <router-link v-for="e in library.exams" :key="e.id" :to="`/exams/${e.id}`" class="list-row">
          <Icon name="file" /><span class="title grow">{{ e.title }}</span>
          <span class="badge plain">{{ e.questions }} questions</span>
          <span v-if="e.versions" class="badge blue">{{ e.versions }} forms</span>
        </router-link>
        <div v-if="library.loaded && !library.exams.length" class="empty">
          <h2>No exams yet</h2>
          <p>Build one from the questions in your pools.</p>
          <button class="btn" @click="newExam">Create an exam</button>
        </div>
      </section>
    </div>
    <section class="card" style="margin-top:20px;padding:16px 18px">
      <h2>Your data</h2>
      <p class="muted" style="margin:4px 0 12px">Everything is stored in this browser, on this computer. Nothing is sent anywhere, so a backup file is your only safety net: browsers can lose site data if it is cleared.</p>
      <div class="row" style="flex-wrap:wrap">
        <button class="btn primary" @click="backupNow"><Icon name="databaseRestore" /> Export backup</button>
        <label class="btn"><Icon name="databaseBackup" /> Restore backup<input type="file" accept=".json" hidden @change="restore" /></label>
        <button class="btn" @click="addSamples"><Icon name="databaseAdd" /> Add sample pools</button>
        <span class="grow"></span>
        <span class="badge" :class="backupStale() ? 'red' : 'plain'">Last backup: {{ backupLabel() }}</span>
        <span class="badge plain" :title="backup.persisted ? 'The browser has agreed not to evict this data.' : 'The browser may clear this data if disk space runs low.'">Storage {{ backup.persisted ? 'protected' : 'not guaranteed' }}</span>
      </div>
    </section>
  </div>
</template>
