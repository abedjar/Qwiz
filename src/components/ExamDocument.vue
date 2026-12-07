<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import draggable from 'vuedraggable'
import QuestionBlock from './QuestionBlock.vue'
import Icon from './Icon.vue'
import { renderMd } from '../markdown'
import { assetUrl } from '../assets'
import { appearanceVars } from '../formatting'
import { partTitle } from '../logic'

const props = defineProps({
  doc: { type: Object, required: true },
  showKey: Boolean,
  editable: Boolean,
  selectedId: Number,
})
const emit = defineEmits(['select', 'remove', 'edit', 'shuffle-choices', 'reorder', 'instructions', 'open-setup', 'drop-question', 'move-item', 'move-section', 'delete-section', 'refresh-source'])

const fm = computed(() => props.doc.front_matter)
const st = computed(() => props.doc.settings)
const paperStyle = computed(() => appearanceVars(st.value))
const course = computed(() => [fm.value.course_code, fm.value.course_name].filter(Boolean).join(' — '))
const fmt = (n) => (Number.isInteger(+n) ? String(+n) : (+n).toFixed(2).replace(/\.?0+$/, ''))
const meta = computed(() =>
  [['Term', fm.value.term], ['Date', fm.value.date], ['Duration', fm.value.duration], ['Instructor', fm.value.instructor],
   ['Total marks', fm.value.total_marks || fmt(props.doc.total_points)]].filter((r) => r[1]))
const formTag = computed(() => (props.doc.version ? `Form ${props.doc.version}` : ''))

// A question dragged in from the bank arrives as a raw object (no item_id): remove it and tell the parent where it landed.
function onChange(e, part) {
  if (!e.added) return
  const at = e.added.newIndex
  const afterItemId = at > 0 ? part.blocks[at - 1]?.item_id ?? null : null
  if (e.added.element.item_id != null) emit('move-item', e.added.element.item_id, part.id, afterItemId)
  else {
    part.blocks = part.blocks.filter((b) => b.item_id !== undefined)
    emit('drop-question', e.added.element.id, afterItemId, part.id)
  }
}
function onEnd(e, part) {
  if (e.from !== e.to) return
  emit('reorder', part.id, part.blocks.map((b) => b.item_id))
}

// inline editing of instruction blocks
const editingId = ref(null)
const draft = ref('')
const taRef = ref(null)
async function startEdit(b) {
  if (!props.editable) return
  editingId.value = b.item_id
  draft.value = b.body_md
  await nextTick()
  const ta = taRef.value?.[0] ?? taRef.value
  ta?.focus()
}
function finishEdit(b) {
  if (editingId.value !== b.item_id) return
  editingId.value = null
  if (draft.value !== b.body_md) emit('instructions', b.item_id, draft.value)
}
const collapsedSections = ref(new Set())
function toggleCollapsed(sectionId) {
  const next = new Set(collapsedSections.value)
  next.has(sectionId) ? next.delete(sectionId) : next.add(sectionId)
  collapsedSections.value = next
}
</script>

