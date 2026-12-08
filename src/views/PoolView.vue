<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, debounce } from '../api'
import { rowPreview } from '../markdown'
import { library, refreshLibrary } from '../store'
import { confirmDialog, promptDialog, toast } from '../ui'
import Icon from '../components/Icon.vue'
import QuestionBlock from '../components/QuestionBlock.vue'
import QuestionEditor from '../components/QuestionEditor.vue'
import ImportDialog from '../components/ImportDialog.vue'
import Menu from '../components/Menu.vue'
import { exportPoolFile } from '../files'
import { saveBlob } from '../download'

const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const pool = ref(null)
const questions = ref([])
const catFilter = ref(null)
const search = ref('')
const showKey = ref(true)
const selectedId = ref(null)
const splitRatio = ref(50)
const editing = ref(null)
const importing = ref(false)
const importingCategoryId = ref(null)

const TYPE_LABEL = { mcq: 'Single choice', mcq_multi: 'Multiple choice', tf: 'True / false', fill_blank: 'Fill in blank', essay: 'Essay' }
const loadPool = async () => (pool.value = await api.get(`/pools/${id.value}`))
async function loadQuestions() {
  const p = new URLSearchParams()
  if (catFilter.value) p.set('category_id', catFilter.value)
  if (search.value.trim()) p.set('q', search.value.trim())
  questions.value = await api.get(`/pools/${id.value}/questions?${p}`)
}
const reload = async () => { await loadPool(); const requested = Number(route.query.category) || null; catFilter.value = pool.value.categories.some((c) => c.id === requested) ? requested : null; await loadQuestions(); if (!questions.value.some((q) => q.id === selectedId.value)) selectedId.value = questions.value[0]?.id ?? null; refreshLibrary() }
const catName = (cid) => pool.value?.categories.find((c) => c.id === cid)?.name
const total = computed(() => pool.value?.categories.reduce((n, c) => n + c.questions, 0) ?? 0)
const activeCat = computed(() => pool.value?.categories.find((c) => c.id === catFilter.value))
const totalVariations = computed(() => library.pools.find((p) => p.id === id.value)?.variations ?? 0)
function selectQuestion(qid) {
  selectedId.value = qid
  nextTick(() => document.querySelector('.pool-preview-question.selected')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}
function resizePanes(event) {
  event.preventDefault()
  const bar = event.currentTarget
  const rect = bar.parentElement.getBoundingClientRect()
  bar.classList.add('dragging')
  const move = (e) => { splitRatio.value = Math.max(25, Math.min(75, ((e.clientX - rect.left) / rect.width) * 100)) }
  const stop = () => { bar.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop) }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop, { once: true })
}
function resetPaneSize() { splitRatio.value = 50 }

const clone = (x) => JSON.parse(JSON.stringify(x))
function newQuestion() {
  editing.value = { id: null, parent_id: null, pool_id: id.value, category_id: catFilter.value || pool.value.categories[0].id,
    type: 'mcq', body_md: '', options: ['', '', '', ''], answer: -1, points: 1, tags: [] }
}
const editQuestion = (q) => (editing.value = clone(q))
function addVariation(q) {
  const v = clone(q); delete v.variations
  editing.value = { ...v, id: null, parent_id: q.id }
}
async function saved(q, another) {
  editing.value = null
  await reload()
  toast('Question saved')
  if (another) newQuestion()
}
async function remove(q, isVariation) {
  const ok = await confirmDialog({
    title: isVariation ? 'Delete this variation?' : 'Delete this question?',
    message: isVariation ? 'It will no longer be used when forms are generated.' : 'Its variations are deleted too, and it is removed from any exam that uses it.',
  })
  if (!ok) return
  await api.del(`/questions/${q.id}`); await reload()
}

