// A tiny in-browser "API": the same routes the UI always used, answered from IndexedDB instead of a server.
// This keeps the views simple, and lets a real backend be swapped back in later by replacing this file.
import { db } from './db'
import * as L from './logic'
import { rngFrom, shuffle } from './rng'

const routes = []
const route = (method, pattern, handler) =>
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler })

async function call(method, url, body) {
  // Like a real HTTP request, send plain data only: IndexedDB cannot store Vue's reactive proxies.
  if (body != null && !(body instanceof FormData)) body = JSON.parse(JSON.stringify(body))
  const u = new URL(url, 'http://local')
  for (const r of routes) {
    if (r.method !== method) continue
    const m = r.re.exec(u.pathname)
    if (!m) continue
    const params = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, Number(v)]))
    return r.handler({ params, query: Object.fromEntries(u.searchParams), body })
  }
  throw new Error(`Unknown request: ${method} ${url}`)
}
export const api = {
  get: (u) => call('GET', u),
  post: (u, b) => call('POST', u, b ?? {}),
  put: (u, b) => call('PUT', u, b),
  del: (u) => call('DELETE', u),
}
export function debounce(fn, ms) {
  let t
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) }
}

const need = (row, what) => { if (!row) throw new Error(`${what} not found`); return row }

// ---------- pools & categories ----------
async function getPool(id) {
  const pool = need(await db.pools.get(id), 'Pool')
  const cats = await db.categories.where('pool_id').equals(id).sortBy('id')
  const categories = []
  for (const c of cats) {
    const n = await db.questions.where('category_id').equals(c.id).filter((q) => q.parent_id == null).count()
    categories.push({ ...c, questions: n })
  }
  return { ...pool, categories }
}

route('GET', '/pools', async () => {
  const pools = (await db.pools.toArray()).sort((a, b) => a.name.localeCompare(b.name))
  return Promise.all(pools.map(async (p) => {
    const qs = await db.questions.where('pool_id').equals(p.id).toArray()
    return { ...p, questions: qs.filter((q) => q.parent_id == null).length, variations: qs.filter((q) => q.parent_id != null).length }
  }))
})
route('POST', '/pools', async ({ body }) => getPool(await L.createPool(body.name, body.description)))
route('GET', '/pools/:id', ({ params }) => getPool(params.id))
route('PUT', '/pools/:id', async ({ params, body }) => {
  need(await db.pools.get(params.id), 'Pool')
  if (!body.name?.trim()) throw new Error('Give the pool a name.')
  await db.pools.update(params.id, { name: body.name.trim(), description: body.description ?? '' })
  return getPool(params.id)
})
route('DELETE', '/pools/:id', ({ params }) =>
  db.transaction('rw', db.pools, db.categories, db.questions, db.exam_items, async () => {
    const ids = await db.questions.where('pool_id').equals(params.id).primaryKeys()
    await db.questions.bulkDelete(ids)
    await db.categories.where('pool_id').equals(params.id).delete()
    await db.pools.delete(params.id)
    return null
  }))
route('POST', '/pools/:id/categories', async ({ params, body }) => {
  need(await db.pools.get(params.id), 'Pool')
  if (!body.name?.trim()) throw new Error('Give the category a name.')
  await db.categories.add({ pool_id: params.id, name: body.name.trim() })
  return getPool(params.id)
})
route('PUT', '/categories/:id', async ({ params, body }) => {
  const c = need(await db.categories.get(params.id), 'Category')
  if (!body.name?.trim()) throw new Error('Give the category a name.')
  await db.categories.update(c.id, { name: body.name.trim() })
  return getPool(c.pool_id)
})
route('DELETE', '/categories/:id', async ({ params }) => {
  const c = need(await db.categories.get(params.id), 'Category')
  if ((await db.categories.where('pool_id').equals(c.pool_id).count()) < 2) throw new Error('A pool needs at least one category.')
  if (await db.questions.where('category_id').equals(c.id).count()) throw new Error("Move or delete this category's questions first.")
  await db.categories.delete(c.id)
  return getPool(c.pool_id)
})

