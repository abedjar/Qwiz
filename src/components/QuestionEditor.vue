<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import draggable from 'vuedraggable'
import { api } from '../api'
import Icon from './Icon.vue'
import Segmented from './Segmented.vue'
import QuestionBlock from './QuestionBlock.vue'
import { parseMarkdownImport } from '../logic'
import { toast } from '../ui'

const props = defineProps({ draft: Object, categories: Array, local: Boolean })
const emit = defineEmits(['saved', 'cancel'])

const TYPES = [
  { value: 'mcq', label: 'Single choice' }, { value: 'mcq_multi', label: 'Multiple choice' },
  { value: 'tf', label: 'True / false' }, { value: 'fill_blank', label: 'Fill in blank' }, { value: 'essay', label: 'Essay' },
]
let k = 0
const mk = (text = '', correct = false) => ({ k: ++k, text, correct })
const d = props.draft
const isNew = !d.id

const f = reactive({ id: d.id, parent_id: d.parent_id, pool_id: d.pool_id, category_id: d.category_id, type: d.type, body_md: d.body_md, points: d.points })
const tagsText = ref((d.tags || []).join(', '))
const opts = ref(
  d.type === 'mcq' ? d.options.map((t, i) => mk(t, d.answer === i))
  : d.type === 'mcq_multi' ? d.options.map((t, i) => mk(t, (d.answer || []).includes(i)))
  : [mk(), mk(), mk(), mk()])
const tfAnswer = ref(d.type === 'tf' ? !!d.answer : true)
const blanks = ref(d.type === 'fill_blank' && d.answer?.length ? d.answer.map((t) => mk(t)) : [mk()])
const essayAnswer = ref(d.type === 'essay' ? d.answer || '' : '')
const showSelectAllHint = ref(d.show_select_all_hint !== false)
const answerLines = ref(Math.min(40, Math.max(1, Number(d.answer_lines) || 8)))
const answerSpace = ref(d.answer_space === 'blank' ? 'blank' : 'lines')
const pageBreakAfterAnswer = ref(!!d.page_break_after_answer)
const error = ref('')
const saving = ref(false)
const bodyEl = ref(null)
const isVariation = computed(() => !!f.parent_id)
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const blankCount = computed(() => (String(f.body_md || '').match(/_{4,}/g) || []).length)
const acceptedAnswerCount = computed(() => blanks.value.filter((answer) => answer.text.trim()).length)
const blankCountMismatch = computed(() => f.type === 'fill_blank' && blankCount.value !== acceptedAnswerCount.value)

watch(answerSpace, (mode) => { if (mode !== 'lines') pageBreakAfterAnswer.value = false })

watch(() => f.type, (t) => {
  while (opts.value.length < 2) opts.value.push(mk())
  if (t === 'mcq') { let seen = false; opts.value.forEach((o) => { if (o.correct && seen) o.correct = false; seen ||= o.correct }) }
})
const toggleCorrect = (o) => {
  if (f.type === 'mcq') opts.value.forEach((x) => (x.correct = x === o && !o.correct ? true : false))
  else o.correct = !o.correct
}

function payload() {
  const p = { pool_id: f.pool_id, category_id: f.category_id, parent_id: f.parent_id, type: f.type, body_md: f.body_md,
    points: Number(f.points) || 0, tags: tagsText.value.split(',').map((s) => s.trim()).filter(Boolean), options: [], answer: null }
  if (f.type === 'mcq' || f.type === 'mcq_multi') {
    p.options = opts.value.map((o) => o.text)
    const idx = opts.value.flatMap((o, i) => (o.correct ? [i] : []))
    p.answer = f.type === 'mcq' ? (idx.length ? idx[0] : -1) : idx
  } else if (f.type === 'tf') p.answer = tfAnswer.value
  else if (f.type === 'fill_blank') p.answer = blanks.value.map((b) => b.text)
  else {
    p.answer = essayAnswer.value
    p.answer_lines = Math.min(40, Math.max(1, Number(answerLines.value) || 8))
    p.answer_space = answerSpace.value
    p.page_break_after_answer = pageBreakAfterAnswer.value
  }
  if (f.type === 'mcq_multi') p.show_select_all_hint = showSelectAllHint.value
  return p
}
const preview = computed(() => { const p = payload(); return { ...p, options: p.options.map((o) => o.trim() ? o : '*(empty option)*') } })