async function deletePool() {
  if (!(await confirmDialog({ title: `Delete “${pool.value.name}”?`, message: 'All its questions are deleted and removed from exams.' }))) return
  await api.del(`/pools/${id.value}`); await refreshLibrary(); router.push('/')
}
async function exportPool(categoryId = null) {
  const { blob, filename } = await exportPoolFile(id.value, categoryId)
  saveBlob(blob, filename)
}
async function renameCategory() {
  if (!activeCat.value) return
  const name = await promptDialog({ title: 'Rename category', label: 'Category name', value: activeCat.value.name, confirm: 'Save' })
  if (!name) return
  try { pool.value = await api.put(`/categories/${activeCat.value.id}`, { name }); refreshLibrary() } catch (e) { toast(e.message, 'error') }
}
async function deleteCategory() {
  if (!activeCat.value) return
  if (!(await confirmDialog({ title: `Delete “${activeCat.value.name}”?`, message: 'Categories can only be deleted when they contain no questions.' }))) return
  try {
    pool.value = await api.del(`/categories/${activeCat.value.id}`)
    catFilter.value = null
    await router.replace(`/pools/${id.value}/questions`)
    await reload()
  } catch (e) { toast(e.message, 'error') }
}
function openCategoryImport() { importingCategoryId.value = activeCat.value?.id ?? null; importing.value = true }
async function imported(r) {
  importing.value = false
  importingCategoryId.value = null
  toast(`Imported ${r.questions} questions and ${r.variations} variations`)
  await reload()
}

watch(catFilter, async () => { await loadQuestions(); selectedId.value = questions.value[0]?.id ?? null })
watch(search, debounce(async () => { await loadQuestions(); if (!questions.value.some((q) => q.id === selectedId.value)) selectedId.value = questions.value[0]?.id ?? null }, 250))
watch(() => route.query.category, () => { catFilter.value = Number(route.query.category) || null })
watch(selectedId, async () => { await nextTick(); document.querySelector('.pool-preview-question.selected')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); document.querySelector('.pool-question-list .qrow-selected')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) })
watch(id, () => { catFilter.value = null; search.value = ''; selectedId.value = null; reload() })
onMounted(async () => {
  await reload()
  if (route.query.new) newQuestion()
})
</script>

