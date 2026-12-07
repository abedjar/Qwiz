<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, debounce } from '../api'
import { rowPreview } from '../markdown'
import { refreshLibrary } from '../store'
import { confirmDialog, toast } from '../ui'
import draggable from 'vuedraggable'
import { saveBlob } from '../download'
import { exportExamMarkdown, exportExamZip } from '../files'
import Icon from '../components/Icon.vue'
import Menu from '../components/Menu.vue'
import Segmented from '../components/Segmented.vue'
import ExamDocument from '../components/ExamDocument.vue'
import QuestionEditor from '../components/QuestionEditor.vue'
import { shuffle } from '../rng'

const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const exam = ref(null)
const items = ref([])
const versions = ref([])
const pools = ref([])
const poolId = ref(null)
const categories = ref([])
const bank = ref([])
const catFilter = ref('')
const search = ref('')
const versionId = ref('')
const view = ref('student')
const doc = ref(null)
const selectedId = ref(null)
const bankSelectedId = ref(null)
const bankOpen = ref(true)
const splitRatio = ref(50)
const syncingBank = ref(false)
const setupOpen = ref(false)
const formsOpen = ref(false)
const formCount = ref(3)
const randomCount = ref(5)
const saveState = ref('saved')
const editing = ref(null)
const editingCategories = ref([])
const loadError = ref('')
let ready = false
let uid = 0
let selectionSync = 0
const withUid = (it) => ({ ...it, uid: it.id ?? `new-${++uid}` })
const fail = (e) => toast(e.message, 'error')
const TYPE_LABEL = { mcq: 'Single', mcq_multi: 'Multi', tf: 'T/F', fill_blank: 'Fill', essay: 'Essay' }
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

async function refreshDoc() {
  doc.value = await api.get(`/exams/${id.value}/document${versionId.value ? `?version=${versionId.value}` : ''}`)
}
async function loadBank() {
  if (!poolId.value) return
  const p = new URLSearchParams()
  if (catFilter.value) p.set('category_id', catFilter.value)
  if (search.value.trim()) p.set('q', search.value.trim())
  const [pool, qs] = await Promise.all([api.get(`/pools/${poolId.value}`), api.get(`/pools/${poolId.value}/questions?${p}`)])
  categories.value = pool.categories
  bank.value = qs
}
async function load() {
  const data = await api.get(`/exams/${id.value}`)
  exam.value = { id: data.id, title: data.title, front_matter: data.front_matter, settings: data.settings }
  items.value = data.items.map(withUid)
  versions.value = data.versions
  pools.value = await api.get('/pools')
  if (pools.value.length) { poolId.value = pools.value[0].id; await loadBank() }
  await refreshDoc()
  await nextTick()
  ready = true
}

const saveExam = debounce(async () => {
  try {
    saveState.value = 'saving'
    await api.put(`/exams/${id.value}`, { title: exam.value.title, front_matter: exam.value.front_matter, settings: exam.value.settings })
    await refreshDoc()
    saveState.value = 'saved'
    refreshLibrary()
  } catch (e) { fail(e) }
}, 450)
watch(exam, () => { if (ready) { saveState.value = 'saving'; saveExam() } }, { deep: true })

async function saveItems(replace = true) {
  try {
    saveState.value = 'saving'
    const saved = await api.put(`/exams/${id.value}/items`, items.value.map((i) => ({ id: i.id ?? null, kind: i.kind, question_id: i.question_id ?? null, payload: i.payload || {} })))
    if (replace) items.value = saved.map(withUid)
    await refreshDoc()
    saveState.value = 'saved'
    refreshLibrary()
    return saved
  } catch (e) { fail(e) }
}
const saveText = debounce(() => saveItems(false), 400)

