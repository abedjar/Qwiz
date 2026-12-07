// First-run sample content: three pools (written in the Markdown import format) and one sample exam.
import { db } from './db'
import { api } from './api'
import * as L from './logic'
import ds2 from './seed/data-structures-ii.md?raw'
import web from './seed/internet-tools.md?raw'
import ds1 from './seed/data-structures-i.md?raw'

const POOLS = [
  { name: 'Data Structures II', text: ds2 },
  { name: 'Internet Tools & Web Development', text: web },
  { name: 'Data Structures I', text: ds1 },
]
const SAMPLE_EXAM = 'COSC 2006 Midterm (sample)'

export async function loadSamples() {
  let added = 0
  for (const p of POOLS) {
    if (await db.pools.where('name').equals(p.name).count()) continue
    const poolId = await L.createPool(p.name)
    await db.transaction('rw', db.questions, db.categories, () => L.importQuestions(poolId, L.parseMarkdownImport(p.text)))
    // drop the default "General" category when the import filled the pool with named ones
    const general = (await db.categories.where('pool_id').equals(poolId).toArray()).find((c) => c.name === 'General')
    if (general && !(await db.questions.where('category_id').equals(general.id).count())) await db.categories.delete(general.id)
    added++
  }
  const ds1Pool = await db.pools.where('name').equals('Data Structures I').first()
  if (ds1Pool && !(await db.exams.where('title').equals(SAMPLE_EXAM).count())) await seedExam(ds1Pool.id)
  return added
}

async function seedExam(poolId) {
  const exam = await api.post('/exams', {
    title: SAMPLE_EXAM,
    front_matter: { course_code: 'COSC 2006', course_name: 'Data Structures I', term: 'Fall 2026', date: 'October 20, 2026', duration: '90 minutes',
      instructions_md: 'No calculators or notes. Answer **all** questions.' },
  })
  const qs = await api.get(`/pools/${poolId}/questions`)
  const byCat = await api.get(`/pools/${poolId}`)
  const ids = (name) => { const c = byCat.categories.find((x) => x.name === name); return qs.filter((q) => q.category_id === c.id).map((q) => q.id) }
  const chosen = [...ids('Complexity').slice(0, 3), ...ids('Arrays & Linked Lists').slice(0, 2), ...ids('Stacks & Queues').slice(0, 3)]
  const items = [{ kind: 'instructions', payload: { text: 'Part A: multiple choice and short answer.' } }]
  chosen.forEach((id, i) => { if (i === 5) items.push({ kind: 'page_break' }); items.push({ kind: 'question', question_id: id }) })
  await api.put(`/exams/${exam.id}/items`, items)
  await api.post(`/exams/${exam.id}/versions/generate`, { count: 3, seed: 2026 })
}

export async function seedIfEmpty() {
  if (await db.meta.get('seeded')) return
  if ((await db.pools.count()) === 0) await loadSamples()
  await db.meta.put({ key: 'seeded', value: true })
}
