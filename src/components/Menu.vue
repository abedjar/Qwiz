<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'

defineProps({ align: { type: String, default: 'right' } })
const open = ref(false)
const root = ref(null)
const onDoc = (e) => { if (root.value && !root.value.contains(e.target)) open.value = false }
const onKey = (e) => { if (e.key === 'Escape') open.value = false }
onMounted(() => { document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey) })
onBeforeUnmount(() => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) })
</script>

<template>
  <div class="menu" ref="root">
    <slot name="trigger" :toggle="() => (open = !open)" :open="open" />
    <div v-if="open" class="menu-pop" :class="align" @click="open = false"><slot /></div>
  </div>
</template>