// ---------- questions ----------
route('GET', '/pools/:id/questions', async ({ params, query }) => {
  const cat = Number(query.category_id) || null
  const needle = (query.q || '').trim().toLowerCase()
  const all = await db.questions.where('pool_id').equals(params.id).sortBy('id')
  const kids = {}
  all.filter((q) => q.parent_id != null).forEach((v) => (kids[v.parent_id] ||= []).push(v))
  const hay = (x) => (x.body_md + ' ' + x.tags.join(' ')).toLowerCase()
  return all.filter((q) => q.parent_id == null && (!cat || q.category_id === cat))
    .map((p) => ({ ...p, variations: kids[p.id] || [] }))
    .filter((p) => !needle || hay(p).includes(needle) || p.variations.some((v) => hay(v).includes(needle)))
})
route('GET', '/questions/:id', async ({ params }) => need(await db.questions.get(params.id), 'Question'))
route('POST', '/questions', async ({ body }) => {
  const norm = L.normalizeQuestion(body)
  let poolId, catId
  if (body.parent_id) {
    const p = need(await db.questions.get(body.parent_id), 'Parent question')
    if (p.parent_id != null) throw new Error('A variation cannot have its own variations.')
    ;[poolId, catId] = [p.pool_id, p.category_id]
  } else {
    if (!body.pool_id) throw new Error('pool_id is required')
    poolId = body.pool_id
    catId = body.category_id || (await L.resolveCategory(poolId, null))
  }
  return db.questions.get(await L.insertQuestion(poolId, catId, norm, body.parent_id || null))
})
route('PUT', '/questions/:id', async ({ params, body }) => {
  const cur = need(await db.questions.get(params.id), 'Question')
  const norm = L.normalizeQuestion(body)
  await db.transaction('rw', db.questions, async () => {
    await db.questions.update(cur.id, norm)
    if (cur.parent_id == null && body.category_id) {
      await db.questions.update(cur.id, { category_id: body.category_id })
      await db.questions.where('parent_id').equals(cur.id).modify({ category_id: body.category_id })
    }
  })
  return db.questions.get(cur.id)
})
route('DELETE', '/questions/:id', ({ params }) =>
  db.transaction('rw', db.questions, db.exam_items, async () => {
    const ids = [params.id, ...(await db.questions.where('parent_id').equals(params.id).primaryKeys())]
    await db.questions.bulkDelete(ids)
    return null
  }))

// ---------- exam groups ----------
route('GET', '/exam-groups', async () => (await db.exam_groups.toArray()).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name)))
route('POST', '/exam-groups', async ({ body }) => {
  const name = String(body.name || '').trim()
  if (!name) throw new Error('Give the group a name.')
  const rows = await db.exam_groups.toArray()
  const id = await db.exam_groups.add({ name, sort_order: rows.reduce((max, row) => Math.max(max, row.sort_order ?? -1), -1) + 1 })
  return db.exam_groups.get(id)
})
route('POST', '/exam-groups/reorder', async ({ body }) => {
  const ids = [...new Set((body.ids || []).map(Number).filter(Number.isFinite))]
  const groups = await db.exam_groups.toArray()
  const ordered = [...ids.filter((id) => groups.some((group) => group.id === id)), ...groups.map((group) => group.id).filter((id) => !ids.includes(id))]
  await db.transaction('rw', db.exam_groups, async () => {
    for (const [sort_order, id] of ordered.entries()) await db.exam_groups.update(id, { sort_order })
  })
  return (await db.exam_groups.toArray()).sort((a, b) => a.sort_order - b.sort_order)
})
route('PUT', '/exam-groups/:id', async ({ params, body }) => {
  const group = need(await db.exam_groups.get(params.id), 'Exam group')
  const name = String(body.name || '').trim()
  if (!name) throw new Error('Give the group a name.')
  await db.exam_groups.update(group.id, { name })
  return db.exam_groups.get(group.id)
})
route('DELETE', '/exam-groups/:id', async ({ params }) => {
  need(await db.exam_groups.get(params.id), 'Exam group')
  await db.transaction('rw', db.exam_groups, db.exams, async () => {
    await db.exams.where('group_id').equals(params.id).modify({ group_id: null })
    await db.exam_groups.delete(params.id)
  })
  return null
})
route('PUT', '/exams/:id/group', async ({ params, body }) => {
  need(await db.exams.get(params.id), 'Exam')
  const groupId = Number(body.group_id) || null
  if (groupId != null) need(await db.exam_groups.get(groupId), 'Exam group')
  await db.exams.update(params.id, { group_id: groupId })
  return null
})

// ---------- import ----------
route('POST', '/pools/:id/import', async ({ params, body }) => {
  need(await db.pools.get(params.id), 'Pool')
  let items, assetMap = {}
  if (body.format === 'json') {
    let data
    try { data = JSON.parse(body.text) } catch (e) { throw new Error(`Could not read the file: ${e.message}`) }
    items = Array.isArray(data) ? data : data.questions || []
    if (!Array.isArray(data)) assetMap = await L.storeAssetsFromExport(data.assets)
  } else items = L.parseMarkdownImport(body.text)
  if (body.category_id) {
    const category = need(await db.categories.get(body.category_id), 'Category')
    if (category.pool_id !== Number(params.id)) throw new Error('That category is not in this pool.')
    items = items.map((item) => item.is_variation ? item : { ...item, category: category.name })
  }
  return db.transaction('rw', db.questions, db.categories, () => L.importQuestions(params.id, items, assetMap))
})

