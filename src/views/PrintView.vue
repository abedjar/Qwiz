<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api'
import ExamDocument from '../components/ExamDocument.vue'
import Icon from '../components/Icon.vue'
import { loadAssetsFor } from '../assets'
import { pageMargin } from '../formatting'

const route = useRoute()
const doc = ref(null)
const error = ref('')
const showKey = route.query.key === '1'
const print = () => window.print()
let style

function applyPageStyle(settings) {
  style = document.createElement('style')
  const numbers = settings.page_numbers ? '@bottom-center { content: counter(page); font: 9pt sans-serif; color: #555; }' : ''
  const margin = (key, fallback) => `${pageMargin(settings, key, fallback)}in`
  style.textContent = `@page { size: ${settings.page_size || 'Letter'}; margin: ${margin('page_margin_top', 0.75)} ${margin('page_margin_right', 0.8)} ${margin('page_margin_bottom', 0.85)} ${margin('page_margin_left', 0.8)}; ${numbers} }`
  document.head.appendChild(style)
}

onMounted(async () => {
  try {
    const v = route.query.version ? `?version=${route.query.version}` : ''
    doc.value = await api.get(`/exams/${route.params.id}/document${v}`)
    document.title = doc.value.exam.title + (doc.value.version ? ` – Form ${doc.value.version}` : '') + (showKey ? ' – key' : '')
    applyPageStyle(doc.value.settings)
    await loadAssetsFor(doc.value, doc.value.front_matter.logo_asset ?? [])
    await nextTick()
    await document.fonts.ready
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r }))))
    if (route.query.auto === '1') setTimeout(() => window.print(), 250)
  } catch (e) { error.value = e.message }
})
onBeforeUnmount(() => style?.remove())
</script>

<template>
  <div class="print-wrap">
    <div class="print-bar">
      <button class="btn primary" @click="print"><Icon name="printer" /> Print or save as PDF</button>
      <span>In the print dialog, choose <b>Save as PDF</b> and turn off <b>Headers and footers</b>.</span>
    </div>
    <div v-if="error" class="err" style="padding:24px">{{ error }}</div>
    <ExamDocument v-if="doc" :doc="doc" :show-key="showKey" />
  </div>
</template>
