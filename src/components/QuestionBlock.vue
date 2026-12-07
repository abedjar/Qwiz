<script setup>
import { computed } from 'vue'
import { renderMd, renderInline } from '../markdown'

const props = defineProps({
  q: { type: Object, required: true },
  number: Number,
  showKey: Boolean,
  showPoints: { type: Boolean, default: true },
  essayLines: { type: Number, default: 8 },
})
const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const isOpts = computed(() => props.q.type === 'mcq' || props.q.type === 'mcq_multi')
const marks = computed(() => `${+props.q.points} ${props.q.points === 1 ? 'mark' : 'marks'}`)
const isCorrect = (i) => (props.q.type === 'mcq' ? props.q.answer === i : (props.q.answer || []).includes(i))
const keyText = computed(() => {
  const { type, answer: a } = props.q
  if (type === 'mcq') return Number.isInteger(a) && a >= 0 ? L[a] : '—'
  if (type === 'mcq_multi') return (a || []).map((i) => L[i]).join(', ') || '—'
  if (type === 'tf') return a ? 'True' : 'False'
  if (type === 'fill_blank') return (a || []).join('  |  ') || '—'
  return ''
})
</script>

<template>
  <div class="q" :class="{ 'no-num': !number }">
    <div class="q-num">{{ number ? number + '.' : '' }}</div>
    <div>
      <span v-if="showPoints" class="q-marks">({{ marks }})</span>
      <div class="q-body md" v-html="renderMd(q.body_md)"></div>
      <div v-if="q.type === 'mcq_multi'" class="q-hint">Select all that apply.</div>
      <ol v-if="isOpts" class="q-options">
        <li v-for="(o, i) in q.options" :key="i" :class="{ correct: showKey && isCorrect(i) }">
          <span class="letter">{{ L[i] }}.</span><span v-html="renderInline(o)"></span>
        </li>
      </ol>
      <div v-else-if="q.type === 'tf'" class="q-tf">
        <span :class="{ correct: showKey && q.answer === true }">{{ showKey && q.answer === true ? '●' : '○' }} True</span>
        <span :class="{ correct: showKey && q.answer === false }">{{ showKey && q.answer === false ? '●' : '○' }} False</span>
      </div>
      <div v-else-if="q.type === 'essay' && !showKey" class="q-lines" :style="{ height: essayLines * 1.7 + 'em' }"></div>
      <div v-if="showKey && q.type === 'essay'" class="q-key"><b>Model answer</b><div class="md" v-html="renderMd(q.answer)"></div></div>
      <div v-else-if="showKey" class="q-key"><b>Answer:</b> {{ keyText }}</div>
    </div>
  </div>
</template>
