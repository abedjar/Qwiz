<script setup>
defineProps({ name: { type: String, required: true }, size: { type: Number, default: 16 } })
const P = {
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  trash: 'M3 6h18|M8 6V4h8v2|M6 6l1 14h10l1-14',
  edit: 'M12 20h9|M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z|M21 21l-4.3-4.3',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  refresh: 'M20 7v5h-5|M4 17v-5h5|M5.6 9A7 7 0 0 1 18.3 6L20 8|M4 16l1.7 2A7 7 0 0 0 18.4 15',
  right: 'M9 6l6 6-6 6',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4|M7 10l5 5 5-5|M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4|M17 8l-5-5-5 5|M12 3v12',
  printer: 'M6 9V2h12v7|M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2|M6 14h12v8H6z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z|M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z|M21 15l-5-5L5 21',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  sigma: 'M18 7V4H6l6 8-6 8h12v-3',
  blank: 'M4 18h16|M8 12h8',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z|M14 3v5h5',
  layers: 'M12 2 2 7l10 5 10-5-10-5z|M2 17l10 5 10-5|M2 12l10 5 10-5',
  panel: 'M3 5h18v14H3z|M9 5v14',
  shuffle: 'M16 3h5v5|M4 20 21 3|M21 16v5h-5|M15 15l6 6|M4 4l5 5',
  pagebreak: 'M3 12h4M10 12h4M17 12h4|M7 3v5M17 3v5M7 16v5M17 16v5',
  text: 'M4 7V4h16v3|M9 20h6|M12 4v16',
  copy: 'M9 9h11v11H9z|M5 15V5a1 1 0 0 1 1-1h10',
}
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-for="(d, i) in (P[name] || '').split('|')" :key="i" :d="d" />
  </svg>
</template>