function parseQuestionText() {
  error.value = ''
  try {
    const source = normalizeEscapedOptionMarkers(f.body_md)
    const parsed = parseMarkdownImport(source)
    if (parsed.length !== 1) throw new Error(parsed.length ? 'Paste one question at a time to parse it.' : 'Could not find a question in the pasted text.')
    const q = parsed[0]
    if (!q.options?.length || q.options.some((option) => /^\s*(?:\([A-Za-z]\)|[A-Za-z][.)])\s/.test(option))) Object.assign(q, extractLabeledOptions(source, q))
    if (!TYPES.some((type) => type.value === q.type)) throw new Error(`Unsupported question type: ${q.type}`)
    f.type = q.type
    f.body_md = q.body_md
    f.points = Number(q.points) || 1
    tagsText.value = (q.tags || []).join(', ')
    if (['mcq', 'mcq_multi'].includes(q.type)) {
      const correct = q.type === 'mcq' ? [q.answer] : (q.answer || [])
      opts.value = (q.options || []).map((text, index) => mk(text, correct.includes(index)))
    } else if (q.type === 'tf') tfAnswer.value = !!q.answer
    else if (q.type === 'fill_blank') {
      const answers = Array.isArray(q.answer) ? q.answer : String(q.answer || '').split('|').map((answer) => answer.trim()).filter(Boolean)
      blanks.value = answers.map((answer) => mk(answer))
    } else essayAnswer.value = q.answer || ''
    if (q.type === 'mcq_multi') showSelectAllHint.value = q.show_select_all_hint !== false
    toast('Question parsed')
  } catch (e) { error.value = e.message }
}

function normalizeEscapedOptionMarkers(source) {
  return String(source || '').split(/\r?\n/).map((line) => {
    // AI tools sometimes escape Markdown punctuation in copied output. Normalize
    // only choice lines so LaTeX and code in the question body stay untouched.
    const markdownChoice = /^\s*\\?-\s*\\?\[\s*[xX ]\s*\\?\]/.test(line)
    const labeledChoice = /^\s*\\?(?:\([A-Za-z0-9]+\\?\)|[A-Za-z0-9]+\\?[.)])\s/.test(line)
    if (!markdownChoice && !labeledChoice) return line
    return line.replace(/\\([\-\[\]().])/g, '$1')
  }).join('\n')
}

function extractLabeledOptions(source, parsedQuestion) {
  const lines = String(source || '').split(/\r?\n/)
  const optionPattern = /^\s*(?:[-*]\s*)?(?:\[\s*([xX ])\s*\]\s*)?(?:\(([A-Za-z]|\d+)\)|([A-Za-z]|\d+)[.)])\s+(.+?)\s*$/
  const answerPattern = /^\s*(?:correct\s+)?answer\s*:\s*(.+)$/i
  const start = lines.findIndex((line) => optionPattern.test(line))
  if (start < 0) return parsedQuestion
  const options = []
  const markedCorrect = []
  let answerText = ''
  for (const line of lines.slice(start)) {
    const match = optionPattern.exec(line)
    if (match) {
      const label = match[2] || match[3]
      options.push({ label: String(label).toUpperCase(), text: match[4] })
      if ((match[1] || '').toLowerCase() === 'x') markedCorrect.push(options.length - 1)
      continue
    }
    const answer = answerPattern.exec(line)
    if (answer) { answerText = answer[1]; break }
    if (options.length && line.trim() && /^(?:explanation|rationale)\s*:/i.test(line.trim())) break
  }
  if (options.length < 2) return parsedQuestion

  const tokens = answerText.split(/\s*(?:,|\band\b|\|)\s*/i).map((value) => value.trim().replace(/[.)]$/, '')).filter(Boolean)
  const answerIndexes = tokens.map((token) => {
    const upper = token.toUpperCase()
    const byLabel = options.findIndex((option) => option.label === upper)
    if (byLabel >= 0) return byLabel
    const numeric = Number(token)
    if (Number.isInteger(numeric) && numeric >= 1 && numeric <= options.length) return numeric - 1
    return options.findIndex((option) => option.text.toLowerCase() === token.toLowerCase())
  }).filter((index) => index >= 0)
  const correct = markedCorrect.length ? markedCorrect : [...new Set(answerIndexes)]
  const declaredType = /^\s*type\s*:\s*(.+)$/im.exec(source)?.[1]?.trim().toLowerCase().replace(/-/g, '_')
  const type = ['mcq', 'mcq_multi'].includes(declaredType) ? declaredType
    : correct.length > 1 ? 'mcq_multi' : ['mcq', 'mcq_multi'].includes(parsedQuestion.type) ? parsedQuestion.type : 'mcq'
  const stem = lines.slice(0, start).filter((line) => !/^\s*(?:type|points|tags|category)\s*:/i.test(line))
  if (stem.length && /^\s*question\s*:\s*/i.test(stem[0])) stem[0] = stem[0].replace(/^\s*question\s*:\s*/i, '')
  return {
    ...parsedQuestion,
    type,
    body_md: stem.join('\n').trim(),
    options: options.map((option) => option.text),
    answer: type === 'mcq' ? (correct[0] ?? null) : correct,
  }
}