const inExam = computed(() => new Set(items.value.map((i) => i.question_id).filter(Boolean)))
const questionItems = computed(() => items.value.filter((i) => i.kind === 'question'))
const withVariations = computed(() => questionItems.value.filter((i) => i.variations > 0).length)
const insertIndex = () => {
  const i = items.value.findIndex((x) => x.id === selectedId.value)
  return selectedId.value == null || i < 0 ? items.value.length : i + 1
}
async function insertItem(item, matchKey) {
  const at = insertIndex()
  items.value.splice(at, 0, withUid(item))
  const saved = await saveItems(true)
  const added = saved?.[at]
  if (added) { selectedId.value = added.id; bankSelectedId.value = item.question_id ?? null }
  await nextTick()
  document.querySelector('.block.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}
const addQuestion = (q) => insertItem({ kind: 'question', question_id: q.id, payload: {}, question: q, variations: q.variations.length })
const addBlock = (kind) => insertItem({ kind, question_id: null, payload: kind === 'instructions' ? { text: 'Answer all questions.' } : {} })

async function addRandom() {
  try {
    const before = items.value.length
    items.value = (await api.post(`/exams/${id.value}/add-random`, { pool_id: poolId.value, category_id: catFilter.value || null, count: randomCount.value })).map(withUid)
    await refreshDoc()
    const n = items.value.length - before
    toast(n ? `Added ${n} random question${n === 1 ? '' : 's'}` : 'No unused questions left in this selection')
  } catch (e) { fail(e) }
}

// a question dragged from the bank onto the paper
async function onDropQuestion(qid, afterItemId) {
  if (inExam.value.has(qid)) { toast('That question is already in this exam'); return }
  const q = bank.value.find((x) => x.id === qid)
  const at = afterItemId == null ? 0 : items.value.findIndex((x) => x.id === afterItemId) + 1
  items.value.splice(at, 0, withUid({ kind: 'question', question_id: qid, payload: {}, question: q, variations: q?.variations.length ?? 0 }))
  const saved = await saveItems(true)
  if (saved?.[at]) { selectedId.value = saved[at].id; bankSelectedId.value = qid }
}

// Keep the source question highlighted even when its pool or category isn't currently shown.
async function onSelect(itemId) {
  const sync = ++selectionSync
  selectedId.value = itemId
  const block = doc.value?.blocks.find((b) => b.item_id === itemId)
  if (!block?.base_id) { bankSelectedId.value = null; return }
  try {
    const q = await api.get(`/questions/${block.base_id}`)
    if (sync !== selectionSync) return
    bankSelectedId.value = q.id
    syncingBank.value = true
    poolId.value = q.pool_id
    catFilter.value = q.category_id
    search.value = ''
    await loadBank()
    if (sync !== selectionSync) return
    await nextTick()
    document.querySelector('.bank-list .bank-item.selected')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  } catch (e) { fail(e) }
  finally { if (sync === selectionSync) syncingBank.value = false }
}
function selectBankQuestion(q) {
  selectionSync++
  bankSelectedId.value = q.id
  selectedId.value = items.value.find((i) => i.kind === 'question' && i.question_id === q.id)?.id ?? null
  nextTick(() => document.querySelector('.desk .block.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}
function onReorder(ids) {
  items.value = ids.map((i) => items.value.find((x) => x.id === i)).filter(Boolean)
  saveItems(false)
}
async function onRemove(itemId) {
  items.value = items.value.filter((x) => x.id !== itemId)
  if (selectedId.value === itemId) { selectedId.value = null; bankSelectedId.value = null }
  await saveItems(true)
}
function clearSelection() { selectedId.value = null; bankSelectedId.value = null }
async function shuffleQuestionChoices(itemId) {
  const item = items.value.find((i) => i.id === itemId)
  if (!item || item.kind !== 'question') return
  try {
    const q = await api.get(`/questions/${item.question_id}`)
    if (!['mcq', 'mcq_multi'].includes(q.type)) return
    item.payload = { ...item.payload, choice_order: shuffle(q.options.map((_, i) => i)) }
    await saveItems(true)
    bankSelectedId.value = item.question_id
  } catch (e) { fail(e) }
}
async function shuffleExamQuestions() {
  const slots = items.value.map((item, i) => item.kind === 'question' ? i : -1).filter((i) => i >= 0)
  const qs = shuffle(slots.map((i) => items.value[i]))
  slots.forEach((slot, i) => { items.value[slot] = qs[i] })
  await saveItems(false)
  await refreshDoc()
}
async function shuffleAllChoices() {
  try {
    const updates = await Promise.all(items.value.filter((i) => i.kind === 'question').map(async (item) => {
      const q = await api.get(`/questions/${item.question_id}`)
      return { item, q }
    }))
    for (const { item, q } of updates) if (['mcq', 'mcq_multi'].includes(q.type)) item.payload = { ...item.payload, choice_order: shuffle(q.options.map((_, i) => i)) }
    await saveItems(true)
  } catch (e) { fail(e) }
}
function onInstructions(itemId, text) {
  const it = items.value.find((x) => x.id === itemId)
  if (it) { it.payload = { ...it.payload, text }; saveItems(false) }
}
async function onEdit(qid) {
  try {
    const q = await api.get(`/questions/${qid}`)
    editingCategories.value = (await api.get(`/pools/${q.pool_id}`)).categories
    editing.value = q
  } catch (e) { fail(e) }
}
async function questionSaved() {
  editing.value = null
  await Promise.all([loadBank(), refreshDoc()])
  const data = await api.get(`/exams/${id.value}`)
  items.value = data.items.map(withUid)
  toast('Question updated')
}

// forms
async function generate() {
  try {
    const r = await api.post(`/exams/${id.value}/versions/generate`, { count: formCount.value })
    versions.value = r.versions
    versionId.value = r.versions[0]?.id ?? ''
    formsOpen.value = false
    toast(r.slots_without_enough_variations
      ? `${r.versions.length} forms created. ${r.slots_without_enough_variations} questions have too few variations, so some forms repeat them.`
      : `${r.versions.length} forms created`)
  } catch (e) { fail(e) }
}
async function clearForms() {
  if (!(await confirmDialog({ title: 'Delete all forms?', message: 'The exam itself is not changed.' }))) return
  await api.del(`/exams/${id.value}/versions`)
  versions.value = []; versionId.value = ''; formsOpen.value = false
}
async function deleteExam() {
  if (!(await confirmDialog({ title: `Delete “${exam.value.title}”?`, message: 'The exam and its generated forms will be deleted. Questions in your pools are not affected.', confirm: 'Delete exam' }))) return
  try { await api.del(`/exams/${id.value}`); await refreshLibrary(); router.push('/') } catch (e) { fail(e) }
}
const formOptions = computed(() => [{ value: '', label: 'Base' }, ...versions.value.map((v) => ({ value: v.id, label: v.label }))])

async function onLogo(ev) {
  const file = ev.target.files[0]
  if (!file) return
  try { const fd = new FormData(); fd.append('file', file); exam.value.front_matter.logo_asset = (await api.post('/assets', fd)).id } catch (e) { fail(e) }
  ev.target.value = ''
}

// export
const formName = computed(() => versions.value.find((v) => v.id === versionId.value)?.label)
const vq = computed(() => (versionId.value ? `&version=${versionId.value}` : ''))
const printHref = (key) => `#/print/${id.value}?auto=1&key=${key}${vq.value}`
async function downloadMd(key) {
  try { const f = await exportExamMarkdown(id.value, versionId.value || null, key); saveBlob(f.blob, f.filename) } catch (err) { fail(err) }
}
async function downloadZip() {
  try { const f = await exportExamZip(id.value); saveBlob(f.blob, f.filename) } catch (err) { fail(err) }
}

watch(versionId, refreshDoc)
watch(selectedId, async () => { await nextTick(); document.querySelector('.desk .block.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) })
watch(bankSelectedId, async () => { await nextTick(); document.querySelector('.bank-list .bank-item.selected')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) })
watch(poolId, () => { if (syncingBank.value) return; catFilter.value = ''; loadBank() })
watch(catFilter, () => { if (!syncingBank.value) loadBank() })
watch(search, debounce(loadBank, 250))
onMounted(() => load().catch((e) => (loadError.value = e.message)))
</script>

<template>
  <div v-if="exam" class="wb">
    <div class="wb-bar">
      <button class="btn quiet icon" :title="bankOpen ? 'Hide question bank' : 'Show question bank'" @click="bankOpen = !bankOpen"><Icon name="panel" /></button>
      <input class="title-input" type="text" v-model="exam.title" aria-label="Exam title" />
      <span class="saved">{{ saveState === 'saving' ? 'Saving…' : 'Saved' }}</span>
      <span class="grow"></span>
      <Menu>
        <template #trigger="{ toggle }"><button class="btn sm" @click="toggle"><Icon name="shuffle" :size="14" /> Shuffle <Icon name="down" :size="12" /></button></template>
        <button class="menu-item" @click="shuffleExamQuestions"><Icon name="shuffle" /><span>Shuffle questions<small>Reorders the questions in every form</small></span></button>
        <button class="menu-item" @click="shuffleAllChoices"><Icon name="shuffle" /><span>Shuffle choices<small>Randomizes choice order for every form</small></span></button>
      </Menu>
      <Segmented v-if="versions.length" v-model="versionId" :options="formOptions" small />
      <button class="btn sm" @click="formsOpen = true"><Icon name="layers" :size="14" /> {{ versions.length ? 'Manage forms' : 'Create forms' }}</button>
      <Segmented v-model="view" :options="[{ value: 'student', label: 'Student copy' }, { value: 'key', label: 'Answer key' }]" small />
      <button class="btn" @click="setupOpen = true"><Icon name="sliders" /> Setup</button>
      <button class="btn" style="color:var(--red)" @click="deleteExam"><Icon name="trash" /> Delete exam</button>
      <Menu>
        <template #trigger="{ toggle }"><button class="btn primary" @click="toggle"><Icon name="download" /> Export <Icon name="down" :size="14" /></button></template>
        <div class="menu-head">{{ formName ? `Form ${formName}` : 'Base exam' }}</div>
        <a class="menu-item" :href="printHref(0)" target="_blank"><Icon name="printer" /><span>Print or save as PDF<small>Student copy</small></span></a>
        <a class="menu-item" :href="printHref(1)" target="_blank"><Icon name="printer" /><span>Print or save as PDF<small>Answer key</small></span></a>
        <button class="menu-item" @click="downloadMd(0)"><Icon name="file" /><span>Markdown<small>Student copy</small></span></button>
        <button class="menu-item" @click="downloadMd(1)"><Icon name="file" /><span>Markdown<small>Answer key</small></span></button>
        <div class="menu-sep"></div>
        <button class="menu-item" @click="downloadZip"><Icon name="download" /><span>All forms as Markdown<small>.zip with images, student copies and keys</small></span></button>
      </Menu>
    </div>

    <div class="wb-body" :style="{ gridTemplateColumns: bankOpen ? `minmax(0, ${splitRatio}fr) 8px minmax(0, ${100 - splitRatio}fr)` : 'minmax(0, 1fr)' }">
      <aside v-if="bankOpen" class="bank">
        <div class="bank-top">
          <select v-model="poolId" aria-label="Question pool"><option v-for="p in pools" :key="p.id" :value="p.id">{{ p.name }}</option></select>
          <div class="row">
            <select v-model="catFilter" aria-label="Category"><option value="">All categories</option><option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option></select>
          </div>
          <div class="search"><Icon name="search" /><input type="text" v-model="search" placeholder="Search the bank" aria-label="Search the bank" /></div>
          <div class="row">
            <input type="number" v-model.number="randomCount" min="1" max="50" style="width:64px" aria-label="How many" />
            <button class="btn sm" :disabled="!poolId" @click="addRandom"><Icon name="shuffle" :size="14" /> Add random</button>
            <span class="small muted">from this selection</span>
          </div>
        </div>
        <div class="bank-list">
          <div v-if="!pools.length" class="empty"><h2>No pools yet</h2><router-link to="/">Create a question pool</router-link> to fill the bank.</div>
          <div v-else-if="!bank.length" class="empty small">No questions match.</div>
          <draggable :list="bank" item-key="id" :sort="false" :group="{ name: 'questions', pull: 'clone', put: false }"
                     filter=".used" :prevent-on-filter="false" class="bank-items">
            <template #item="{ element: q }">
              <div class="bank-item" :data-question-id="q.id" :class="{ used: inExam.has(q.id), selected: bankSelectedId === q.id }" :title="inExam.has(q.id) ? 'Already in this exam' : 'Drag onto the paper, or press +'" @click="selectBankQuestion(q)">
                <div class="grow">
                  <div class="clamp" v-html="rowPreview(q.body_md)"></div>
                  <div class="row" style="margin-top:4px;gap:6px">
                    <span class="badge" :class="`t-${q.type}`">{{ TYPE_LABEL[q.type] }}</span>
                    <span class="badge plain">{{ +q.points }} pt</span>
                    <span v-if="q.variations.length" class="badge blue">{{ q.variations.length }} var.</span>
                  </div>
                </div>
                <button v-if="!inExam.has(q.id)" class="btn sm icon" title="Add to exam" aria-label="Add question to exam" @click="addQuestion(q)"><Icon name="plus" :size="14" /></button>
                <span v-else class="badge plain"><Icon name="check" :size="12" /> Added</span>
              </div>
            </template>
          </draggable>
        </div>
      </aside>

      <div v-if="bankOpen" class="pane-splitter" role="separator" aria-orientation="vertical" aria-label="Resize question bank and exam preview" @pointerdown="resizePanes" @dblclick="resetPaneSize"></div>

      <div class="deskwrap">
      <section class="desk" @click="clearSelection">
        <ExamDocument v-if="doc" :doc="doc" :show-key="view === 'key'" editable :selected-id="selectedId"
          @select="onSelect" @drop-question="onDropQuestion" @reorder="onReorder" @remove="onRemove" @edit="onEdit" @shuffle-choices="shuffleQuestionChoices" @instructions="onInstructions" @open-setup="setupOpen = true" />
      </section>
      <div class="dock no-print">
        <button class="btn sm" @click="addBlock('instructions')"><Icon name="text" :size="14" /> Add instructions</button>
        <button class="btn sm" @click="addBlock('page_break')"><Icon name="pagebreak" :size="14" /> Add page break</button>
      </div>
      </div>
    </div>

    <!-- setup drawer -->
    <div v-if="setupOpen" class="scrim right" @mousedown.self="setupOpen = false" @keydown.esc="setupOpen = false">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="Exam setup">
        <header><h2 class="grow">Exam setup</h2><span class="saved">{{ saveState === 'saving' ? 'Saving…' : 'Saved' }}</span>
          <button class="btn quiet icon" aria-label="Close" @click="setupOpen = false"><Icon name="x" /></button></header>
        <div class="drawer-body">
          <section>
            <h3>Front page details</h3>
            <div class="grid2">
              <label class="field"><span>Course code</span><input type="text" v-model="exam.front_matter.course_code" placeholder="COSC 2006" /></label>
              <label class="field"><span>Course name</span><input type="text" v-model="exam.front_matter.course_name" placeholder="Data Structures I" /></label>
              <label class="field"><span>Term</span><input type="text" v-model="exam.front_matter.term" placeholder="Fall 2026" /></label>
              <label class="field"><span>Date</span><input type="text" v-model="exam.front_matter.date" placeholder="December 12, 2026" /></label>
              <label class="field"><span>Duration</span><input type="text" v-model="exam.front_matter.duration" placeholder="2 hours" /></label>
              <label class="field"><span>Instructor</span><input type="text" v-model="exam.front_matter.instructor" /></label>
              <label class="field"><span>Total marks</span><input type="text" v-model="exam.front_matter.total_marks" :placeholder="`Auto (${doc?.total_points ?? 0})`" /></label>
              <div class="field"><span>Logo</span>
                <div class="row">
                  <label class="btn sm"><Icon name="image" :size="14" /> {{ exam.front_matter.logo_asset ? 'Replace' : 'Choose image' }}<input type="file" accept="image/*" hidden @change="onLogo" /></label>
                  <button v-if="exam.front_matter.logo_asset" class="btn quiet sm" @click="exam.front_matter.logo_asset = null">Remove</button>
                </div>
              </div>
            </div>
            <label class="field" style="margin-top:12px"><span>Instructions shown on the front page (Markdown)</span>
              <textarea v-model="exam.front_matter.instructions_md" rows="4" placeholder="e.g. No calculators. Answer all questions in the space provided."></textarea></label>
          </section>
          <section>
            <h3>Layout</h3>
            <div class="grid2" style="margin-bottom:8px">
              <label class="field"><span>Paper size</span><select v-model="exam.settings.page_size"><option>Letter</option><option>A4</option></select></label>
              <label class="field"><span>Essay answer lines</span><input type="number" min="1" max="40" v-model.number="exam.settings.essay_lines" /></label>
            </div>
            <label class="check"><input type="checkbox" v-model="exam.settings.student_fields" /> Name and student ID lines</label>
            <label class="check"><input type="checkbox" v-model="exam.settings.show_points" /> Show marks next to each question</label>
            <label class="check"><input type="checkbox" v-model="exam.settings.front_page_separate" /> Put the front page on its own page</label>
            <label class="check"><input type="checkbox" v-model="exam.settings.page_numbers" /> Page numbers when printing</label>
          </section>
          <section>
            <h3>Forms</h3>
            <label class="check"><input type="checkbox" v-model="exam.settings.shuffle_options" /> Shuffle answer options on forms after the first</label>
            <p class="hint">Takes effect the next time you generate forms.</p>
          </section>
        </div>
      </aside>
    </div>

    <!-- forms dialog -->
    <div v-if="formsOpen" class="scrim center" @mousedown.self="formsOpen = false" @keydown.esc="formsOpen = false">
      <div class="dialog wide" role="dialog" aria-modal="true">
        <h2>{{ versions.length ? 'Manage forms' : 'Create forms' }}</h2>
        <p class="muted">Form A uses your questions as written. Every other form swaps in a different variation of each question, so the forms differ but stay equally hard.</p>
        <p v-if="questionItems.length" class="muted"><b>{{ withVariations }} of {{ questionItems.length }}</b> questions in this exam have variations.
          <template v-if="withVariations < questionItems.length"> Questions without variations are the same on every form.</template></p>
        <p v-else class="err">Add questions to the exam first.</p>
        <label class="field" style="width:160px"><span>Number of forms</span>
          <select v-model.number="formCount"><option v-for="n in 7" :key="n" :value="n + 1">{{ n + 1 }} forms</option></select></label>
        <p v-if="versions.length" class="hint">Regenerating replaces the existing {{ versions.length }} forms. Do this after you add or change questions.</p>
        <div class="dialog-actions">
          <button v-if="versions.length" class="btn quiet" style="color:var(--red);margin-right:auto" @click="clearForms">Delete forms</button>
          <button class="btn" @click="formsOpen = false">Close</button>
          <button class="btn primary" :disabled="!questionItems.length" @click="generate">{{ versions.length ? 'Regenerate forms' : 'Generate forms' }}</button>
        </div>
      </div>
    </div>

    <QuestionEditor v-if="editing" :key="editing.id" :draft="editing" :categories="editingCategories" @saved="questionSaved" @cancel="editing = null" />
  </div>
  <div v-else class="page"><p v-if="loadError" class="err">{{ loadError }}</p><p v-else class="muted">Loading…</p></div>
</template>
