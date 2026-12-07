import MarkdownIt from 'markdown-it'
import texmath from 'markdown-it-texmath'
import katex from 'katex'
import hljs from 'highlight.js/lib/common'
import { assetUrl } from './assets'

const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight(code, lang) {
    try { if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang }).value } catch {}
    return ''
  },
}).use(texmath, { engine: katex, delimiters: 'dollars' })

// asset:12 -> object URL of the image stored in IndexedDB
const defaultImage = md.renderer.rules.image
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const t = tokens[idx]
  const m = /^asset:(\d+)$/.exec(t.attrGet('src') || '')
  if (m) t.attrSet('src', assetUrl(Number(m[1])))
  return defaultImage(tokens, idx, options, env, self)
}

export const renderMd = (s) => md.render(s || '')
export const renderInline = (s) => md.renderInline(s || '')
// One-line preview for lists: first text line, images replaced, math/inline code rendered.
export function rowPreview(s, n = 220) {
  const line = (s || '').split('\n').find((l) => l.trim() && !l.trim().startsWith('```')) || ''
  const text = line.replace(/!\[[^\]]*\]\([^)]*\)/g, '[image]').slice(0, n)
  return md.renderInline(text)
}
export const plain = (s, n = 90) => (s || '').replace(/[`$*_#>\[\]!]/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
