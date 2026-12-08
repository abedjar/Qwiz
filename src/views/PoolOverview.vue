<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api'
import { library, refreshLibrary } from '../store'
import { confirmDialog, toast } from '../ui'
import { exportPoolFile } from '../files'
import { saveBlob } from '../download'
import Icon from '../components/Icon.vue'
import ImportDialog from '../components/ImportDialog.vue'

const route = useRoute()
const id = computed(() => Number(route.params.id))
const pool = ref(null)
const questions = ref([])
const usedIn = ref([])
const importing = ref(false)
const loadError = ref('')
const TYPE_LABEL = { mcq: 'Single choice', mcq_multi: 'Multiple choice', tf: 'True / false', fill_blank: 'Fill in blank', essay: 'Essay' }
const TYPE_COLORS = { mcq: '#2f43b5', mcq_multi: '#7b4fd1', tf: '#0f8f76', fill_blank: '#d08a14', essay: '#c43d2f' }
const variations = computed(() => questions.value.reduce((n, q) => n + q.variations.length, 0))
const points = computed(() => questions.value.reduce((n, q) => n + Number(q.points || 0), 0))
const typeCounts = computed(() => Object.keys(TYPE_LABEL).map((type) => ({ type, label: TYPE_LABEL[type], count: questions.value.filter((q) => q.type === type).length })).filter((t) => t.count))
const categories = computed(() => (pool.value?.categories || []).map((category) => ({ ...category, percent: questions.value.length ? Math.round(category.questions / questions.value.length * 100) : 0 })))
const withoutTags = computed(() => questions.value.filter((q) => !q.tags?.length).length)
const incomplete = computed(() => questions.value.filter((q) => !q.body_md?.trim() || (['mcq', 'mcq_multi'].includes(q.type) && q.answer == null) || (q.type === 'fill_blank' && !q.answer?.length)).length)
async function load() {
  loadError.value = ''
  try {
    const [poolData, questionData, examList] = await Promise.all([api.get(`/pools/${id.value}`), api.get(`/pools/${id.value}/questions`), api.get('/exams')])
    pool.value = poolData
    questions.value = questionData
    const docs = await Promise.all(examList.map((exam) => api.get(`/exams/${exam.id}`).catch(() => null)))
    usedIn.value = docs.flatMap((doc) => doc?.items?.some((item) => item.question?.pool_id === id.value) ? [{ id: doc.id, title: doc.title }] : [])
    await refreshLibrary()
  } catch (error) { loadError.value = error.message }
}
async function exportPool() {
  try { const file = await exportPoolFile(id.value); saveBlob(file.blob, file.filename) } catch (e) { toast(e.message, 'error') }
}
async function deletePool() {
  if (!(await confirmDialog({ title: `Delete “${pool.value.name}”?`, message: 'All its questions are deleted and removed from exams.' }))) return
  try { await api.del(`/pools/${id.value}`); await refreshLibrary(); window.location.hash = '#/' } catch (e) { toast(e.message, 'error') }
}
async function imported(result) {
  importing.value = false
  toast(`Imported ${result.questions} questions and ${result.variations} variations`)
  await load()
}
onMounted(load)
</script>

