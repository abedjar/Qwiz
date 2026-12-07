<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, debounce } from '../api'
import { rowPreview } from '../markdown'
import { library, refreshLibrary } from '../store'
import { confirmDialog, promptDialog, toast } from '../ui'
import Icon from '../components/Icon.vue'
import QuestionBlock from '../components/QuestionBlock.vue'
import QuestionEditor from '../components/QuestionEditor.vue'
import ImportDialog from '../components/ImportDialog.vue'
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
const expanded = ref(new Set())
const editing = ref(null)
const importing = ref(false)

const TYPE_LABEL = { mcq: 'Single choice', mcq_multi: 'Multiple choice', tf: 'True / false', fill_blank: 'Fill in blank', essay: 'Essay' }
const loadPool = async () => (pool.value = await api.get(`/pools/${id.value}`))
async function loadQuestions() {
  const p = new URLSearchParams()
  if (catFilter.value) p.set('category_id', catFilter.value)
  if (search.value.trim()) p.set('q', search.value.trim())
  questions.value = await api.get(`/pools/${id.value}/questions?${p}`)
}
const reload = async () => { await Promise.all([loadPool(), loadQuestions()]); refreshLibrary() }
const catName = (cid) => pool.value?.categories.find((c) => c.id === cid)?.name
const total = computed(() => pool.value?.categories.reduce((n, c) => n + c.questions, 0) ?? 0)
const activeCat = computed(() => pool.value?.categories.find((c) => c.id === catFilter.value))
const totalVariations = computed(() => library.pools.find((p) => p.id === id.value)?.variations ?? 0)
const toggle = (qid) => { const s = new Set(expanded.value); s.has(qid) ? s.delete(qid) : s.add(qid); expanded.value = s }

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
  const wasVariation = !!q.parent_id
  editing.value = null
  await reload()
  toast('Question saved')
  if (wasVariation) expanded.value = new Set(expanded.value).add(q.parent_id)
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

async function catAction(fn) { try { pool.value = await fn(); refreshLibrary() } catch (e) { toast(e.message, 'error') } }
async function addCategory() {
  const name = await promptDialog({ title: 'New category', label: 'Name', confirm: 'Add category' })
  if (name) catAction(() => api.post(`/pools/${id.value}/categories`, { name }))
}
async function renameCategory(c) {
  const name = await promptDialog({ title: 'Rename category', label: 'Name', value: c.name })
  if (name) { await catAction(() => api.put(`/categories/${c.id}`, { name })); loadQuestions() }
}
async function deleteCategory(c) {
  if (!(await confirmDialog({ title: `Delete category “${c.name}”?`, message: 'Only empty categories can be deleted.' }))) return
  await catAction(() => api.del(`/categories/${c.id}`))
  if (catFilter.value === c.id) catFilter.value = null
}
async function renamePool() {
  const name = await promptDialog({ title: 'Rename pool', label: 'Name', value: pool.value.name })
  if (name) { pool.value = await api.put(`/pools/${id.value}`, { name, description: pool.value.description }); refreshLibrary() }
}
async function deletePool() {
  if (!(await confirmDialog({ title: `Delete “${pool.value.name}”?`, message: 'All its questions are deleted and removed from exams.' }))) return
  await api.del(`/pools/${id.value}`); await refreshLibrary(); router.push('/')
}
async function exportPool() {
  const { blob, filename } = await exportPoolFile(id.value)
  saveBlob(blob, filename)
}
async function imported(r) {
  importing.value = false
  toast(`Imported ${r.questions} questions and ${r.variations} variations`)
  await reload()
}

watch(catFilter, loadQuestions)
watch(search, debounce(loadQuestions, 250))
watch(id, () => { catFilter.value = null; search.value = ''; expanded.value = new Set(); reload() })
onMounted(reload)
</script>

