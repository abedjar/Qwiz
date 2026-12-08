<script setup>
import {
  BetweenHorizontalStart, Check, ChevronDown, ChevronRight, ChevronUp, Code, Copy, Info,
  DatabaseArrowDown, DatabaseBackup, DatabasePlus, Download, File, Folder, GripVertical, Image, Layers, ListChecks, PanelLeft,
  Pencil, Plus, Printer, RefreshCw, Search, SeparatorHorizontal, Shuffle,
  Sigma, SlidersHorizontal, Sparkles, Tag, Text, Trash2, Upload, X,
} from '@lucide/vue'

defineProps({ name: { type: String, required: true }, size: { type: Number, default: 16 } })

const icons = {
  plus: Plus,
  x: X,
  check: Check,
  trash: Trash2,
  edit: Pencil,
  grip: GripVertical,
  search: Search,
  down: ChevronDown,
  up: ChevronUp,
  refresh: RefreshCw,
  right: ChevronRight,
  download: Download,
  upload: Upload,
  printer: Printer,
  sliders: SlidersHorizontal,
  image: Image,
  code: Code,
  sigma: Sigma,
  blank: BetweenHorizontalStart,
  folder: Folder,
  file: File,
  layers: Layers,
  panel: PanelLeft,
  shuffle: Shuffle,
  pagebreak: SeparatorHorizontal,
  copy: Copy,
  parse: ListChecks,
  list: ListChecks,
  info: Info,
  ai: Sparkles,
  text: Text,
  tag: Tag,
  databaseBackup: DatabaseBackup,
  databaseRestore: DatabaseArrowDown,
  databaseAdd: DatabasePlus,
}
</script>

<template>
  <component :is="icons[name] || File" :size="size" :stroke-width="1.8" aria-hidden="true" />
</template>
