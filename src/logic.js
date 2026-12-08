// Domain logic (validation, forms, document builder, Markdown export, import/export). Runs entirely in the browser.
import { db } from './db'
import { rngFrom, shuffle } from './rng'
import { answerOptionLabel, DEFAULT_APPEARANCE_SETTINGS, optionLabel, questionNumber } from './formatting'

export const TYPES = ['essay', 'mcq', 'mcq_multi', 'tf', 'fill_blank']
export const OPTION_TYPES = ['mcq', 'mcq_multi']
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const DEFAULT_FRONT = {
  course_code: '', course_name: '', term: '', date: '', duration: '', instructor: '',
  total_marks: '', logo_asset: null, instructions_md: '',
}
export const DEFAULT_SETTINGS = {
  shuffle_questions: false, shuffle_options: true, essay_lines: 8, page_size: 'Letter', front_page_separate: false,
  margins_synced: false,
  page_numbers: true, show_points: true, student_fields: true,
  page_margin_top: 0.75, page_margin_right: 0.8, page_margin_bottom: 0.85, page_margin_left: 0.8,
  ...DEFAULT_APPEARANCE_SETTINGS,
}
export const fmt = (x) => (Number.isInteger(+x) ? String(+x) : String(Math.round(+x * 100) / 100))
export const ASSET_RE = /asset:(\d+)/g

// ---------- pools ----------
export async function createPool(name, description = '') {
  if (!name?.trim()) throw new Error('Give the pool a name.')
  return db.transaction('rw', db.pools, db.categories, async () => {
    const id = await db.pools.add({ name: name.trim(), description })
    await db.categories.add({ pool_id: id, name: 'General' })
    return id
  })
}

// ---------- questions ----------
export function normalizeQuestion(data) {
  const t = data.type
  if (!TYPES.includes(t)) throw new Error(`Unknown question type: ${t}`)
  const body = String(data.body_md ?? '').trimEnd()
  if (!body.trim()) throw new Error('Write the question text.')
  const points = Number(data.points ?? 1)
  if (Number.isNaN(points)) throw new Error('Marks must be a number.')
  const tags = (data.tags || []).map((x) => String(x).trim()).filter(Boolean)
  let options = []
  let answer = data.answer
  if (OPTION_TYPES.includes(t)) {
    options = (data.options || []).map(String)
    if (options.length < 2 || options.some((o) => !o.trim())) throw new Error('Multiple-choice questions need at least two non-empty options.')
    if (t === 'mcq') {
      if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Error('Mark the correct option.')
    } else {
      if (!Array.isArray(answer)) throw new Error('Mark at least one correct option.')
      answer = [...new Set(answer.map(Number).filter((a) => Number.isInteger(a) && a >= 0 && a < options.length))].sort((a, b) => a - b)
      if (!answer.length) throw new Error('Mark at least one correct option.')
    }
  } else if (t === 'tf') answer = Boolean(answer)
  else if (t === 'fill_blank') {
    if (typeof answer === 'string') answer = answer.split('|')
    answer = (answer || []).map((a) => String(a).trim()).filter(Boolean)
  } else answer = String(answer ?? '')
  const normalized = { type: t, body_md: body, options, answer, points, tags }
  if (t === 'mcq_multi') normalized.show_select_all_hint = data.show_select_all_hint !== false
  if (t === 'essay') {
    normalized.answer_lines = Math.min(40, Math.max(1, Math.round(Number(data.answer_lines) || 8)))
    normalized.answer_space = data.answer_space === 'blank' ? 'blank' : 'lines'
    normalized.page_break_after_answer = Boolean(data.page_break_after_answer)
  }
  return normalized
}

export const insertQuestion = (poolId, categoryId, norm, parentId = null) =>
  db.questions.add({ pool_id: poolId, category_id: categoryId, parent_id: parentId, ...norm, created_at: new Date().toISOString() })

export async function resolveCategory(poolId, name) {
  const cats = await db.categories.where('pool_id').equals(poolId).sortBy('id')
  if (name) {
    const hit = cats.find((c) => c.name.toLowerCase() === name.toLowerCase())
    return hit ? hit.id : db.categories.add({ pool_id: poolId, name })
  }
  return cats[0].id
}

