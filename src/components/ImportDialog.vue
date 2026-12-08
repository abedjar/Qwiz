<script setup>
import { ref } from 'vue'
import { api } from '../api'

const props = defineProps({ poolId: Number, categoryId: { type: Number, default: null } })
const emit = defineEmits(['done', 'cancel'])
const text = ref('')
const format = ref('md')
const error = ref('')
const busy = ref(false)

async function onFile(ev) {
  const file = ev.target.files[0]
  if (!file) return
  text.value = await file.text()
  format.value = file.name.endsWith('.json') ? 'json' : 'md'
}
async function run() {
  error.value = ''; busy.value = true
  try { emit('done', await api.post(`/pools/${props.poolId}/import`, { format: format.value, text: text.value, category_id: props.categoryId })) }
  catch (e) { error.value = e.message } finally { busy.value = false }
}
const example = `type: mcq
points: 2
category: Hashing
What is the load factor of a table with $n$ keys and $m$ slots?
- [ ] m / n
- [x] n / m
- [ ] n * m
---
variation: true
A table holds $n$ keys in $m$ slots. What is its load factor?
- [x] n / m
- [ ] n * m
- [ ] m / n
---
Is every binary search tree balanced?
Answer: false
---
A hash function maps keys to ____.
Answer: indices | buckets
---
Explain how an AVL rotation restores balance.
Answer: Model answer text.`
</script>

<template>
  <div class="scrim center" @mousedown.self="emit('cancel')" @keydown.esc="emit('cancel')">
    <div class="dialog wide" role="dialog" aria-modal="true">
      <h2>Import questions</h2>
      <p class="muted">Paste Markdown questions, or choose a Markdown file or an exported pool (.json).</p>
      <div class="row">
        <label class="btn sm">Choose file<input type="file" accept=".md,.txt,.json" hidden @change="onFile" /></label>
        <select v-model="format" style="width:auto;height:26px"><option value="md">Markdown</option><option value="json">Qwiz pool (JSON)</option></select>
      </div>
      <textarea v-model="text" class="code" rows="11" placeholder="Paste questions here"></textarea>
      <details>
        <summary class="small muted" style="cursor:pointer">Markdown format and example</summary>
        <p class="small muted" style="margin-top:8px">Separate questions with a line containing <code>---</code>. Optional header lines: <code>type</code>, <code>points</code>, <code>category</code>, <code>tags</code>, <code>variation: true</code> (attaches to the question above). Options are <code>- [ ]</code> or <code>- [x]</code>. <code>Answer:</code> holds true/false, fill-in answers separated by <code>|</code>, or an essay model answer. The type is guessed when omitted.</p>
        <pre class="small" style="white-space:pre-wrap;background:#f4f5f8;padding:10px;border-radius:6px;margin:0 0 8px">{{ example }}</pre>
        <button class="btn sm" @click="text = example; format = 'md'">Use this example</button>
      </details>
      <div v-if="error" class="err">{{ error }}</div>
      <div class="dialog-actions">
        <button class="btn" @click="emit('cancel')">Cancel</button>
        <button class="btn primary" :disabled="busy || !text.trim()" @click="run">Import</button>
      </div>
    </div>
  </div>
</template>