<template>
  <div class="page" v-if="pool">
    <div class="page-head">
      <div class="grow">
        <h1 title="Click to rename" @click="renamePool">{{ pool.name }}</h1>
        <p class="muted small" style="margin:6px 0 0">{{ total }} {{ total === 1 ? 'question' : 'questions' }} · {{ totalVariations }} {{ totalVariations === 1 ? 'variation' : 'variations' }}</p>
      </div>
      <button class="btn" @click="importing = true"><Icon name="upload" /> Import</button>
      <button class="btn" @click="exportPool"><Icon name="download" /> Export</button>
      <button class="btn primary" @click="newQuestion"><Icon name="plus" /> New question</button>
    </div>

    <div class="toolbar">
      <div class="search"><Icon name="search" /><input type="text" v-model="search" placeholder="Search questions and tags" aria-label="Search" /></div>
      <span class="grow"></span>
      <label class="check small muted"><input type="checkbox" v-model="showKey" /> Show answers when expanded</label>
    </div>

    <div class="cats">
      <button class="cat" :class="{ on: !catFilter }" @click="catFilter = null">All <span class="n">{{ total }}</span></button>
      <button v-for="c in pool.categories" :key="c.id" class="cat" :class="{ on: catFilter === c.id }" @click="catFilter = c.id">{{ c.name }} <span class="n">{{ c.questions }}</span></button>
      <button class="btn quiet sm" @click="addCategory"><Icon name="plus" :size="14" /> Category</button>
      <template v-if="activeCat">
        <button class="btn quiet sm" @click="renameCategory(activeCat)"><Icon name="edit" :size="14" /> Rename</button>
        <button class="btn quiet sm" @click="deleteCategory(activeCat)"><Icon name="trash" :size="14" /> Delete</button>
      </template>
    </div>

    <div class="card">
      <div v-if="!questions.length" class="empty">
        <h2>{{ search || catFilter ? 'Nothing matches' : 'No questions yet' }}</h2>
        <p>{{ search || catFilter ? 'Try a different search or category.' : 'Write your first question, or import a set from a file.' }}</p>
        <div v-if="!search && !catFilter" class="row" style="justify-content:center">
          <button class="btn primary" @click="newQuestion"><Icon name="plus" /> New question</button>
          <button class="btn" @click="importing = true"><Icon name="upload" /> Import</button>
        </div>
      </div>
      <div v-for="q in questions" :key="q.id" class="qrow">
        <div class="qrow-head" tabindex="0" @click="toggle(q.id)" @keydown.enter="toggle(q.id)">
          <Icon name="right" :size="14" class="chev" :class="{ open: expanded.has(q.id) }" />
          <div class="qrow-text">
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
        <div v-if="expanded.has(q.id)" class="qrow-body">
          <div class="sheet"><div class="paper flat"><QuestionBlock :q="q" :show-key="showKey" /></div></div>
          <div v-for="(v, i) in q.variations" :key="v.id" class="variation">
            <div class="var-head"><span class="badge blue">Variation {{ i + 1 }}</span><span class="grow"></span>
              <button class="btn sm" @click="editQuestion(v)"><Icon name="edit" :size="14" /> Edit</button>
              <button class="btn sm quiet icon" title="Delete variation" @click="remove(v, true)"><Icon name="trash" :size="14" /></button></div>
            <div class="sheet" style="margin-top:0"><div class="paper flat"><QuestionBlock :q="v" :show-key="showKey" /></div></div>
          </div>
        </div>
      </div>
    </div>
    <p style="margin-top:24px"><button class="btn quiet sm" style="color:var(--red)" @click="deletePool"><Icon name="trash" :size="14" /> Delete this pool</button></p>

    <QuestionEditor v-if="editing" :key="editing.id ?? 'new' + (editing.parent_id ?? '')" :draft="editing" :categories="pool.categories" @saved="saved" @cancel="editing = null" />
    <ImportDialog v-if="importing" :pool-id="id" @done="imported" @cancel="importing = false" />
  </div>
</template>