// ---------- assets (images) ----------
async function sha256Hex(buf) {
  if (globalThis.crypto?.subtle) {
    const h = await crypto.subtle.digest('SHA-256', buf)
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  return `${buf.byteLength}-${Date.now()}-${Math.random()}`
}
// Call outside Dexie transactions (it awaits non-Dexie promises).
export async function storeAsset(filename, mime, data) {
  const sha = await sha256Hex(data)
  const hit = await db.assets.where('sha256').equals(sha).first()
  return hit ? hit.id : db.assets.add({ sha256: sha, filename, mime, data })
}
export const bufToB64 = (buf) => {
  const b = new Uint8Array(buf); let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000))
  return btoa(s)
}
export const b64ToBuf = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer }
export const assetIdsIn = (text) => [...new Set([...String(text).matchAll(ASSET_RE)].map((m) => Number(m[1])))]
export async function storeAssetsFromExport(assets) {
  const map = {}
  for (const [old, a] of Object.entries(assets || {})) map[Number(old)] = await storeAsset(a.filename, a.mime, b64ToBuf(a.data))
  return map
}

// ---------- forms (versions) ----------
// Forms rotate through question variations; per-item choice orders can apply to every form.
export async function generateVersions(examId, count, seed, options = {}) {
  return db.transaction('rw', db.exams, db.exam_items, db.questions, db.exam_versions, async () => {
    const exam = await db.exams.get(examId)
    const settings = { ...DEFAULT_SETTINGS, ...exam.settings,
      shuffle_questions: options.shuffleQuestions ?? exam.settings?.shuffle_questions ?? DEFAULT_SETTINGS.shuffle_questions,
      shuffle_options: options.shuffleOptions ?? exam.settings?.shuffle_options ?? DEFAULT_SETTINGS.shuffle_options }
    const allItems = await db.exam_items.where('exam_id').equals(examId).sortBy('position')
    const items = allItems.filter((i) => i.kind === 'question' && i.question_id)
    const labels = Array.from({ length: count }, (_, i) => LETTERS[i])
    const plans = Object.fromEntries(labels.map((l) => [l, { __question_orders: {} }]))
    let short = 0
    for (const it of items) {
      const base = it.snapshot?.base || await db.questions.get(it.question_id)
      if (!base) continue
      const kids = it.snapshot?.variations || (await db.questions.where('parent_id').equals(base.id).sortBy('id'))
      const cands = [base.id, ...shuffle(kids, rngFrom(`${seed}:slot:${it.id}`)).map((k) => k.id)]
      if (cands.length < count) short++
      for (let i = 0; i < labels.length; i++) {
        const qid = cands[i % cands.length]
        const entry = { qid }
        const q = qid === base.id ? base : kids.find((k) => k.id === qid) || await db.questions.get(qid)
        if ((it.payload?.choice_order || (i > 0 && settings.shuffle_options)) && OPTION_TYPES.includes(q.type)) {
          if (it.payload?.choice_order?.length === q.options.length) {
            entry.order = it.payload.choice_order.slice()
            plans[labels[i]][String(it.id)] = entry
            continue
          }
          entry.order = shuffle(q.options.map((_, k) => k), rngFrom(`${seed}:${labels[i]}:${qid}`))
        }
        plans[labels[i]][String(it.id)] = entry
      }
    }
    const partIds = [null, ...(exam.sections || []).map((section) => section.id)]
    for (const partId of partIds) {
      const partKey = partId ?? '__unassigned'
      const questionIds = allItems.filter((item) => item.kind === 'question' && (item.section_id ?? null) === partId).map((item) => item.id)
      for (let i = 0; i < labels.length; i++) {
        plans[labels[i]].__question_orders[partKey] = settings.shuffle_questions && i > 0
          ? shuffle(questionIds, rngFrom(`${seed}:${labels[i]}:part:${partKey}`)) : questionIds.slice()
      }
    }
    await db.exam_versions.where('exam_id').equals(examId).delete()
    for (const label of labels) await db.exam_versions.add({ exam_id: examId, label, seed, data: plans[label] })
    await db.exams.update(examId, { settings, forms_stale: false })
    return short
  })
}

