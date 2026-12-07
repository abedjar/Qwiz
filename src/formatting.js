const FONT_STACKS = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: 'Arial, "Helvetica Neue", sans-serif',
}

export const DEFAULT_APPEARANCE_SETTINGS = Object.freeze({
  question_font_family: 'serif', question_font_size: 11, question_line_spacing: 1.5, question_spacing: 1.1,
  question_number_style: 'period', question_prefix: '', option_label_style: 'upper', code_background: '#f4f5f8',
})

export function pageMargin(settings, key, fallback) {
  const raw = settings?.[key]
  const value = raw == null || raw === '' || !Number.isFinite(Number(raw)) ? fallback : Number(raw)
  return Math.max(0.25, Math.min(1.5, value))
}

export function appearanceVars(settings = {}) {
  return {
    '--exam-font-family': FONT_STACKS[settings.question_font_family] || FONT_STACKS.serif,
    '--exam-font-size': `${settings.question_font_size ?? 11}pt`,
    '--exam-line-height': settings.question_line_spacing ?? 1.5,
    '--exam-question-spacing': `${settings.question_spacing ?? 1.1}em`,
    '--exam-code-background': settings.code_background || '#f4f5f8',
    '--exam-margin-top': `${pageMargin(settings, 'page_margin_top', 0.75)}in`,
    '--exam-margin-right': `${pageMargin(settings, 'page_margin_right', 0.8)}in`,
    '--exam-margin-bottom': `${pageMargin(settings, 'page_margin_bottom', 0.85)}in`,
    '--exam-margin-left': `${pageMargin(settings, 'page_margin_left', 0.8)}in`,
  }
}

export function optionCode(index, style = 'upper') {
  if (style === 'number') return String(index + 1)
  const letter = String.fromCharCode(65 + index)
  return style === 'lower' ? letter.toLowerCase() : letter
}

export function optionLabel(index, style = 'upper') {
  const code = optionCode(index, style === 'paren' ? 'upper' : style)
  return style === 'paren' ? `(${code})` : `${code}.`
}

export function answerOptionLabel(index, style = 'upper') {
  return optionCode(index, style === 'paren' ? 'upper' : style)
}

export function questionNumber(number, settings = {}) {
  if (!number) return ''
  const value = `${settings.question_prefix || ''}${number}`
  if (settings.question_number_style === 'paren') return `${value})`
  if (settings.question_number_style === 'wrapped') return `(${value})`
  return `${value}.`
}