// ---------- images ----------
route('POST', '/assets', async ({ body }) => {
  const file = body.get('file')
  if (!file || !file.type?.startsWith('image/')) throw new Error('Only image files can be uploaded.')
  if (file.size > 15 * 1024 * 1024) throw new Error('Images must be under 15 MB.')
  const id = await L.storeAsset(file.name || 'image', file.type, await file.arrayBuffer())
  return { id }
})

// ---------- exams ----------
async function loadItems(examId) {
  const items = await db.exam_items.where('exam_id').equals(examId).sortBy('position')
  const out = []
  for (const it of items) {
    const d = { id: it.id, kind: it.kind, question_id: it.question_id ?? null, section_id: it.section_id ?? null, payload: it.payload || {}, snapshot: it.snapshot || null }
    if (it.question_id) {
      const live = await db.questions.get(it.question_id)
      if (!d.snapshot && live) {
        d.snapshot = await snapshotQuestion(it.question_id)
        await db.exam_items.update(it.id, { snapshot: d.snapshot })
      }
      const q = d.snapshot?.base || live
      d.snapshot = d.snapshot || null
      d.question = q ? { id: q.id, type: q.type, body_md: q.body_md, points: q.points, pool_id: q.pool_id, category_id: q.category_id } : null
      d.variations = d.snapshot?.variations?.length ?? 0
    }
    out.push(d)
  }
  return out
}
async function snapshotQuestion(questionId) {
  const base = await db.questions.get(questionId)
  if (!base || base.parent_id != null) return null
  const variations = await db.questions.where('parent_id').equals(base.id).sortBy('id')
  const plain = (q) => ({ ...q })
  return { base: plain(base), variations: variations.map(plain) }
}
const examOut = (e) => ({ id: e.id, title: e.title, group_id: e.group_id ?? null, front_matter: { ...L.DEFAULT_FRONT, ...e.front_matter }, settings: { ...L.DEFAULT_SETTINGS, ...e.settings }, sections: e.sections || [], forms_stale: !!e.forms_stale })
const listVersions = async (examId) =>
  (await db.exam_versions.where('exam_id').equals(examId).toArray()).sort((a, b) => a.label.localeCompare(b.label)).map(({ id, label, seed }) => ({ id, label, seed }))

