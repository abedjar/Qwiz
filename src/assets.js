import { reactive } from 'vue'
import { db } from './db'
import { assetIdsIn } from './logic'

// Images live in IndexedDB. Rendering is synchronous, so we keep a reactive cache of object URLs:
// assetUrl() returns a placeholder at first, kicks off the load, and the view re-renders when it arrives.
const state = reactive({ urls: {} })
const pending = new Set()
const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA='

async function load(id) {
  if (state.urls[id]) return state.urls[id]
  const a = await db.assets.get(id)
  if (a) state.urls[id] = URL.createObjectURL(new Blob([a.data], { type: a.mime }))
  return state.urls[id]
}
export function assetUrl(id) {
  const u = state.urls[id]
  if (u) return u
  if (!pending.has(id)) { pending.add(id); load(id).finally(() => pending.delete(id)) }
  return PLACEHOLDER
}
export async function loadAssetsFor(...sources) {
  const ids = new Set(sources.flatMap((s) => (typeof s === 'number' ? [s] : assetIdsIn(JSON.stringify(s)))))
  await Promise.all([...ids].map(load))
}