// ---------- document: one result feeds preview, print view and Markdown ----------
export async function buildDocument(examId, versionId = null) {
  const exam = await db.exams.get(examId)
  if (!exam) throw new Error('Exam not found')
  const fm = { ...DEFAULT_FRONT, ...exam.front_matter }
  const settings = { ...DEFAULT_SETTINGS, ...exam.settings }
  let plan = {}
  let label = null
  if (versionId) {
    const v = await db.exam_versions.get(versionId)
    if (v && v.exam_id === examId) { plan = v.data; label = v.label }
  }
  const blocks = []
  let n = 0
  let total = 0
  const items = await db.exam_items.where('exam_id').equals(examId).sortBy('position')
  for (const it of items) {
    if (it.kind === 'question') {
      const entry = plan[String(it.id)] || {}
      let q = null
      for (const qid of [entry.qid, it.question_id]) {
        if (qid && it.snapshot) q = [it.snapshot.base, ...(it.snapshot.variations || [])].find((x) => x.id === qid) || null
        if (qid && !q) q = await db.questions.get(qid)
        if (q) break
      }
      if (!q) continue
      let opts = q.options
      let ans = q.answer
      const fixedOrder = it.payload?.choice_order
      const order = fixedOrder?.length === opts.length ? fixedOrder : entry.order
      if (order && OPTION_TYPES.includes(q.type) && order.length === opts.length) {
        opts = order.map((i) => opts[i])
        ans = q.type === 'mcq' ? (order.includes(ans) ? order.indexOf(ans) : null)
          : order.flatMap((orig, pos) => (ans.includes(orig) ? [pos] : []))
      }
      n++
      total += q.points
      blocks.push({ kind: 'question', item_id: it.id, base_id: it.question_id, number: n, id: q.id, type: q.type,
        body_md: q.body_md, options: opts, answer: ans, points: q.points, answer_lines: q.answer_lines,
        answer_space: q.answer_space, page_break_after_answer: q.page_break_after_answer,
        show_select_all_hint: q.show_select_all_hint })
    } else if (it.kind === 'instructions') blocks.push({ kind: 'instructions', item_id: it.id, body_md: it.payload?.text || '' })
    else if (it.kind === 'page_break') blocks.push({ kind: 'page_break', item_id: it.id })
  }
  const sections = exam.sections || []
  const makePart = (section, partBlocks, number = null) => ({ id: section?.id ?? null, title: section?.title || '', number, blocks: partBlocks })
  const parts = []
  const unassigned = blocks.filter((b) => items.find((it) => it.id === b.item_id)?.section_id == null)
  if (unassigned.length || !sections.length) parts.push(makePart(null, unassigned))
  for (const [sectionIndex, section] of sections.entries()) {
    const sectionBlocks = blocks.filter((b) => items.find((it) => it.id === b.item_id)?.section_id === section.id)
    const order = plan.__question_orders?.[section.id]
    if (order?.length) {
      const questions = order.map((itemId) => sectionBlocks.find((block) => block.item_id === itemId)).filter((block) => block?.kind === 'question')
      let nextQuestion = 0
      parts.push(makePart(section, sectionBlocks.map((block) => block.kind === 'question' ? questions[nextQuestion++] || block : block), sectionIndex + 1))
    } else parts.push(makePart(section, sectionBlocks, sectionIndex + 1))
  }
  const unassignedOrder = plan.__question_orders?.__unassigned
  if (unassignedOrder?.length && parts[0]?.id == null) {
    const partBlocks = parts[0].blocks
    const questions = unassignedOrder.map((itemId) => partBlocks.find((block) => block.item_id === itemId)).filter((block) => block?.kind === 'question')
    let nextQuestion = 0
    parts[0].blocks = partBlocks.map((block) => block.kind === 'question' ? questions[nextQuestion++] || block : block)
  }
  let displayNumber = 0
  for (const part of parts) for (const block of part.blocks) if (block.kind === 'question') block.number = ++displayNumber
  return { exam: { id: exam.id, title: exam.title }, front_matter: fm, settings, version: label, total_points: total, blocks, parts }
}

export function partTitle(part) {
  const title = String(part?.title || '').replace(/^part\s+\d+\s*(?:[—:-]\s*)?/i, '').trim()
  return part?.number ? `Part ${part.number}${title ? ` — ${title}` : ''}` : title
}

export function answerText(b, settings = {}) {
  const a = b.answer
  if (b.type === 'mcq') return Number.isInteger(a) ? answerOptionLabel(a, settings.option_label_style) : '?'
  if (b.type === 'mcq_multi') return (a || []).map((i) => answerOptionLabel(i, settings.option_label_style)).join(', ')
  if (b.type === 'tf') return a ? 'True' : 'False'
  if (b.type === 'fill_blank') return (a || []).join(' | ')
  return a || ''
}