<template>
  <div v-if="pool" class="page pool-overview">
    <div class="page-head">
      <div class="grow">
        <div class="row"><Icon name="folder" :size="20" class="overview-folder-icon" /><h1>{{ pool.name }}</h1></div>
        <p class="muted" style="margin:5px 0 0">A quick view of your question bank, its coverage, and where its questions are being used.</p>
      </div>
      <button class="btn" @click="importing = true"><Icon name="download" /> Import</button>
      <button class="btn" @click="exportPool"><Icon name="upload" /> Export pool</button>
      <router-link class="btn primary" :to="`/pools/${id}/questions`"><Icon name="list" /> Browse questions</router-link>
      <router-link class="btn" :to="{ path: `/pools/${id}/questions`, query: { new: '1' } }"><Icon name="plus" /> Add question</router-link>
    </div>

    <div v-if="loadError" class="card overview-error"><h2>Could not load this pool</h2><p>{{ loadError }}</p><button class="btn" @click="load">Try again</button></div>
    <template v-else>
      <section class="overview-stats">
        <article class="card overview-stat"><span class="overview-stat-icon blue"><Icon name="list" /></span><div><span class="muted small">Questions</span><strong>{{ questions.length }}</strong></div><router-link :to="`/pools/${id}/questions`">Browse all</router-link></article>
        <article class="card overview-stat"><span class="overview-stat-icon purple"><Icon name="layers" /></span><div><span class="muted small">Variations</span><strong>{{ variations }}</strong></div><span class="muted small">alternate versions</span></article>
        <article class="card overview-stat"><span class="overview-stat-icon amber"><Icon name="tag" /></span><div><span class="muted small">Categories</span><strong>{{ categories.length }}</strong></div><span class="muted small">{{ categories.filter((c) => !c.questions).length }} empty</span></article>
        <article class="card overview-stat"><span class="overview-stat-icon green"><Icon name="check" /></span><div><span class="muted small">Total points</span><strong>{{ points }}</strong></div><span class="muted small">across the pool</span></article>
      </section>

      <div class="pool-overview-grid">
        <section class="card overview-panel">
          <header class="overview-panel-head"><div><h2>Category coverage</h2><p class="muted small">See how questions are distributed across this pool.</p></div><router-link class="btn sm" :to="`/pools/${id}/questions`">Manage questions</router-link></header>
          <div v-if="categories.length" class="category-coverage">
            <router-link v-for="category in categories" :key="category.id" :to="{ path: `/pools/${id}/questions`, query: { category: category.id } }" class="coverage-row">
              <span class="coverage-name"><Icon name="tag" :size="14" />{{ category.name }}</span><span class="coverage-track"><span :style="{ width: `${category.percent}%` }"></span></span><span class="coverage-count">{{ category.questions }}</span><Icon name="right" :size="14" class="coverage-arrow" />
            </router-link>
          </div>
          <div v-else class="empty small">No categories in this pool yet.</div>
        </section>

        <section class="card overview-panel">
          <header class="overview-panel-head"><div><h2>Question mix</h2><p class="muted small">Question formats and their share of the pool.</p></div></header>
          <div v-if="typeCounts.length" class="type-breakdown">
            <div v-for="item in typeCounts" :key="item.type" class="type-row"><span class="type-label"><i :style="{ background: TYPE_COLORS[item.type] }"></i>{{ item.label }}</span><span class="type-track"><span :style="{ width: `${questions.length ? item.count / questions.length * 100 : 0}%`, background: TYPE_COLORS[item.type] }"></span></span><strong>{{ item.count }}</strong></div>
          </div>
          <div v-else class="empty small"><h2>No questions yet</h2><p>Add or import questions to see the mix.</p></div>
          <div class="mix-footer"><span><strong>{{ questions.length ? Math.round(variations / questions.length * 100) : 0 }}%</strong> have variations</span><span><strong>{{ questions.length ? (points / questions.length).toFixed(1) : '0.0' }}</strong> average points</span></div>
        </section>

        <section class="card overview-panel health-panel">
          <header class="overview-panel-head"><div><h2>Bank health</h2><p class="muted small">Small checks that help keep your questions ready to use.</p></div></header>
          <div class="health-list">
            <div class="health-row"><span class="health-mark" :class="withoutTags ? 'needs-attention' : 'good'"><Icon :name="withoutTags ? 'info' : 'check'" :size="14" /></span><span class="grow">Questions without tags</span><strong>{{ withoutTags }}</strong></div>
            <div class="health-row"><span class="health-mark" :class="incomplete ? 'needs-attention' : 'good'"><Icon :name="incomplete ? 'info' : 'check'" :size="14" /></span><span class="grow">Questions to review</span><strong>{{ incomplete }}</strong></div>
            <div class="health-row"><span class="health-mark" :class="categories.some((c) => !c.questions) ? 'needs-attention' : 'good'"><Icon :name="categories.some((c) => !c.questions) ? 'info' : 'check'" :size="14" /></span><span class="grow">Empty categories</span><strong>{{ categories.filter((c) => !c.questions).length }}</strong></div>
          </div>
          <router-link class="overview-panel-link" :to="`/pools/${id}/questions`">Review this pool <Icon name="right" :size="14" /></router-link>
        </section>

        <section class="card overview-panel used-panel">
          <header class="overview-panel-head"><div><h2>Used in exams</h2><p class="muted small">Exams that draw at least one question from this pool.</p></div><span class="badge plain">{{ usedIn.length }} exams</span></header>
          <router-link v-for="exam in usedIn" :key="exam.id" :to="`/exams/${exam.id}`" class="list-row used-exam-row"><Icon name="file" /><span class="title grow">{{ exam.title }}</span><Icon name="right" :size="14" /></router-link>
          <div v-if="!usedIn.length" class="empty small"><p>{{ questions.length ? 'No exams use this pool yet.' : 'Add questions, then use them to build an exam.' }}</p><router-link to="/" class="btn sm">Explore exams</router-link></div>
        </section>
      </div>
      <div class="overview-danger"><span class="muted small">Pool settings</span><button class="btn quiet sm" style="color:var(--red)" @click="deletePool"><Icon name="trash" :size="14" /> Delete pool</button></div>
    </template>
    <ImportDialog v-if="importing" :pool-id="id" @done="imported" @cancel="importing = false" />
  </div>
</template>
