import { reactive } from 'vue'
import { api } from './api'

// Shared sidebar data. Views call refreshLibrary() after they change pools or exams.
export const library = reactive({ pools: [], exams: [], loaded: false })
export async function refreshLibrary() {
  const [pools, exams] = await Promise.all([api.get('/pools'), api.get('/exams')])
  library.pools = pools
  library.exams = exams
  library.loaded = true
}

// Backup bookkeeping (data lives only in this browser, so we nudge people to export it).
export const backup = reactive({ last: localStorage.getItem('em:lastBackup') || '', persisted: null })
export function markBackup() {
  backup.last = new Date().toISOString()
  localStorage.setItem('em:lastBackup', backup.last)
}
export function backupLabel() {
  if (!backup.last) return 'never'
  const last = new Date(backup.last)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const backupDay = new Date(last.getFullYear(), last.getMonth(), last.getDate())
  const days = Math.floor((today - backupDay) / 86400000)
  const relative = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(last)
  return `${relative} · ${absolute}`
}
export const backupStale = () => !backup.last || Date.now() - new Date(backup.last) > 7 * 86400000