<template>
  <article class="paper" :class="{ editable }" :style="paperStyle">
    <header class="front" @click="editable && emit('open-setup')">
      <span v-if="editable" class="edit-hint no-print">Edit details</span>
      <div class="front-top">
        <img v-if="fm.logo_asset" class="logo" :src="assetUrl(fm.logo_asset)" alt="" />
        <div>
          <div v-if="course" class="course">{{ course }}</div>
          <h1>{{ doc.exam.title }}</h1>
          <span v-if="formTag" class="formtag">{{ formTag }}</span>
          <span v-if="showKey" class="formtag key" :style="formTag ? 'margin-left:6px' : ''">Answer key</span>
        </div>
      </div>
      <dl class="meta"><div v-for="m in meta" :key="m[0]"><dt>{{ m[0] }}</dt><dd>{{ m[1] }}</dd></div></dl>
      <div v-if="st.student_fields && !showKey" class="student"><span>Name</span><span>Student ID</span></div>
      <div v-if="fm.instructions_md" class="front-instr md" v-html="renderMd(fm.instructions_md)"></div>
    </header>
    <div v-if="st.front_page_separate" class="page-break"><span>Page break</span></div>

    <section v-for="(part, partIndex) in (doc.parts || [{ id: null, blocks: doc.blocks }])" :key="part.id ?? 'unassigned'" class="exam-part">
      <header v-if="part.id" class="part-heading">
        <button v-if="editable" class="btn sm icon part-collapse" :aria-label="collapsedSections.has(part.id) ? 'Expand part' : 'Collapse part'" :title="collapsedSections.has(part.id) ? 'Expand part' : 'Collapse part'" @click="toggleCollapsed(part.id)"><Icon :name="collapsedSections.has(part.id) ? 'right' : 'down'" :size="14" /></button>
        <h2>{{ partTitle(part) }}</h2>
        <span class="part-count">{{ part.blocks.filter((b) => b.kind === 'question').length }} questions</span>
        <div v-if="editable" class="part-actions no-print">
          <button class="btn sm icon" title="Move part up" :disabled="partIndex === 0" @click="emit('move-section', part.id, -1)"><Icon name="up" :size="14" /></button>
          <button class="btn sm icon" title="Move part down" :disabled="partIndex === (doc.parts || []).length - 1" @click="emit('move-section', part.id, 1)"><Icon name="down" :size="14" /></button>
          <button class="btn sm icon" title="Delete part" @click="emit('delete-section', part.id)"><Icon name="trash" :size="14" /></button>
        </div>
      </header>
      <draggable v-show="!part.id || !collapsedSections.has(part.id)" :list="part.blocks" item-key="item_id" handle=".grip" :disabled="!editable" ghost-class="sortable-ghost"
               :group="{ name: 'questions', pull: editable, put: editable }" class="blocks" :class="{ empty: !part.blocks.length }"
               @end="onEnd($event, part)" @change="onChange($event, part)">
      <template #footer>
        <div v-if="!part.blocks.length && !(doc.parts || []).some((p) => p.id)" class="empty-paper no-print">
          <strong>This exam is empty</strong>
          Drag questions here from the bank, or press + next to a question.
        </div>
        <div v-else-if="!part.blocks.length && part.id && editable" class="empty-paper no-print"><strong>{{ partTitle(part) }} is empty</strong>Drag questions here or add one from the bank.</div>
      </template>
      <template #item="{ element: b }">
        <div class="block" :class="{ sel: editable && selectedId === b.item_id }" @click.stop="editable && emit('select', b.item_id)">
          <template v-if="editable">
            <div class="tools left no-print"><span class="grip" title="Drag to reorder"><Icon name="grip" /></span></div>
            <div class="tools right no-print">
              <button v-if="b.kind === 'question'" class="btn sm icon" title="Edit this exam copy" @click.stop="emit('edit', b.item_id, b.id)"><Icon name="edit" :size="14" /></button>
              <button v-if="b.kind === 'question' && b.base_id" class="btn sm icon" title="Refresh this copy from the pool" @click.stop="emit('refresh-source', b.item_id)"><Icon name="refresh" :size="14" /></button>
              <button v-if="b.kind === 'question' && ['mcq', 'mcq_multi'].includes(b.type)" class="btn sm icon" title="Shuffle choices in all forms" @click.stop="emit('shuffle-choices', b.item_id)"><Icon name="shuffle" :size="14" /></button>
              <button v-if="b.kind === 'instructions'" class="btn sm icon" title="Edit instructions" @click.stop="startEdit(b)"><Icon name="edit" :size="14" /></button>
              <button class="btn sm icon" title="Remove from exam" @click.stop="emit('remove', b.item_id)"><Icon name="trash" :size="14" /></button>
            </div>
          </template>

          <div v-if="b.kind === 'page_break'" class="page-break"><span>Page break</span></div>
          <template v-else-if="b.kind === 'instructions'">
            <textarea v-if="editingId === b.item_id" ref="taRef" v-model="draft" class="instr-edit" rows="3" placeholder="Instructions (Markdown)"
                      @blur="finishEdit(b)" @keydown.esc.stop="finishEdit(b)" @click.stop></textarea>
            <div v-else class="block-instr md" @dblclick="startEdit(b)" v-html="renderMd(b.body_md) || '<em>Empty instructions</em>'"></div>
          </template>
          <template v-else>
            <div @dblclick.stop="emit('edit', b.item_id, b.id)"><QuestionBlock :q="b" :number="b.number" :show-key="showKey" :show-points="st.show_points" :essay-lines="st.essay_lines" :settings="st" /></div>
          </template>
        </div>
      </template>
      </draggable>
    </section>
  </article>
</template>
