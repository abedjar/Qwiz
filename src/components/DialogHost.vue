<script setup>
import { ref, watch, nextTick } from 'vue'
import { ui, closeDialog } from '../ui'

const value = ref('')
const input = ref(null)
watch(() => ui.dialog, async (d) => {
  if (d?.type === 'prompt') { value.value = d.value; await nextTick(); input.value?.focus(); input.value?.select() }
})
const ok = () => closeDialog(ui.dialog.type === 'prompt' ? value.value.trim() || null : true)
const cancel = () => closeDialog(ui.dialog.type === 'prompt' ? null : false)
</script>

<template>
  <div v-if="ui.dialog" class="scrim center" @mousedown.self="cancel" @keydown.esc="cancel">
    <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="ok">
      <h2>{{ ui.dialog.title }}</h2>
      <p v-if="ui.dialog.message" class="muted">{{ ui.dialog.message }}</p>
      <label v-if="ui.dialog.type === 'prompt'" class="field">
        <span v-if="ui.dialog.label">{{ ui.dialog.label }}</span>
        <input ref="input" type="text" v-model="value" :placeholder="ui.dialog.placeholder" />
      </label>
      <div class="dialog-actions">
        <button type="button" class="btn" @click="cancel">Cancel</button>
        <button type="submit" class="btn" :class="ui.dialog.danger ? 'danger' : 'primary'" autofocus>{{ ui.dialog.confirm }}</button>
      </div>
    </form>
  </div>
  <div class="toasts" aria-live="polite">
    <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.kind">{{ t.message }}</div>
  </div>
</template>
