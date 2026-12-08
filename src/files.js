// Everything that produces a downloadable file. Each function returns { blob, filename }.
import { zipSync, strToU8 } from 'fflate'
import { db } from './db'
import * as L from './logic'

const slug = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'exam'
const text = (s, type) => new Blob([s], { type })
const fileName = (doc, key, ext) => slug(doc.exam.title) + (doc.version ? `_form${doc.version}` : '') + (key ? '_key' : '') + ext

export async function exportExamMarkdown(examId, versionId, key) {
  const doc = await L.buildDocument(examId, versionId || null)
  return { blob: text(await L.toMarkdown(doc, !!key), 'text/markdown'), filename: fileName(doc, key, '.md') }
}

export async function exportExamZip(examId) {
  const versions = await db.exam_versions.where('exam_id').equals(examId).sortBy('label')
  const files = {}
  const assetIds = new Set()
  let title = 'exam'
  for (const v of versions.length ? versions : [null]) {
    for (const key of [false, true]) {
      const doc = await L.buildDocument(examId, v?.id ?? null)
      title = slug(doc.exam.title)
      const md = await L.toMarkdown(doc, key)
      files[fileName(doc, key, '.md')] = strToU8(md)
      L.assetIdsIn(JSON.stringify(doc)).forEach((i) => assetIds.add(i))
      if (doc.front_matter.logo_asset) assetIds.add(doc.front_matter.logo_asset)
    }
  }
  for (const id of assetIds) {
    const a = await db.assets.get(id)
    if (a) files[`assets/${id}${(a.filename.match(/\.[^.]+$/) || [''])[0]}`] = new Uint8Array(a.data)
  }
  return { blob: new Blob([zipSync(files)], { type: 'application/zip' }), filename: `${title}_markdown.zip` }
}

export async function exportPoolFile(poolId, categoryId = null) {
  const data = await L.exportPool(poolId, categoryId)
  return { blob: text(JSON.stringify(data, null, 2), 'application/json'), filename: `${slug(data.name)}.pool.json` }
}

// ---- whole-database backup / restore ----
const TABLES = ['pools', 'categories', 'questions', 'exams', 'exam_groups', 'exam_items', 'exam_versions']

export async function exportBackup() {
  const tables = {}
  for (const t of TABLES) tables[t] = await db[t].toArray()
  const assets = (await db.assets.toArray()).map((a) => ({ ...a, data: L.bufToB64(a.data) }))
  const data = { format: 'exam-maker-backup', version: 1, exported_at: new Date().toISOString(), tables, assets }
  const stamp = new Date().toISOString().slice(0, 10)
  return { blob: text(JSON.stringify(data), 'application/json'), filename: `exam-maker-backup-${stamp}.json` }
}

export async function importBackup(file) {
  let data
  try { data = JSON.parse(await file.text()) } catch { throw new Error('That file is not a valid backup.') }
  if (data.format !== 'exam-maker-backup') throw new Error('That file is not a Qwiz backup.')
  const assets = data.assets.map((a) => ({ ...a, data: L.b64ToBuf(a.data) }))
  await db.transaction('rw', [...TABLES.map((t) => db[t]), db.assets], async () => {
    for (const t of TABLES) { await db[t].clear(); await db[t].bulkAdd(data.tables[t] || []) }
    await db.assets.clear(); await db.assets.bulkAdd(assets)
  })
}
