<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import draggable from 'vuedraggable'
import QuestionBlock from './QuestionBlock.vue'
import Icon from './Icon.vue'
import { renderMd } from '../markdown'
import { assetUrl } from '../assets'

const props = defineProps({
  doc: { type: Object, required: true },
  showKey: Boolean,
  editable: Boolean,
  selectedId: Number,
})
const emit = defineEmits(['select', 'remove', 'edit', 'shuffle-choices', 'reorder', 'instructions', 'open-setup', 'drop-question'])

const fm = computed(() => props.doc.front_matter)
const st = computed(() => props.doc.settings)
const course = computed(() => [fm.value.course_code, fm.value.course_name].filter(Boolean).join(' — '))
const fmt = (n) => (Number.isInteger(+n) ? String(+n) : (+n).toFixed(2).replace(/\.?0+$/, ''))
const meta = computed(() =>
  [['Term', fm.value.term], ['Date', fm.value.date], ['Duration', fm.value.duration], ['Instructor', fm.value.instructor],
   ['Total marks', fm.value.total_marks || fmt(props.doc.total_points)]].filter((r) => r[1]))
const formTag = computed(() => (props.doc.version ? `Form ${props.doc.version}` : ''))

// local copy so drag-and-drop can reorder before the server round trip
const list = ref([])
watch(() => props.doc.blocks, (b) => (list.value = b.slice()), { immediate: true })

// A question dragged in from the bank arrives as a raw object (no item_id): remove it and tell the parent where it landed.
function onChange(e) {
  if (!e.added) return
  list.value = list.value.filter((b) => b.item_id !== undefined)
  const at = e.added.newIndex
  emit('drop-question', e.added.element.id, at > 0 ? list.value[at - 1]?.item_id ?? null : null)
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
</script>

<template>
  <article class="paper" :class="{ editable }">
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

    <draggable v-model="list" item-key="item_id" handle=".grip" :disabled="!editable" ghost-class="sortable-ghost"
               :group="{ name: 'questions', pull: false, put: editable }" class="blocks" :class="{ empty: !list.length }"
               @end="emit('reorder', list.map((b) => b.item_id))" @change="onChange">
      <template #footer>
        <div v-if="!list.length" class="empty-paper no-print">
          <strong>This exam is empty</strong>
          Drag questions here from the bank, or press + next to a question.
        </div>
      </template>
      <template #item="{ element: b }">
        <div class="block" :class="{ sel: editable && selectedId === b.item_id }" @click.stop="editable && emit('select', b.item_id)">
          <template v-if="editable">
            <div class="tools left no-print"><span class="grip" title="Drag to reorder"><Icon name="grip" /></span></div>
            <div class="tools right no-print">
              <button v-if="b.kind === 'question'" class="btn sm icon" title="Edit question" @click.stop="emit('edit', b.id)"><Icon name="edit" :size="14" /></button>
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
            <QuestionBlock :q="b" :number="b.number" :show-key="showKey" :show-points="st.show_points" :essay-lines="st.essay_lines" />
          </template>
        </div>
      </template>
    </draggable>
  </article>
</template>