export async function toMarkdown(doc, key = false) {
  const fm = doc.front_matter
  const st = doc.settings
  const ids = assetIdsIn(JSON.stringify(doc))
  if (fm.logo_asset) ids.push(fm.logo_asset)
  const names = {}
  for (const id of new Set(ids)) {
    const a = await db.assets.get(id)
    names[id] = `${id}${a ? (a.filename.match(/\.[^.]+$/) || [''])[0] : ''}`
  }
  const rw = (s) => String(s || '').replace(ASSET_RE, (_, id) => `assets/${names[id] || id}`)
  const L = []
  if (fm.logo_asset) L.push(`![logo](assets/${names[fm.logo_asset]})`, '')
  L.push(`# ${doc.exam.title}`)
  const course = [fm.course_code, fm.course_name].filter(Boolean).join(' — ')
  if (course) L.push('', `**${course}**`)
  const tag = (doc.version ? `Form ${doc.version}` : '') + (key ? ' — ANSWER KEY' : '')
  if (tag.trim()) L.push('', `**${tag.replace(/^[ —]+|[ —]+$/g, '')}**`)
  L.push('')
  for (const [k, v] of [['Term', fm.term], ['Date', fm.date], ['Duration', fm.duration], ['Instructor', fm.instructor],
    ['Total marks', fm.total_marks || fmt(doc.total_points)]]) if (v) L.push(`- **${k}:** ${v}`)
  if (st.student_fields && !key) L.push('', 'Name: ______________________________  Student ID: ________________')
  if (fm.instructions_md.trim()) L.push('', rw(fm.instructions_md).trim())
  L.push('', '---', '')
  const PB = '<div style="page-break-after: always;"></div>'
  if (st.front_page_separate) L.push(PB, '')
  const exportBlocks = []
  for (const part of (doc.parts || [{ id: null, title: '', blocks: doc.blocks }])) {
    if (part.id) exportBlocks.push({ kind: 'part_heading', title: partTitle(part) })
    exportBlocks.push(...part.blocks)
  }
  for (const b of exportBlocks) {
    if (b.kind === 'part_heading') { L.push(`## ${b.title}`, ''); continue }
    if (b.kind === 'page_break') L.push(PB, '')
    else if (b.kind === 'instructions') L.push(rw(b.body_md).trim(), '')
    else {
      const marks = st.show_points ? ` *(${fmt(b.points)} mark${b.points === 1 ? '' : 's'})*` : ''
      L.push(`**${questionNumber(b.number, st)}**${marks}`, '', rw(b.body_md).trim(), '')
      if (OPTION_TYPES.includes(b.type)) {
        if (b.type === 'mcq_multi' && b.show_select_all_hint !== false) L.push('*Select all that apply.*', '')
        b.options.forEach((o, i) => L.push(`- **${optionLabel(i, st.option_label_style)}** ${rw(o)}`))
        L.push('')
      } else if (b.type === 'tf') L.push('☐ True  ☐ False', '')
      if (key) {
        if (b.type === 'essay') L.push('> **Model answer:**', '>', ...rw(b.answer).split('\n').map((ln) => '> ' + ln), '')
        else L.push(`**Answer:** ${answerText(b, st)}`, '')
      }
      if (!key && b.type === 'essay') {
        const lines = Math.max(1, Number(b.answer_lines) || st.essay_lines || 8)
        if (b.answer_space === 'blank') L.push(`<div style="height:${lines * 1.7}em"></div>`, '')
        else L.push(Array.from({ length: lines }, () => '____________________________________________________________  ').join('  \n'), '')
      }
    }
  }
  return L.join('\n').trimEnd() + '\n'
}

// ---------- import (Markdown) ----------
const META_RE = /^(type|points|category|tags|variation)\s*:\s*(.*)$/i
const OPT_RE = /^\s*[-*]\s*\[( |x|X)\]\s*(.*)$/
const ANS_RE = /^answer\s*:\s*(.*)$/i