function variationPrompt(question) {
  const lines = [`type: ${question.type}`, `points: ${question.points ?? 1}`]
  if (question.tags?.length) lines.push(`tags: ${question.tags.join(', ')}`)
  lines.push('', question.body_md || '')
  if (question.type === 'mcq' || question.type === 'mcq_multi') {
    const correct = question.type === 'mcq' ? [question.answer] : (question.answer || [])
    question.options.forEach((option, index) => lines.push(`- [${correct.includes(index) ? 'x' : ' '}] ${option}`))
  } else if (question.type === 'tf') lines.push('', `Answer: ${question.answer ? 'True' : 'False'}`)
  else if (question.type === 'fill_blank') lines.push('', `Answer: ${(question.answer || []).join(' | ')}`)
  else lines.push('', `Answer: ${question.answer || ''}`)
  return [
    `Create exactly one new variation of the question below. Keep the same question type, learning objective, difficulty, and point value, but change the scenario, wording, or values enough to make it a distinct question. For fill-in-the-blank, include exactly one accepted answer per blank. For multiple choice, keep the same number of options and mark the correct option(s).`,
    `Output exactly one question in this format in plaintext. Do not include an introduction, explanation, code fences, or any text outside the format. Start with type: and points: lines, then the question body. For multiple-choice questions, put each option on its own line as A) option text, B) option text, and so on. Put the correct choice letter or letters on an Answer: line (for example, Answer: B or Answer: A, C). For other question types, put the correct answer on an Answer: line. Do not add escape characters before punctuation or formatting. Preserve any backslashes that are part of the original question's LaTeX or code.`,
    'output in copyable textfile pane.',
    'Original question (including the correct answer):',
    lines.join('\n'),
  ].join('\n\n')
}
async function copyVariationPrompt() {
  const prompt = variationPrompt(d)
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(prompt)
    else {
      const field = document.createElement('textarea')
      field.value = prompt; field.style.position = 'fixed'; field.style.opacity = '0'
      document.body.appendChild(field); field.select()
      const copied = document.execCommand('copy')
      field.remove()
      if (!copied) throw new Error('Clipboard access is unavailable.')
    }
    toast('Variation prompt copied. Paste it into your AI tool.')
  } catch (e) { error.value = `Could not copy the prompt: ${e.message}` }
}

async function save(another = false) {
  error.value = ''
  if (blankCountMismatch.value) {
    error.value = `This question has ${blankCount.value} blank${blankCount.value === 1 ? '' : 's'} but ${acceptedAnswerCount.value} accepted answer${acceptedAnswerCount.value === 1 ? '' : 's'}. Add or remove answers so the counts match.`
    return
  }
  saving.value = true
  try {
    const body = payload()
    const saved = props.local ? { ...body, id: f.id, parent_id: f.parent_id, pool_id: f.pool_id, category_id: f.category_id }
      : f.id ? await api.put(`/questions/${f.id}`, body) : await api.post('/questions', body)
    emit('saved', saved, another)
  } catch (e) { error.value = e.message } finally { saving.value = false }
}

