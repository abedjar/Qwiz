import Dexie from 'dexie'

// Everything lives in the browser's IndexedDB. Records keep the same snake_case shape the UI already uses.
// Only the listed fields are indexed; other properties are stored but not searchable by index.
export const db = new Dexie('exam-maker')

db.version(1).stores({
  pools: '++id, name',
  categories: '++id, pool_id',
  questions: '++id, pool_id, category_id, parent_id',   // parent_id set => this question is a variation
  assets: '++id, &sha256',                               // images; bytes stored as ArrayBuffer in `data`
  exams: '++id, title',
  exam_items: '++id, exam_id, question_id',              // ordered by `position`
  exam_versions: '++id, exam_id',                        // generated forms: { label, seed, data }
  meta: 'key',
})

db.version(2).stores({
  pools: '++id, name',
  categories: '++id, pool_id',
  questions: '++id, pool_id, category_id, parent_id',
  assets: '++id, &sha256',
  exams: '++id, title, group_id',
  exam_items: '++id, exam_id, question_id',
  exam_versions: '++id, exam_id',
  exam_groups: '++id, name, sort_order',
  meta: 'key',
})
