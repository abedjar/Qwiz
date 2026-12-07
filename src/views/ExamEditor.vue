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
import QuestionBlock from '../components/QuestionBlock.vue'
import { shuffle } from '../rng'
import { appearanceVars, DEFAULT_APPEARANCE_SETTINGS } from '../formatting'

const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const exam = ref(null)
const items = ref([])
const versions = ref([])
const sections = ref([])
const formsStale = ref(false)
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
const activeSetupSection = ref('front')
const formsOpen = ref(false)
const formCount = ref(3)
const formShuffleQuestions = ref(false)
const formShuffleOptions = ref(true)
const marginAll = ref(0.75)
const randomCount = ref(5)
const saveState = ref('saved')
const editing = ref(null)
const editingCategories = ref([])
const editingItemId = ref(null)
const editingLocal = ref(false)
const newPartOpen = ref(false)
const newPartTitle = ref('')
const newPartInstructions = ref('')
const loadError = ref('')
let ready = false
let uid = 0
let selectionSync = 0
const withUid = (it) => ({ ...it, uid: it.id ?? `new-${++uid}` })
function materializeEssayPageBreaks(rows) {
  const result = []
  rows.forEach((item, index) => {
    result.push(item)
    if (item.kind !== 'question' || !item.snapshot?.base?.page_break_after_answer) return
    const next = rows[index + 1]
    if (next?.kind === 'page_break' && (next.section_id ?? null) === (item.section_id ?? null)) return
    result.push(withUid({ kind: 'page_break', question_id: null, section_id: item.section_id ?? null, payload: { auto_after_answer: true } }))
  })
  return result
}
const fail = (e) => toast(e.message, 'error')
const TYPE_LABEL = { mcq: 'Single', mcq_multi: 'Multi', tf: 'T/F', fill_blank: 'Fill', essay: 'Essay' }
const setupSections = [
  { id: 'front', label: 'Front page', icon: 'file', description: 'Course details, logo, and instructions.' },
  { id: 'layout', label: 'Page layout', icon: 'panel', description: 'Paper size and page breaks.' },
  { id: 'students', label: 'Students & marks', icon: 'check', description: 'Student fields, marks, and answer space.' },
  { id: 'forms', label: 'Forms', icon: 'layers', description: 'How generated forms are arranged.' },
  { id: 'appearance', label: 'Appearance', icon: 'text', description: 'Typography, numbering, choices, and code.' },
]
const appearancePreviewFallback = [
  { type: 'mcq', body_md: 'Which value is returned by this expression?', options: ['2', '4', '8'], answer: 1, points: 1 },
  { type: 'essay', body_md: 'Briefly explain why this result is correct.', options: [], answer: '', points: 2 },
]
const appearancePreviewQuestions = computed(() => {
  const questions = doc.value?.blocks.filter((b) => b.kind === 'question').slice(0, 2) ?? []
  return [...questions, ...appearancePreviewFallback.slice(0, 2 - questions.length)].map((q, index) => ({ ...q, preview_key: q.item_id ?? `sample-${index}`, number: index + 1 }))
})
function resetAppearance() { Object.assign(exam.value.settings, DEFAULT_APPEARANCE_SETTINGS) }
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
function onMarginsSyncChange() {
  if (!exam.value?.settings.margins_synced) return
  marginAll.value = Number(exam.value.settings.page_margin_top) || 0.75
  setAllMargins()
}
function setAllMargins() {
  if (!exam.value) return
  const value = Number(marginAll.value)
  if (!Number.isFinite(value)) return
  marginAll.value = Math.min(1.5, Math.max(0.25, value))
  for (const side of ['top', 'right', 'bottom', 'left']) exam.value.settings[`page_margin_${side}`] = marginAll.value
}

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
  sections.value = data.sections || []
  formsStale.value = data.forms_stale
  formShuffleQuestions.value = !!data.settings.shuffle_questions
  formShuffleOptions.value = data.settings.shuffle_options !== false
  marginAll.value = Number(data.settings.page_margin_top) || 0.75
  items.value = materializeEssayPageBreaks(data.items.map(withUid))
  if (items.value.length !== data.items.length) await saveItems(true)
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
    await api.put(`/exams/${id.value}`, { title: exam.value.title, front_matter: exam.value.front_matter, settings: exam.value.settings, sections: sections.value })
    await refreshDoc()
    saveState.value = 'saved'
    refreshLibrary()
  } catch (e) { fail(e) }
}, 450)
watch(exam, () => { if (ready) { saveState.value = 'saving'; saveExam() } }, { deep: true })