function insert(text, cursorBack = 0) {
  const ta = bodyEl.value, s = ta.selectionStart, e = ta.selectionEnd
  f.body_md = f.body_md.slice(0, s) + text + f.body_md.slice(e)
  nextTick(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = s + text.length - cursorBack })
}
async function uploadImage(file) {
  try {
    const fd = new FormData(); fd.append('file', file)
    const a = await api.post('/assets', fd)
    insert(`![${file.name || 'image'}](asset:${a.id})`)
  } catch (e) { error.value = e.message }
}
const onImage = (ev) => { const file = ev.target.files[0]; if (file) uploadImage(file); ev.target.value = '' }
function onPaste(ev) {
  const file = [...(ev.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'))
  if (file) { ev.preventDefault(); uploadImage(file) }
}
function optKey(ev, i) {
  if (ev.key !== 'Enter') return
  ev.preventDefault()
  opts.value.splice(i + 1, 0, mk())
  nextTick(() => document.querySelectorAll('.opt-input')[i + 1]?.focus())
}
const onKey = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(false) }
  if (e.key === 'Escape' && !e.defaultPrevented) emit('cancel')
}
onMounted(() => { document.addEventListener('keydown', onKey); nextTick(() => bodyEl.value?.focus()) })
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="scrim right" @mousedown.self="emit('cancel')">
    <section class="panel" role="dialog" aria-modal="true">
      <header>
        <h2>{{ f.id ? 'Edit question' : isVariation ? 'New variation' : 'New question' }}</h2>
        <span v-if="local" class="badge blue">Editing this exam’s saved copy</span>
        <span v-else-if="isVariation" class="badge blue">Variation of a question in this pool</span>
        <span class="grow"></span>
        <Segmented v-model="f.type" :options="TYPES" />
        <button class="btn quiet icon" title="Close (Esc)" aria-label="Close" @click="emit('cancel')"><Icon name="x" /></button>
      </header>

      <div class="panel-body">
        <div class="panel-col">
          <div class="meta-grid" style="margin-bottom:16px">
            <label class="field"><span>Category</span>
              <select v-model="f.category_id" :disabled="isVariation || local"><option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
            <label class="field"><span>Marks</span><input type="number" v-model="f.points" min="0" step="0.5" /></label>
            <label class="field"><span>Tags</span><input type="text" v-model="tagsText" placeholder="hashing, midterm" /></label>
          </div>

          <div class="field"><span>Question</span></div>
          <div class="md-tools">
            <label class="btn sm" title="Insert image (or paste one)"><Icon name="image" :size="14" /> Image<input type="file" accept="image/*" hidden @change="onImage" /></label>
            <button type="button" class="btn sm" @click="insert('\n```python\n\n```\n', 5)"><Icon name="code" :size="14" /> Code</button>
            <button type="button" class="btn sm" @click="insert('$$', 1)"><Icon name="sigma" :size="14" /> Math</button>
            <button v-if="f.type === 'fill_blank'" type="button" class="btn sm" @click="insert('____')"><Icon name="blank" :size="14" /> Blank</button>
          </div>
          <textarea ref="bodyEl" v-model="f.body_md" class="code" rows="8" placeholder="Write in Markdown. Use $x^2$ for math and ``` for code." @paste="onPaste"></textarea>
          <div class="question-input-actions">
            <button type="button" class="btn sm" title="Parse one pasted question and extract its options and answer" @click="parseQuestionText"><Icon name="parse" :size="14" /> Parse</button>
            <button v-if="isNew && isVariation" type="button" class="btn sm" @click="copyVariationPrompt"><Icon name="ai" :size="14" /> Ask AI</button>
          </div>

          <div v-if="f.type === 'mcq' || f.type === 'mcq_multi'" style="margin-top:18px">
            <h3>Options</h3>
            <p class="hint">Click the circle to mark the correct {{ f.type === 'mcq' ? 'answer' : 'answers' }}. Press Enter for a new option; drag ⠿ to reorder.</p>
            <label v-if="f.type === 'mcq_multi'" class="check select-all-hint-check"><input type="checkbox" v-model="showSelectAllHint" /> Show “Select all that apply.”</label>
            <draggable v-model="opts" item-key="k" handle=".grip">
              <template #item="{ element: o, index }">
                <div class="opt">
                  <span class="grip"><Icon name="grip" /></span>
                  <button type="button" class="mark" :class="[o.correct ? 'on' : '', f.type === 'mcq' ? 'round' : 'square']" :title="o.correct ? 'Correct' : 'Mark as correct'" @click="toggleCorrect(o)"><Icon name="check" :size="14" /></button>
                  <span class="letter">{{ LETTERS[index] }}</span>
                  <input type="text" class="opt-input" v-model="o.text" @keydown="optKey($event, index)" />
                  <button type="button" class="btn quiet sm icon" :disabled="opts.length <= 2" title="Remove option" @click="opts.splice(index, 1)"><Icon name="x" :size="14" /></button>
                </div>
              </template>
            </draggable>
            <button type="button" class="btn sm" @click="opts.push(mk())"><Icon name="plus" :size="14" /> Add option</button>
          </div>

          <div v-else-if="f.type === 'tf'" style="margin-top:18px">
            <h3>Correct answer</h3>
            <Segmented v-model="tfAnswer" :options="[{ value: true, label: 'True' }, { value: false, label: 'False' }]" />
          </div>

          <div v-else-if="f.type === 'fill_blank'" style="margin-top:18px">
            <h3>Accepted answers</h3>
            <p class="hint">One answer per blank, in order.</p>
            <p v-if="blankCountMismatch" class="err blank-count-warning" role="status" aria-live="polite">{{ blankCount }} blank{{ blankCount === 1 ? '' : 's' }} in the question, {{ acceptedAnswerCount }} accepted answer{{ acceptedAnswerCount === 1 ? '' : 's' }}. Make the counts match before saving.</p>
            <div v-for="(b, i) in blanks" :key="b.k" class="opt">
              <span class="letter">{{ i + 1 }}</span><input type="text" v-model="b.text" />
              <button type="button" class="btn quiet sm icon" title="Remove accepted answer" @click="blanks.splice(i, 1)"><Icon name="x" :size="14" /></button>
            </div>
            <button type="button" class="btn sm" @click="blanks.push(mk())"><Icon name="plus" :size="14" /> Add answer</button>
          </div>

          <div v-else style="margin-top:18px">
            <h3>Answer space</h3>
            <div class="essay-space-controls">
              <label class="field"><span>Format</span><Segmented v-model="answerSpace" :options="[{ value: 'lines', label: 'Lines' }, { value: 'blank', label: 'Blank' }]" small /></label>
              <label class="field"><span>{{ answerSpace === 'lines' ? 'Number of lines' : 'Blank space (lines)' }}</span><input type="number" v-model.number="answerLines" min="1" max="40" step="1" /></label>
            </div>
            <label class="check essay-page-break"><input type="checkbox" v-model="pageBreakAfterAnswer" :disabled="answerSpace !== 'lines'" /> Add a page break after the lines</label>
            <label class="field essay-model-answer"><span>Model answer and marking notes (Markdown)</span>
              <textarea v-model="essayAnswer" class="code" rows="5"></textarea></label>
          </div>
        </div>

        <div class="panel-col preview">
          <p class="hint" style="color:#4a5468">Preview, with the answer marked in red</p>
          <div class="paper" style="min-height:0; padding:.35in .45in"><QuestionBlock :q="preview" show-key /></div>
        </div>
      </div>

      <footer>
        <span class="small muted">Ctrl/⌘ + Enter to save</span>
        <span class="grow"><span v-if="error" class="err" style="margin-left:12px">{{ error }}</span></span>
        <button class="btn" @click="emit('cancel')">Cancel</button>
        <button v-if="isNew && !isVariation" class="btn" :disabled="saving" @click="save(true)">Save and add another</button>
        <button class="btn primary" :disabled="saving" @click="save(false)">Save question</button>
      </footer>
    </section>
  </div>
</template>