<template>
  <div class="wb pool-wb" v-if="pool">
    <div class="wb-bar pool-wb-bar">
      <div class="pool-title-breadcrumb">
        <span class="pool-crumb-name">{{ pool.name }}</span>
        <template v-if="activeCat">
          <span class="pool-crumb-separator" aria-hidden="true">&gt;</span>
          <div class="row pool-category-menu">
        <span class="pool-category-name">{{ activeCat.name }}</span>
        <Menu align="left"><template #trigger="{ toggle }"><button class="btn quiet sm icon" title="Category actions" aria-label="Category actions" @click="toggle"><Icon name="down" :size="14" /></button></template><button class="menu-item" @click="deleteCategory"><Icon name="trash" /><span>Delete category</span></button><button class="menu-item" @click="renameCategory"><Icon name="edit" /><span>Rename category</span></button><button class="menu-item" @click="openCategoryImport"><Icon name="download" /><span>Import questions</span></button><button class="menu-item" @click="exportPool(activeCat.id)"><Icon name="upload" /><span>Export category</span></button><button class="menu-item" @click="newQuestion"><Icon name="plus" /><span>New question</span></button></Menu>
          </div>
        </template>
      </div>
      <span class="saved">{{ total }} questions · {{ totalVariations }} variations</span>
      <span class="grow"></span>
      <button class="btn" @click="importing = true"><Icon name="download" /> Import</button>
      <button class="btn" @click="exportPool"><Icon name="upload" /> Export</button>
      <button class="btn" style="color:var(--red)" @click="deletePool"><Icon name="trash" /> Delete pool</button>
      <button class="btn primary" @click="newQuestion"><Icon name="plus" /> New question</button>
    </div>

    <div class="wb-body pool-wb-body" :style="{ gridTemplateColumns: `minmax(0, ${splitRatio}fr) 8px minmax(0, ${100 - splitRatio}fr)` }">
    <aside class="bank pool-bank">
      <div class="bank-top">
        <div class="search"><Icon name="search" /><input type="text" v-model="search" placeholder="Search questions and tags" aria-label="Search questions and tags" /></div>
        <label class="check small muted"><input type="checkbox" v-model="showKey" /> Show answers</label>
      </div>
      <div class="bank-list pool-question-list">
      <div v-if="!questions.length" class="empty">
        <h2>{{ search || catFilter ? 'Nothing matches' : 'No questions yet' }}</h2>
        <p>{{ search || catFilter ? 'Try a different search or category.' : 'Write your first question, or import a set from a file.' }}</p>
        <div v-if="!search && !catFilter" class="row" style="justify-content:center">
          <button class="btn primary" @click="newQuestion"><Icon name="plus" /> New question</button>
          <button class="btn" @click="importing = true"><Icon name="download" /> Import</button>
        </div>
      </div>
      <div v-for="(q, index) in questions" :key="q.id" class="qrow" :data-question-id="q.id" :class="{ 'qrow-selected': selectedId === q.id }">
        <div class="qrow-head" tabindex="0" @click="selectQuestion(q.id)" @keydown.enter="selectQuestion(q.id)">
          <span class="qrow-number" aria-hidden="true">{{ index + 1 }}</span>
          <div class="qrow-text" @dblclick.stop="editQuestion(q)">
            <div class="clamp" v-html="rowPreview(q.body_md)"></div>
            <div class="qrow-meta">
              <span class="badge" :class="`t-${q.type}`">{{ TYPE_LABEL[q.type] }}</span>
              <span class="badge plain">{{ catName(q.category_id) }}</span>
              <span class="badge plain">{{ +q.points }} {{ q.points === 1 ? 'mark' : 'marks' }}</span>
              <span v-if="q.variations.length" class="badge blue"><Icon name="layers" :size="12" /> {{ q.variations.length }} {{ q.variations.length === 1 ? 'variation' : 'variations' }}</span>
              <span v-for="t in q.tags" :key="t" class="badge plain">#{{ t }}</span>
            </div>
          </div>
          <div class="row-actions" @click.stop>
            <button class="btn sm" @click="editQuestion(q)"><Icon name="edit" :size="14" /> Edit</button>
            <button class="btn sm" @click="addVariation(q)"><Icon name="layers" :size="14" /> Variation</button>
            <button class="btn sm quiet icon" title="Delete question" @click="remove(q, false)"><Icon name="trash" :size="14" /></button>
          </div>
        </div>
      </div>
      </div>
    </aside>
    <div class="pane-splitter" role="separator" aria-orientation="vertical" aria-label="Resize question and preview panes" @pointerdown="resizePanes" @dblclick="resetPaneSize"></div>
    <div class="deskwrap pool-deskwrap"><section class="desk pool-preview-pane">
      <header class="pool-preview-head"><div class="grow"><h2>{{ activeCat?.name || 'All categories' }} preview</h2><p class="muted small">{{ questions.length }} questions · Select a question on either side to keep both panes in sync.</p></div></header>
      <div class="pool-preview-list">
        <article v-for="(q, index) in questions" :key="q.id" class="pool-preview-question" :class="{ selected: selectedId === q.id }" :data-question-id="q.id" @click="selectQuestion(q.id)">
          <div class="pool-question-toolbar">
            <span class="pool-question-number">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="badge" :class="`t-${q.type}`">{{ TYPE_LABEL[q.type] }}</span>
            <span class="badge plain">{{ +q.points }} {{ q.points === 1 ? 'mark' : 'marks' }}</span>
            <span v-if="q.variations.length" class="badge blue"><Icon name="layers" :size="12" /> {{ q.variations.length }} {{ q.variations.length === 1 ? 'variation' : 'variations' }}</span>
            <span class="grow"></span>
            <button class="btn sm" @click.stop="editQuestion(q)"><Icon name="edit" :size="14" /> Edit</button>
            <button class="btn sm quiet icon" title="Delete question" aria-label="Delete question" @click.stop="remove(q, false)"><Icon name="trash" :size="14" /></button>
          </div>
          <div class="sheet pool-question-content" @dblclick.stop="editQuestion(q)"><QuestionBlock :q="q" :show-key="showKey" /></div>
          <div v-if="q.variations.length" class="pool-variations">
            <div v-for="(v, i) in q.variations" :key="v.id" class="pool-preview-variation">
              <div class="pool-variation-toolbar"><span><Icon name="layers" :size="13" /> Variation {{ i + 1 }}</span><span class="grow"></span>
                <button class="btn sm" @click.stop="editQuestion(v)"><Icon name="edit" :size="14" /> Edit</button>
                <button class="btn sm quiet icon" title="Delete variation" aria-label="Delete variation" @click.stop="remove(v, true)"><Icon name="trash" :size="14" /></button></div>
              <div class="sheet pool-question-content" @dblclick.stop="editQuestion(v)"><QuestionBlock :q="v" :show-key="showKey" /></div>
            </div>
          </div>
        </article>
      </div>
    </section></div>
    </div>
    <QuestionEditor v-if="editing" :key="editing.id ?? 'new' + (editing.parent_id ?? '')" :draft="editing" :categories="pool.categories" @saved="saved" @cancel="editing = null" />
    <ImportDialog v-if="importing" :pool-id="id" :category-id="importingCategoryId" @done="imported" @cancel="importing = false; importingCategoryId = null" />
  </div>
</template>
