import { reactive } from 'vue'

// Tiny UI service: in-app dialogs (replace prompt/confirm) and toasts.
export const ui = reactive({ dialog: null, toasts: [] })
let id = 0

export function toast(message, kind = 'info') {
  const t = { id: ++id, message, kind }
  ui.toasts.push(t)
  setTimeout(() => { ui.toasts = ui.toasts.filter((x) => x.id !== t.id) }, kind === 'error' ? 6000 : 2600)
}
export const confirmDialog = ({ title, message = '', confirm = 'Delete', danger = true }) =>
  new Promise((resolve) => { ui.dialog = { type: 'confirm', title, message, confirm, danger, resolve } })
export const promptDialog = ({ title, label = '', value = '', confirm = 'Save', placeholder = '' }) =>
  new Promise((resolve) => { ui.dialog = { type: 'prompt', title, label, value, confirm, placeholder, resolve } })
export function closeDialog(result) {
  const d = ui.dialog
  ui.dialog = null
  d?.resolve(result)
}