export function parseMarkdownImport(text) {
  const out = []
  for (let raw of text.trim().split(/\n\s*-{3,}\s*(?:\n|$)/)) {
    raw = raw.trim()
    if (!raw) continue
    const lines = raw.split('\n')
    const meta = {}
    let i = 0
    for (; i < lines.length; i++) {
      const m = META_RE.exec(lines[i].trim())
      if (!m) break
      meta[m[1].toLowerCase()] = m[2].trim()
    }
    const body = []; const opts = []; const correct = []; let ans = []; let inAns = false
    for (const ln of lines.slice(i)) {
      let m = OPT_RE.exec(ln)
      if (m && !inAns) { opts.push(m[2].trim()); if (m[1].toLowerCase() === 'x') correct.push(opts.length - 1); continue }
      m = ANS_RE.exec(ln.trim())
      if (m && !inAns) { inAns = true; ans = [m[1]]; continue }
      ;(inAns ? ans : body).push(ln)
    }
    const bodyMd = body.join('\n').trim()
    const ansText = ans.join('\n').trim()
    let t = (meta.type || '').toLowerCase().replace('-', '_')
    if (!t) {
      if (opts.length) t = correct.length > 1 ? 'mcq_multi' : 'mcq'
      else if (['true', 'false'].includes(ansText.toLowerCase())) t = 'tf'
      else if (bodyMd.includes('____')) t = 'fill_blank'
      else t = 'essay'
    }
    const q = { type: t, body_md: bodyMd, options: opts, points: meta.points || 1,
      tags: (meta.tags || '').split(',').map((x) => x.trim()).filter(Boolean), category: meta.category || '',
      is_variation: ['1', 'true', 'yes'].includes((meta.variation || '').toLowerCase()) }
    if (t === 'mcq') q.answer = correct.length ? correct[0] : null
    else if (t === 'mcq_multi') q.answer = correct
    else if (t === 'tf') q.answer = ansText.toLowerCase().startsWith('t')
    else q.answer = ansText
    out.push(q)
  }
  return out
}

// Run inside a Dexie transaction on questions + categories so a bad item rolls everything back.
export async function importQuestions(poolId, items, assetMap = {}) {
  const remap = (s) => String(s).replace(ASSET_RE, (_, id) => `asset:${assetMap[Number(id)] ?? id}`)
  let parents = 0; let variations = 0; let last = null
  const add = async (item, parent) => {
    const it = { ...item, body_md: remap(item.body_md ?? ''), options: (item.options || []).map(remap) }
    if (it.type === 'essay' && typeof it.answer === 'string') it.answer = remap(it.answer)
    const norm = normalizeQuestion(it)
    if (parent) return [await insertQuestion(poolId, parent[1], norm, parent[0]), parent[1]]
    const cat = await resolveCategory(poolId, item.category)
    return [await insertQuestion(poolId, cat, norm), cat]
  }
  for (const [idx, item] of items.entries()) {
    try {
      if (item.is_variation) {
        if (!last) throw new Error('a variation must follow the question it belongs to')
        await add(item, last); variations++; continue
      }
      last = await add(item, null); parents++
      for (const v of item.variations || []) { await add({ ...v, type: v.type || item.type }, last); variations++ }
    } catch (e) { throw new Error(`Question ${idx + 1}: ${e.message}`) }
  }
  return { questions: parents, variations }
}

// ---------- pool export ----------
export async function exportPool(poolId, categoryId = null) {
  const pool = await db.pools.get(poolId)
  const cats = await db.categories.where('pool_id').equals(poolId).toArray()
  const selectedCategory = categoryId == null ? null : cats.find((c) => c.id === Number(categoryId))
  if (categoryId != null && !selectedCategory) throw new Error('Category not found.')
  const catName = Object.fromEntries(cats.map((c) => [c.id, c.name]))
  const all = await db.questions.where('pool_id').equals(poolId).sortBy('id')
  const clean = (q) => ({ type: q.type, body_md: q.body_md, options: q.options, answer: q.answer, points: q.points, tags: q.tags,
    ...(q.type === 'mcq_multi' ? { show_select_all_hint: q.show_select_all_hint } : {}),
    ...(q.type === 'essay' ? { answer_lines: q.answer_lines, answer_space: q.answer_space, page_break_after_answer: q.page_break_after_answer } : {}) })
  const questions = all.filter((q) => q.parent_id == null && (!selectedCategory || q.category_id === selectedCategory.id)).map((p) => ({
    ...clean(p), category: catName[p.category_id], variations: all.filter((v) => v.parent_id === p.id).map(clean),
  }))
  const assets = {}
  for (const id of assetIdsIn(JSON.stringify(questions))) {
    const a = await db.assets.get(id)
    if (a) assets[id] = { filename: a.filename, mime: a.mime, data: bufToB64(a.data) }
  }
  return { format: 'exam-maker-pool', version: 1, name: selectedCategory ? `${pool.name} - ${selectedCategory.name}` : pool.name, categories: (selectedCategory ? [selectedCategory] : cats).map((c) => c.name).sort(), questions, assets }
}
