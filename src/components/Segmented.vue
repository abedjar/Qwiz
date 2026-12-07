<script setup>
// options: [{ value, label }]
defineProps({ modelValue: [String, Number, Boolean], options: Array, small: Boolean })
const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <div class="seg" :class="{ small }" role="group">
    <button v-for="o in options" :key="String(o.value)" type="button" :class="{ on: o.value === modelValue }"
            :aria-pressed="o.value === modelValue" @click="emit('update:modelValue', o.value)">{{ o.label }}</button>
  </div>
</template>