route('GET', '/exams', async () => {
  const exams = (await db.exams.toArray()).sort((a, b) => b.id - a.id)
  return Promise.all(exams.map(async (e) => ({
    id: e.id, title: e.title, group_id: e.group_id ?? null,
    questions: await db.exam_items.where('exam_id').equals(e.id).filter((i) => i.kind === 'question').count(),
    versions: await db.exam_versions.where('exam_id').equals(e.id).count(),
  })))
})
route('POST', '/exams', async ({ body }) => {
  if (!body.title?.trim()) throw new Error('Give the exam a title.')
  const groupId = Number(body.group_id) || null
  if (groupId != null) need(await db.exam_groups.get(groupId), 'Exam group')
  const id = await db.transaction('rw', db.exams, db.exam_items, async () => {
    const sectionId = `section-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const examId = await db.exams.add({ title: body.title.trim(), group_id: groupId, front_matter: body.front_matter || {}, settings: body.settings || {}, sections: [{ id: sectionId, title: 'Part 1' }], forms_stale: false })
    await db.exam_items.add({ exam_id: examId, position: 0, kind: 'instructions', question_id: null, section_id: sectionId, payload: { text: '' } })
    return examId
  })
  return examOut(await db.exams.get(id))
})
route('GET', '/exams/:id', async ({ params }) => {
  const e = need(await db.exams.get(params.id), 'Exam')
  return { ...examOut(e), items: await loadItems(e.id), versions: await listVersions(e.id) }
})
route('PUT', '/exams/:id', async ({ params, body }) => {
  const old = need(await db.exams.get(params.id), 'Exam')
  const changedStructure = JSON.stringify(old.sections || []) !== JSON.stringify(body.sections || old.sections || []) || old.settings?.shuffle_options !== body.settings?.shuffle_options
  const hasForms = await db.exam_versions.where('exam_id').equals(params.id).count()
  await db.exams.update(params.id, { title: body.title?.trim() || 'Untitled exam', group_id: body.group_id ?? old.group_id ?? null, front_matter: body.front_matter, settings: body.settings, sections: body.sections ?? old.sections ?? [], ...(changedStructure && hasForms ? { forms_stale: true } : {}) })
  return examOut(await db.exams.get(params.id))
})
route('DELETE', '/exams/:id', ({ params }) =>
  db.transaction('rw', db.exams, db.exam_items, db.exam_versions, async () => {
    await db.exam_items.where('exam_id').equals(params.id).delete()
    await db.exam_versions.where('exam_id').equals(params.id).delete()
    await db.exams.delete(params.id)
    return null
  }))

// Replace the ordered item list. Existing ids are kept so generated forms stay valid after reordering.
route('PUT', '/exams/:id/items', async ({ params, body }) => {
  need(await db.exams.get(params.id), 'Exam')
  const hadForms = await db.exam_versions.where('exam_id').equals(params.id).count()
  await db.transaction('rw', db.exam_items, db.questions, db.exams, async () => {
    const oldRows = await db.exam_items.where('exam_id').equals(params.id).toArray()
    const existing = new Set(oldRows.map((r) => r.id))
    const oldById = new Map(oldRows.map((r) => [r.id, r]))
    const keep = new Set(body.filter((i) => existing.has(i.id)).map((i) => i.id))
    await db.exam_items.bulkDelete([...existing].filter((id) => !keep.has(id)))
    for (const [pos, it] of body.entries()) {
      if (!['question', 'instructions', 'page_break'].includes(it.kind)) throw new Error(`Unknown item kind: ${it.kind}`)
      const qid = it.kind === 'question' ? it.question_id : null
      let snapshot = it.snapshot || oldById.get(it.id)?.snapshot || null
      if (it.kind === 'question' && !snapshot) snapshot = await snapshotQuestion(qid)
      if (it.kind === 'question' && !snapshot?.base) throw new Error('Question not found')
      const rec = { exam_id: params.id, position: pos, kind: it.kind, question_id: qid, section_id: it.section_id ?? null, payload: it.payload || {}, ...(snapshot ? { snapshot } : {}) }
      if (existing.has(it.id)) await db.exam_items.update(it.id, rec)
      else await db.exam_items.add(rec)
    }
    if (hadForms) await db.exams.update(params.id, { forms_stale: true })
  })
  return loadItems(params.id)
})
route('POST', '/exams/:id/add-random', async ({ params, body }) => {
  need(await db.exams.get(params.id), 'Exam')
  const hadForms = await db.exam_versions.where('exam_id').equals(params.id).count()
  await db.transaction('rw', db.exam_items, db.questions, db.exams, async () => {
    const items = await db.exam_items.where('exam_id').equals(params.id).toArray()
    const used = new Set(items.map((i) => i.question_id).filter(Boolean))
    const pool = (await db.questions.where('pool_id').equals(body.pool_id).toArray())
      .filter((q) => q.parent_id == null && !used.has(q.id) && (!body.category_id || q.category_id === body.category_id))
    const picked = shuffle(pool).slice(0, Math.max(body.count || 0, 0))
    let pos = items.reduce((m, i) => Math.max(m, i.position), -1) + 1
    for (const q of picked) {
      await db.exam_items.add({ exam_id: params.id, position: pos++, kind: 'question', question_id: q.id, section_id: body.section_id ?? null, payload: {}, snapshot: await snapshotQuestion(q.id) })
      if (q.type === 'essay' && q.page_break_after_answer) await db.exam_items.add({ exam_id: params.id, position: pos++, kind: 'page_break', question_id: null, section_id: body.section_id ?? null, payload: { auto_after_answer: true } })
    }
    if (picked.length && hadForms) await db.exams.update(params.id, { forms_stale: true })
  })
  return loadItems(params.id)
})
route('POST', '/exams/:id/items/:itemId/refresh-source', async ({ params }) => {
  const item = need(await db.exam_items.get(params.itemId), 'Exam question')
  if (item.exam_id !== params.id) throw new Error('Exam question not found')
  const snapshot = await snapshotQuestion(item.question_id)
  if (!snapshot) throw new Error('Source question no longer exists in the pool.')
  await db.exam_items.update(item.id, { snapshot })
  if (await db.exam_versions.where('exam_id').equals(params.id).count()) await db.exams.update(params.id, { forms_stale: true })
  return loadItems(params.id)
})
route('POST', '/exams/:id/versions/generate', async ({ params, body }) => {
  need(await db.exams.get(params.id), 'Exam')
  await loadItems(params.id)
  const count = body.count ?? 2
  if (!(count >= 1 && count <= 8)) throw new Error('Choose between 1 and 8 forms.')
  const seed = body.seed ?? Math.floor(Math.random() * 1e9) + 1
  const short = await L.generateVersions(params.id, count, seed, { shuffleQuestions: body.shuffle_questions, shuffleOptions: body.shuffle_options })
  return { versions: await listVersions(params.id), slots_without_enough_variations: short }
})
route('DELETE', '/exams/:id/versions', async ({ params }) => { await db.exam_versions.where('exam_id').equals(params.id).delete(); return null })
route('GET', '/exams/:id/document', async ({ params, query }) => {
  need(await db.exams.get(params.id), 'Exam')
  await loadItems(params.id)
  return L.buildDocument(params.id, Number(query.version) || null)
})
