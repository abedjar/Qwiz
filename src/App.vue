<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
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
const sidebarExamGroups = ref([])
const openExamGroups = ref(new Set())
const draggedExamId = ref(null)
const draggedExamGroupId = ref(null)
const dropGroupTarget = ref(null)
const ungroupedExams = computed(() => library.exams.filter((exam) => !exam.group_id))
const examsInGroup = (groupId) => library.exams.filter((exam) => exam.group_id === groupId)
function togglePool(id) { const next = new Set(openPools.value); next.has(id) ? next.delete(id) : next.add(id); openPools.value = next }
async function openPool(pool) {
  togglePool(pool.id)
  if (route.path !== `/pools/${pool.id}` || route.query.category) await router.push(`/pools/${pool.id}`)
}
async function loadSidebarPools() { sidebarPools.value = await Promise.all(library.pools.map((p) => api.get(`/pools/${p.id}`))) }
async function loadSidebarExamGroups() { sidebarExamGroups.value = await api.get('/exam-groups') }
async function refreshSidebar() { await refreshLibrary(); await Promise.all([loadSidebarPools(), loadSidebarExamGroups()]) }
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
async function newCategory(pool) {
  const name = await promptDialog({ title: `New category in ${pool.name}`, label: 'Category name', confirm: 'Add category' })
  if (!name) return
  try {
    await api.post(`/pools/${pool.id}/categories`, { name })
    openPools.value = new Set([...openPools.value, pool.id])
    await refreshSidebar()
  } catch (e) { toast(e.message, 'error') }
}
async function newExam(groupId = null) {
  const title = await promptDialog({ title: 'New exam', label: 'Title', placeholder: 'e.g. COSC 2006 Final', confirm: 'Create exam' })
  if (!title) return
  try {
    const e = await api.post('/exams', { title, ...(groupId == null ? {} : { group_id: groupId }) })
    await refreshLibrary()
    if (groupId != null) openExamGroups.value = new Set([...openExamGroups.value, groupId])
    router.push(`/exams/${e.id}`)
  } catch (e) { toast(e.message, 'error') }
}
async function newExamGroup() {
  const name = await promptDialog({ title: 'New exam group', label: 'Group name', placeholder: 'e.g. Biology 101', confirm: 'Create group' })
  if (!name) return
  try {
    const group = await api.post('/exam-groups', { name })
    sidebarExamGroups.value = [...sidebarExamGroups.value, group]
    openExamGroups.value = new Set([...openExamGroups.value, group.id])
  } catch (e) { toast(e.message, 'error') }
}
function toggleExamGroup(id) {
  const next = new Set(openExamGroups.value)
  next.has(id) ? next.delete(id) : next.add(id)
  openExamGroups.value = next
}
function startExamDrag(exam, ev) {
  draggedExamId.value = exam.id
  ev.dataTransfer.effectAllowed = 'move'
  ev.dataTransfer.setData('text/qwiz-exam-id', String(exam.id))
}
function startExamGroupDrag(group, ev) {
  draggedExamGroupId.value = group.id
  ev.dataTransfer.effectAllowed = 'move'
  ev.dataTransfer.setData('text/qwiz-exam-group-id', String(group.id))
}
function allowExamDrop(groupId, ev) {
  ev.preventDefault()
  ev.dataTransfer.dropEffect = 'move'
  dropGroupTarget.value = groupId ?? 'ungrouped'
}
async function dropExamInGroup(groupId, ev) {
  ev.preventDefault()
  const draggedGroupId = Number(ev.dataTransfer.getData('text/qwiz-exam-group-id')) || draggedExamGroupId.value
  if (draggedGroupId) {
    dropGroupTarget.value = null; draggedExamGroupId.value = null
    if (!groupId || draggedGroupId === groupId) return
    const ordered = sidebarExamGroups.value.map((group) => group.id)
    const from = ordered.indexOf(draggedGroupId), to = ordered.indexOf(groupId)
    if (from < 0 || to < 0) return
    ordered.splice(from, 1); ordered.splice(to, 0, draggedGroupId)
    try { sidebarExamGroups.value = await api.post('/exam-groups/reorder', { ids: ordered }) } catch (e) { toast(e.message, 'error') }
    return
  }
  const examId = Number(ev.dataTransfer.getData('text/qwiz-exam-id')) || draggedExamId.value
  dropGroupTarget.value = null; draggedExamId.value = null
  if (!examId) return
  const targetId = groupId ?? null
  if (library.exams.find((exam) => exam.id === examId)?.group_id === targetId) return
  try { await api.put(`/exams/${examId}/group`, { group_id: targetId }); await refreshLibrary() } catch (e) { toast(e.message, 'error') }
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
        <div v-for="p in sidebarPools" :key="p.id" class="tree-node">
          <div class="tree-row-wrap">
            <button type="button" class="link tree-row" :aria-expanded="openPools.has(p.id)" @click="openPool(p)"><Icon name="folder" :size="14" /><span class="clamp">{{ p.name }}</span><span class="n">{{ p.questions }}</span></button>
            <button type="button" class="btn quiet sm icon tree-add" :title="`Add category to ${p.name}`" :aria-label="`Add category to ${p.name}`" @click.stop="newCategory(p)"><Icon name="plus" :size="14" /></button>
          </div>
          <div v-if="openPools.has(p.id)" class="tree-children"><router-link v-for="c in p.categories || []" :key="c.id" :to="{ path: `/pools/${p.id}/questions`, query: { category: c.id } }" class="link tree-row sub-link"><Icon name="tag" :size="14" /><span class="clamp">{{ c.name }}</span><span class="n">{{ c.questions }}</span></router-link></div>
        </div>
        <div v-if="library.loaded && !library.pools.length" class="empty-note">No pools yet</div>
        <div class="side-h"><span class="exam-ungrouped-drop" :class="{ 'drop-target': dropGroupTarget === 'ungrouped' }" @dragover="allowExamDrop(null, $event)" @dragleave="dropGroupTarget = null" @drop="dropExamInGroup(null, $event)">Exams</span><span class="row side-actions"><button class="btn quiet sm icon" title="New exam group" aria-label="New exam group" @click="newExamGroup"><Icon name="plus" :size="14" /></button></span></div>
        <div v-for="group in sidebarExamGroups" :key="group.id" class="tree-node exam-group-nav">
          <div class="tree-row-wrap">
            <button type="button" class="link tree-row exam-group-link" :class="{ 'drop-target': dropGroupTarget === group.id }" :aria-expanded="openExamGroups.has(group.id)" @click.stop="toggleExamGroup(group.id)" @dragover="allowExamDrop(group.id, $event)" @dragleave="dropGroupTarget = null" @drop="dropExamInGroup(group.id, $event)">
              <span class="exam-group-drag" draggable="true" @dragstart="startExamGroupDrag(group, $event)" @dragend="draggedExamGroupId = null; dropGroupTarget = null"><Icon name="layers" :size="14" /></span><span class="clamp">{{ group.name }}</span><span class="n">{{ examsInGroup(group.id).length }}</span>
            </button>
            <button type="button" class="btn quiet sm icon tree-add" :title="`Add exam to ${group.name}`" :aria-label="`Add exam to ${group.name}`" @click.stop="newExam(group.id)"><Icon name="plus" :size="14" /></button>
          </div>
          <div v-if="openExamGroups.has(group.id)" class="tree-children"><router-link v-for="e in examsInGroup(group.id)" :key="e.id" :to="`/exams/${e.id}`" class="link tree-row sub-link" draggable="true" @dragstart="startExamDrag(e, $event)" @dragend="dropGroupTarget = null; draggedExamId = null"><Icon name="file" :size="14" /><span class="clamp">{{ e.title }}</span></router-link></div>
        </div>
        <router-link v-for="e in ungroupedExams" :key="e.id" :to="`/exams/${e.id}`" class="link tree-row" draggable="true" @dragstart="startExamDrag(e, $event)" @dragend="dropGroupTarget = null; draggedExamId = null"><Icon name="file" :size="14" /><span class="clamp">{{ e.title }}</span></router-link>
        <div v-if="library.loaded && !library.exams.length" class="empty-note">No exams yet</div>
      </div>
      <div class="side-foot">
        <div class="small" :class="{ warn: backupStale() }">Last backup: {{ backupLabel() }}</div>
        <button class="btn sm" @click="backupNow"><Icon name="databaseRestore" :size="14" /> Back up data</button>
      </div>
    </aside>
    <main class="main"><router-view v-slot="{ Component }"><component :is="Component" :key="route.fullPath" /></router-view></main>
  </div>
  <DialogHost />
</template>