async function saveItems(replace = true) {
  try {
    saveState.value = 'saving'
    const saved = await api.put(`/exams/${id.value}/items`, items.value.map((i) => ({ id: i.id ?? null, kind: i.kind, question_id: i.question_id ?? null, section_id: i.section_id ?? null, payload: i.payload || {}, snapshot: i.snapshot || null })))
    if (replace) items.value = saved.map(withUid)
    await refreshDoc()
    const examData = await api.get(`/exams/${id.value}`)
    formsStale.value = examData.forms_stale
    saveState.value = 'saved'
    refreshLibrary()
    return saved
  } catch (e) { fail(e) }
}
const saveText = debounce(() => saveItems(false), 400)

const inExam = computed(() => new Set(items.value.map((i) => i.question_id).filter(Boolean)))
const questionItems = computed(() => items.value.filter((i) => i.kind === 'question'))
const insertIndex = () => {
  const i = items.value.findIndex((x) => x.id === selectedId.value)
  return selectedId.value == null || i < 0 ? items.value.length : i + 1
}
async function insertItem(item, matchKey) {
  const selected = items.value.find((x) => x.id === selectedId.value)
  item.section_id = selected?.section_id ?? null
  const at = insertIndex()
  const added = [withUid(item)]
  if (item.kind === 'question' && item.snapshot?.base?.page_break_after_answer) {
    added.push(withUid({ kind: 'page_break', question_id: null, section_id: item.section_id, payload: { auto_after_answer: true } }))
  }
  items.value.splice(at, 0, ...added)
  const saved = await saveItems(true)
  const savedItem = saved?.[at]
  if (savedItem) { selectedId.value = savedItem.id; bankSelectedId.value = item.question_id ?? null }
  await nextTick()
  document.querySelector('.block.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}
async function addQuestion(q) {
  const selected = items.value.find((item) => item.id === selectedId.value)
  if (!selected) {
    toast('Select an item in the preview first, then add the new question below it.', 'error')
    return
  }
  await insertItem({ kind: 'question', question_id: q.id, payload: {}, question: q, variations: q.variations.length, snapshot: { base: q, variations: q.variations } })
}
const addBlock = (kind) => insertItem({ kind, question_id: null, payload: kind === 'instructions' ? { text: 'Answer all questions.' } : {} })

async function addRandom() {
  try {
    const before = items.value.length
    const selected = items.value.find((item) => item.id === selectedId.value)
    items.value = (await api.post(`/exams/${id.value}/add-random`, { pool_id: poolId.value, category_id: catFilter.value || null, count: randomCount.value, section_id: selected?.section_id ?? null })).map(withUid)
    await refreshDoc()
    const n = items.value.length - before
    toast(n ? `Added ${n} random question${n === 1 ? '' : 's'}` : 'No unused questions left in this selection')
  } catch (e) { fail(e) }
}

// a question dragged from the bank onto the paper
async function onDropQuestion(qid, afterItemId, sectionId = null) {
  if (inExam.value.has(qid)) { toast('That question is already in this exam'); return }
  const q = bank.value.find((x) => x.id === qid)
  const at = afterItemId == null ? 0 : items.value.findIndex((x) => x.id === afterItemId) + 1
  const questionItem = { kind: 'question', question_id: qid, section_id: sectionId, payload: {}, question: q, variations: q?.variations.length ?? 0, snapshot: q ? { base: q, variations: q.variations } : null }
  const added = [withUid(questionItem)]
  if (q?.page_break_after_answer) added.push(withUid({ kind: 'page_break', question_id: null, section_id: sectionId, payload: { auto_after_answer: true } }))
  items.value.splice(at, 0, ...added)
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
    const q = items.value.find((i) => i.id === itemId)?.snapshot?.base || await api.get(`/questions/${block.base_id}`)
    if (sync !== selectionSync) return
    bankSelectedId.value = q.id
    if (!pools.value.some((p) => p.id === q.pool_id)) { bankSelectedId.value = null; return }
    syncingBank.value = true
    poolId.value = q.pool_id
    const sourcePool = await api.get(`/pools/${q.pool_id}`)
    catFilter.value = sourcePool.categories.some((c) => c.id === q.category_id) ? q.category_id : ''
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
  const existing = items.value.find((i) => i.kind === 'question' && i.question_id === q.id)
  if (existing) selectedId.value = existing.id
  nextTick(() => document.querySelector('.desk .block.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}
function onReorder(sectionId, ids) {
  const reorder = new Map(ids.map((itemId, i) => [itemId, i]))
  const inSection = items.value.filter((x) => (x.section_id ?? null) === (sectionId ?? null)).sort((a, b) => (reorder.get(a.id) ?? 0) - (reorder.get(b.id) ?? 0))
  let index = 0
  items.value = items.value.map((x) => (x.section_id ?? null) === (sectionId ?? null) ? inSection[index++] : x)
  saveItems(false)
}
async function onRemove(itemId) {
  items.value = items.value.filter((x) => x.id !== itemId)
  if (selectedId.value === itemId) { selectedId.value = null; bankSelectedId.value = null }
  await saveItems(true)
}
function clearSelection() { selectedId.value = null; bankSelectedId.value = null }
async function onMoveItem(itemId, sectionId, afterItemId) {
  const from = items.value.findIndex((item) => item.id === itemId)
  if (from < 0) return
  const [item] = items.value.splice(from, 1)
  item.section_id = sectionId ?? null
  let at = afterItemId == null ? -1 : items.value.findIndex((x) => x.id === afterItemId)
  if (at >= 0) at++
  else at = items.value.findIndex((x) => (x.section_id ?? null) === (sectionId ?? null))
  if (at < 0) at = items.value.length
  items.value.splice(at, 0, item)
  await saveItems(true)
}
async function shuffleQuestionChoices(itemId) {
  const item = items.value.find((i) => i.id === itemId)
  if (!item || item.kind !== 'question') return
  try {
    const q = item.snapshot?.base
    if (!['mcq', 'mcq_multi'].includes(q.type)) return
    item.payload = { ...item.payload, choice_order: shuffle(q.options.map((_, i) => i)) }
    await saveItems(true)
    bankSelectedId.value = item.question_id
  } catch (e) { fail(e) }
}
async function shuffleExamQuestions() {
  const sectionIds = [...new Set(items.value.map((item) => item.section_id ?? null))]
  for (const sectionId of sectionIds) {
    const slots = items.value.map((item, i) => item.kind === 'question' && (item.section_id ?? null) === sectionId ? i : -1).filter((i) => i >= 0)
    const qs = shuffle(slots.map((i) => items.value[i]))
    slots.forEach((slot, i) => { items.value[slot] = qs[i] })
  }
  await saveItems(false)
  await refreshDoc()
}
async function shuffleAllChoices() {
  try {
    const updates = await Promise.all(items.value.filter((i) => i.kind === 'question').map(async (item) => {
      const q = item.snapshot?.base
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
async function onEdit(itemId, qid) {
  try {
    const item = items.value.find((x) => x.id === itemId)
    const q = item?.snapshot?.base?.id === qid ? item.snapshot.base : item?.snapshot?.variations?.find((v) => v.id === qid)
    if (!q) return toast('This question copy is missing. Refresh it from the pool to continue.', 'error')
    editingItemId.value = itemId
    editingLocal.value = true
    editingCategories.value = []
    editing.value = q
  } catch (e) { fail(e) }
}
async function onEditSource(qid) {
  try {
    const q = await api.get(`/questions/${qid}`)
    editingItemId.value = null; editingLocal.value = false
    editingCategories.value = (await api.get(`/pools/${q.pool_id}`)).categories
    editing.value = q
  } catch (e) { fail(e) }
}
async function questionSaved(saved) {
  if (editingLocal.value && editingItemId.value != null) {
    const item = items.value.find((x) => x.id === editingItemId.value)
    if (item?.snapshot) {
      if (item.snapshot.base.id === saved.id) item.snapshot.base = saved
      else item.snapshot.variations = item.snapshot.variations.map((v) => v.id === saved.id ? saved : v)
    }
    if (item?.snapshot?.base?.id === saved.id) {
      const index = items.value.indexOf(item)
      const next = items.value[index + 1]
      const hasAutoBreak = next?.kind === 'page_break' && next.payload?.auto_after_answer
      if (saved.page_break_after_answer && !hasAutoBreak) {
        items.value.splice(index + 1, 0, withUid({ kind: 'page_break', question_id: null, section_id: item.section_id ?? null, payload: { auto_after_answer: true } }))
      } else if (!saved.page_break_after_answer && hasAutoBreak) items.value.splice(index + 1, 1)
    }
    editing.value = null; editingItemId.value = null; editingLocal.value = false
    await saveItems(true)
    toast('Exam copy updated')
    return
  }
  editing.value = null
  await Promise.all([loadBank(), refreshDoc()])
  const data = await api.get(`/exams/${id.value}`)
  items.value = data.items.map(withUid)
  toast('Question updated')
}
async function refreshSource(itemId) {
  const ok = await confirmDialog({ title: 'Refresh from pool?', message: 'This replaces the saved question and its variations with the current pool versions. Generated forms will need to be regenerated.' , confirm: 'Refresh copy' })
  if (!ok) return
  try {
    items.value = (await api.post(`/exams/${id.value}/items/${itemId}/refresh-source`, {})).map(withUid)
    await refreshDoc()
    formsStale.value = true
    toast('Exam copy refreshed from pool')
  } catch (e) { fail(e) }
}
async function saveSections() {
  try {
    await api.put(`/exams/${id.value}`, { title: exam.value.title, front_matter: exam.value.front_matter, settings: exam.value.settings, sections: sections.value })
    const data = await api.get(`/exams/${id.value}`)
    formsStale.value = data.forms_stale
    await refreshDoc()
    return true
  } catch (e) { fail(e); return false }
}
function openAddPart() {
  newPartTitle.value = `Part ${sections.value.length + 1}`
  newPartInstructions.value = ''
  newPartOpen.value = true
}
async function addSection() {
  const title = newPartTitle.value.trim()
  if (!title) return toast('Enter a title for this part.', 'error')
  const part = { id: `section-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title }
  sections.value.push(part)
  if (!(await saveSections())) {
    sections.value = sections.value.filter((section) => section.id !== part.id)
    return
  }
  const item = withUid({ kind: 'instructions', question_id: null, section_id: part.id, payload: { text: newPartInstructions.value.trim() } })
  items.value.push(item)
  const saved = await saveItems(true)
  if (!saved) return
  const added = saved?.find((row) => row.kind === 'instructions' && row.section_id === part.id)
  if (added) selectedId.value = added.id
  newPartOpen.value = false
}
async function moveSection(sectionId, delta) {
  const from = sections.value.findIndex((s) => s.id === sectionId), to = from + delta
  if (from < 0 || to < 0 || to >= sections.value.length) return
  const [section] = sections.value.splice(from, 1); sections.value.splice(to, 0, section)
  await saveSections()
}
async function deleteSection(sectionId) {
  const section = sections.value.find((s) => s.id === sectionId)
  if (!section || !(await confirmDialog({ title: `Delete “${section.title}”?`, message: 'Questions and instructions in this part will stay in the exam as unassigned content.', confirm: 'Delete part' }))) return
  sections.value = sections.value.filter((s) => s.id !== sectionId)
  items.value.forEach((item) => { if (item.section_id === sectionId) item.section_id = null })
  await saveSections()
  await saveItems(true)
}

// forms
async function generate() {
  if (versions.value.length && !(await confirmDialog({
    title: 'Replace generated forms?',
    message: `This will replace the current ${versions.value.length} forms with the new settings.`,
    confirm: 'Regenerate forms',
  }))) return
  try {
    const r = await api.post(`/exams/${id.value}/versions/generate`, { count: formCount.value, shuffle_questions: formShuffleQuestions.value, shuffle_options: formShuffleOptions.value })
    versions.value = r.versions
    formsStale.value = false
    exam.value.settings.shuffle_questions = formShuffleQuestions.value
    exam.value.settings.shuffle_options = formShuffleOptions.value
    versionId.value = r.versions[0]?.id ?? ''
    formsOpen.value = false
    toast(r.slots_without_enough_variations
      ? `${r.versions.length} forms created. ${r.slots_without_enough_variations} questions have too few variations, so some forms repeat them.`
      : `${r.versions.length} forms created`)
  } catch (e) { fail(e) }
}
function openForms() { setupOpen.value = false; formsOpen.value = true }
function previewForm(formId) { versionId.value = formId; formsOpen.value = false }
async function clearForms() {
  if (!(await confirmDialog({ title: 'Delete all forms?', message: 'The exam itself is not changed.' }))) return
  await api.del(`/exams/${id.value}/versions`)
  versions.value = []; versionId.value = ''; formsOpen.value = false
}
async function deleteExam() {
  if (!(await confirmDialog({ title: `Delete “${exam.value.title}”?`, message: 'The exam and its generated forms will be deleted. Questions in your pools are not affected.', confirm: 'Delete exam' }))) return
  try { await api.del(`/exams/${id.value}`); await refreshLibrary(); router.push('/') } catch (e) { fail(e) }
}
const formPrintHref = (formId, key) => `#/print/${id.value}?auto=1&key=${key}&version=${formId}`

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
      <span v-if="formsStale && versions.length" class="badge warn" title="Generated forms no longer match the current exam">Forms need regeneration</span>
      <span class="grow"></span>
      <Menu>
        <template #trigger="{ toggle }"><button class="btn sm" @click="toggle"><Icon name="shuffle" :size="14" /> Shuffle <Icon name="down" :size="12" /></button></template>
        <button class="menu-item" @click="shuffleExamQuestions"><Icon name="shuffle" /><span>Shuffle questions<small>Reorders the questions in every form</small></span></button>
        <button class="menu-item" @click="shuffleAllChoices"><Icon name="shuffle" /><span>Shuffle choices<small>Randomizes choice order for every form</small></span></button>
      </Menu>
      <label v-if="versions.length" class="form-preview-select"><span>Preview</span><select v-model="versionId"><option value="">Base exam</option><option v-for="form in versions" :key="form.id" :value="form.id">Form {{ form.label }}</option></select></label>
      <button class="btn sm" @click="openForms"><Icon name="layers" :size="14" /> Forms{{ versions.length ? ` · ${versions.length}` : '' }}</button>
      <Segmented v-model="view" :options="[{ value: 'student', label: 'Student copy' }, { value: 'key', label: 'Answer key' }]" small />
      <button class="btn" @click="setupOpen = true"><Icon name="sliders" /> Setup</button>
      <button class="btn" style="color:var(--red)" @click="deleteExam"><Icon name="trash" /> Delete exam</button>
      <Menu>
        <template #trigger="{ toggle }"><button class="btn primary" @click="toggle"><Icon name="upload" /> Export <Icon name="down" :size="14" /></button></template>
        <div class="menu-head">{{ formName ? `Form ${formName}` : 'Base exam' }}</div>
        <a class="menu-item" :href="printHref(0)" target="_blank"><Icon name="printer" /><span>Print or save as PDF<small>Student copy</small></span></a>
        <a class="menu-item" :href="printHref(1)" target="_blank"><Icon name="printer" /><span>Print or save as PDF<small>Answer key</small></span></a>
        <button class="menu-item" @click="downloadMd(0)"><Icon name="file" /><span>Markdown<small>Student copy</small></span></button>
        <button class="menu-item" @click="downloadMd(1)"><Icon name="file" /><span>Markdown<small>Answer key</small></span></button>
        <div class="menu-sep"></div>
        <button class="menu-item" @click="downloadZip"><Icon name="upload" /><span>All forms as Markdown<small>.zip with images, student copies and keys</small></span></button>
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
                <div class="grow" @dblclick.stop="onEditSource(q.id)">
                  <div class="clamp" v-html="rowPreview(q.body_md)"></div>
                  <div class="row" style="margin-top:4px;gap:6px">
                    <span class="badge" :class="`t-${q.type}`">{{ TYPE_LABEL[q.type] }}</span>
                    <span class="badge plain">{{ +q.points }} pt</span>
                    <span v-if="q.variations.length" class="badge blue">{{ q.variations.length }} var.</span>
                  </div>
                </div>
                <button v-if="!inExam.has(q.id)" class="btn sm icon" title="Add below the selected question" aria-label="Add question below selected question" @click.stop="addQuestion(q)"><Icon name="plus" :size="14" /></button>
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
          @select="onSelect" @drop-question="onDropQuestion" @move-item="onMoveItem" @reorder="onReorder" @remove="onRemove" @edit="onEdit" @refresh-source="refreshSource" @move-section="moveSection" @delete-section="deleteSection" @shuffle-choices="shuffleQuestionChoices" @instructions="onInstructions" @open-setup="setupOpen = true" />
      </section>
      <div class="dock no-print">
        <button class="btn sm" @click="openAddPart"><Icon name="layers" :size="14" /> Add part</button>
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
        <div class="drawer-body setup-layout">
          <nav class="setup-nav" aria-label="Exam setup sections">
            <button v-for="section in setupSections" :key="section.id" class="setup-nav-item" :class="{ active: activeSetupSection === section.id }" @click="activeSetupSection = section.id">
              <Icon :name="section.icon" :size="16" /><span>{{ section.label }}</span><Icon name="right" :size="13" class="setup-nav-arrow" />
            </button>
          </nav>
          <div class="setup-content">
            <section v-if="activeSetupSection === 'front'" class="setup-section">
              <div class="setup-section-head"><h2>Front page</h2><p class="muted">Details shown on the exam cover.</p></div>
              <div class="grid2">
                <label class="field"><span>Course code</span><input type="text" v-model="exam.front_matter.course_code" placeholder="COSC 2006" /></label>
                <label class="field"><span>Course name</span><input type="text" v-model="exam.front_matter.course_name" placeholder="Data Structures I" /></label>
                <label class="field"><span>Term</span><input type="text" v-model="exam.front_matter.term" placeholder="Fall 2026" /></label>
                <label class="field"><span>Date</span><input type="text" v-model="exam.front_matter.date" placeholder="December 12, 2026" /></label>
                <label class="field"><span>Duration</span><input type="text" v-model="exam.front_matter.duration" placeholder="2 hours" /></label>
                <label class="field"><span>Instructor</span><input type="text" v-model="exam.front_matter.instructor" /></label>
                <label class="field"><span>Total marks</span><input type="text" v-model="exam.front_matter.total_marks" :placeholder="`Auto (${doc?.total_points ?? 0})`" /></label>
                <div class="field"><span>Logo</span><div class="row">
                  <label class="btn sm"><Icon name="image" :size="14" /> {{ exam.front_matter.logo_asset ? 'Replace' : 'Choose image' }}<input type="file" accept="image/*" hidden @change="onLogo" /></label>
                  <button v-if="exam.front_matter.logo_asset" class="btn quiet sm" @click="exam.front_matter.logo_asset = null">Remove</button>
                </div></div>
              </div>
              <label class="field setup-field-gap"><span>Front page instructions (Markdown)</span><textarea v-model="exam.front_matter.instructions_md" rows="5" placeholder="e.g. No calculators. Answer all questions in the space provided."></textarea></label>
            </section>

            <section v-else-if="activeSetupSection === 'layout'" class="setup-section">
              <div class="setup-section-head"><h2>Page layout</h2><p class="muted">Control the printed page structure.</p></div>
              <label class="check setup-margin-sync"><input type="checkbox" v-model="exam.settings.margins_synced" @change="onMarginsSyncChange" /> Use the same margin on all sides</label>
              <div class="grid2">
                <label v-if="exam.settings.margins_synced" class="field"><span>All margins (inches)</span><input type="number" min="0.25" max="1.5" step="0.05" v-model.number="marginAll" @input="setAllMargins" /></label>
                <template v-else>
                  <label class="field"><span>Top margin (inches)</span><input type="number" min="0.25" max="1.5" step="0.05" v-model.number="exam.settings.page_margin_top" /></label>
                  <label class="field"><span>Right margin (inches)</span><input type="number" min="0.25" max="1.5" step="0.05" v-model.number="exam.settings.page_margin_right" /></label>
                  <label class="field"><span>Bottom margin (inches)</span><input type="number" min="0.25" max="1.5" step="0.05" v-model.number="exam.settings.page_margin_bottom" /></label>
                  <label class="field"><span>Left margin (inches)</span><input type="number" min="0.25" max="1.5" step="0.05" v-model.number="exam.settings.page_margin_left" /></label>
                </template>
                <label class="field"><span>Paper size</span><select v-model="exam.settings.page_size"><option>Letter</option><option>A4</option></select></label>
              </div>
              <div class="setup-controls">
                <label class="check"><input type="checkbox" v-model="exam.settings.front_page_separate" /> Put the front page on its own page</label>
                <label class="check"><input type="checkbox" v-model="exam.settings.page_numbers" /> Add page numbers when printing</label>
              </div>
            </section>

            <section v-else-if="activeSetupSection === 'students'" class="setup-section">
              <div class="setup-section-head"><h2>Students & marks</h2><p class="muted">Set the student fields and mark details printed with questions.</p></div>
              <div class="setup-controls">
                <label class="check"><input type="checkbox" v-model="exam.settings.student_fields" /> Name and student ID lines</label>
                <label class="check"><input type="checkbox" v-model="exam.settings.show_points" /> Show marks next to each question</label>
              </div>
              <label class="field setup-field-gap"><span>Essay answer lines</span><input type="number" min="1" max="40" v-model.number="exam.settings.essay_lines" /></label>
            </section>

            <section v-else-if="activeSetupSection === 'forms'" class="setup-section">
              <div class="setup-section-head"><h2>Forms</h2><p class="muted">Create, preview, and print alternate exam forms.</p></div>
              <button class="btn primary" @click="openForms"><Icon name="layers" /> Open Forms</button>
            </section>

            <section v-else class="setup-section">
              <div class="setup-section-head setup-section-actions"><div><h2>Appearance</h2><p class="muted">Customize question typography and labels.</p></div><button class="btn sm" @click="resetAppearance">Reset defaults</button></div>
              <div class="setup-group">
                <h3>Question text</h3>
                <div class="grid2">
                  <label class="field"><span>Font</span><select v-model="exam.settings.question_font_family"><option value="serif">Serif</option><option value="sans">Sans serif</option></select></label>
                  <label class="field"><span>Text size · {{ exam.settings.question_font_size }} pt</span><input type="range" min="9" max="16" step="0.5" v-model.number="exam.settings.question_font_size" /></label>
                  <label class="field"><span>Line spacing</span><select v-model.number="exam.settings.question_line_spacing"><option :value="1.2">Compact</option><option :value="1.35">Tight</option><option :value="1.5">Standard</option><option :value="1.75">Open</option><option :value="2">Double</option></select></label>
                  <label class="field"><span>Space between questions</span><select v-model.number="exam.settings.question_spacing"><option :value="0.6">Compact</option><option :value="0.9">Tight</option><option :value="1.1">Standard</option><option :value="1.5">Open</option><option :value="2">Extra open</option></select></label>
                </div>
              </div>
              <div class="setup-group">
                <h3>Numbering and choices</h3>
                <div class="grid2">
                  <label class="field"><span>Question number style</span><select v-model="exam.settings.question_number_style"><option value="period">1.</option><option value="paren">1)</option><option value="wrapped">(1)</option></select></label>
                  <label class="field"><span>Question prefix</span><input type="text" maxlength="12" v-model="exam.settings.question_prefix" placeholder="None, or Q for Q1." /></label>
                  <label class="field"><span>Choice labels</span><select v-model="exam.settings.option_label_style"><option value="upper">A.</option><option value="lower">a.</option><option value="number">1.</option><option value="paren">(A)</option></select></label>
                  <label class="field"><span>Code block background</span><div class="color-field"><input type="color" v-model="exam.settings.code_background" /><code>{{ exam.settings.code_background }}</code></div></label>
                </div>
              </div>
              <div class="setup-group appearance-preview-group">
                <h3>Two-question spacing preview</h3>
                <div class="paper flat appearance-preview" :style="appearanceVars(exam.settings)">
                  <QuestionBlock v-for="q in appearancePreviewQuestions" :key="q.preview_key" :q="q" :number="q.number" :show-points="exam.settings.show_points" :essay-lines="exam.settings.essay_lines" :settings="exam.settings" />
                </div>
              </div>
            </section>
          </div>
        </div>
      </aside>
    </div>

    <!-- create part dialog -->
    <div v-if="newPartOpen" class="scrim center" @mousedown.self="newPartOpen = false" @keydown.esc="newPartOpen = false">
      <form class="dialog" role="dialog" aria-modal="true" aria-labelledby="part-dialog-title" @submit.prevent="addSection">
        <h2 id="part-dialog-title">Add new part</h2>
        <p class="muted">Give this part a title and optional instructions.</p>
        <label class="field"><span>Part title</span><input v-model="newPartTitle" autofocus maxlength="120" placeholder="e.g. Part I — Short answer" /></label>
        <label class="field part-instructions-field"><span>Instructions</span><textarea v-model="newPartInstructions" rows="4" placeholder="Instructions for this part"></textarea></label>
        <div class="dialog-actions">
          <button type="button" class="btn" @click="newPartOpen = false">Cancel</button>
          <button type="submit" class="btn primary">Add part</button>
        </div>
      </form>
    </div>

    <!-- forms dialog -->
    <div v-if="formsOpen" class="scrim center" @mousedown.self="formsOpen = false" @keydown.esc="formsOpen = false">
      <div class="dialog wide" role="dialog" aria-modal="true">
        <h2>Forms</h2>
        <p class="muted">Form A keeps your authored order. Later forms can shuffle questions and choices while rotating available question variations.</p>
        <p v-if="formsStale && versions.length" class="badge warn form-stale-message">These forms are out of date. Regenerate to apply your latest exam changes.</p>
        <div class="form-create-options">
          <label class="field" style="width:180px"><span>Number of forms</span>
          <select v-model.number="formCount"><option v-for="n in 7" :key="n" :value="n + 1">{{ n + 1 }} forms</option></select></label>
          <label class="check"><input type="checkbox" v-model="formShuffleQuestions" /> Shuffle question order</label>
          <label class="check"><input type="checkbox" v-model="formShuffleOptions" /> Shuffle answer choices</label>
        </div>
        <p v-if="versions.length" class="hint">Regenerating replaces the current {{ versions.length }} forms.</p>
        <p v-if="!questionItems.length" class="err">Add questions to the exam before creating forms.</p>
        <div v-if="versions.length" class="form-list">
          <div v-for="form in versions" :key="form.id" class="form-row">
            <div class="form-row-title"><strong>Form {{ form.label }}</strong><span v-if="versionId === form.id" class="badge blue">Previewing</span></div>
            <span class="grow"></span>
            <button class="btn sm" @click="previewForm(form.id)">Preview</button>
            <a class="btn sm" :href="formPrintHref(form.id, 0)" target="_blank">Print</a>
            <a class="btn sm" :href="formPrintHref(form.id, 1)" target="_blank">Answer key</a>
          </div>
        </div>
        <div class="dialog-actions">
          <button v-if="versions.length" class="btn quiet" style="color:var(--red);margin-right:auto" @click="clearForms">Delete forms</button>
          <button class="btn" @click="formsOpen = false">Close</button>
          <button class="btn primary" :disabled="!questionItems.length" @click="generate">{{ versions.length ? 'Regenerate forms' : 'Generate forms' }}</button>
        </div>
      </div>
    </div>

    <QuestionEditor v-if="editing" :key="`${editingItemId}-${editing.id}`" :draft="editing" :categories="editingCategories" :local="editingLocal" @saved="questionSaved" @cancel="editing = null; editingItemId = null; editingLocal = false" />
  </div>
  <div v-else class="page"><p v-if="loadError" class="err">{{ loadError }}</p><p v-else class="muted">Loading…</p></div>
</template>
