import type { UnitKind } from '@/types'

/** Unit glyphs: the shape carries the unit kind, fill/outline carries the state. */
const SHAPES: Record<UnitKind, string> = {
  drone: '<path d="M8 1l7 7-7 7-7-7z"/>',
  tractor: '<rect x="2" y="2" width="12" height="12" rx="2"/>',
  combine: '<path d="M8 0.8l6.8 3.9v6.6L8 15.2l-6.8-3.9V4.7z"/>',
}

export function unitMarkerEl(kind: UnitKind, label: string, onClick: () => void): HTMLElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'um'
  el.dataset.kind = kind
  el.setAttribute('aria-label', label)
  el.innerHTML = `<svg viewBox="0 0 16 16" width="${kind === 'drone' ? 12 : 14}" height="${kind === 'drone' ? 12 : 14}" aria-hidden="true">${SHAPES[kind]}</svg><span class="um__label">${label}</span>`
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  return el
}

export function siteMarkerEl(label: string, glyph: 'base' | 'refill'): HTMLElement {
  const el = document.createElement('div')
  el.className = 'site'
  el.innerHTML =
    glyph === 'base'
      ? `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#171b21" stroke="#adb5c1" stroke-width="1.2"/><path d="M5 11h12M11 5v12" stroke="#adb5c1" stroke-width="1.2"/></svg><span>${label}</span>`
      : `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="3" fill="#171b21" stroke="#f0f2f5" stroke-width="1.2"/><path d="M10 5v10M5 10h10" stroke="#f0f2f5" stroke-width="1.2"/></svg><span>${label}</span>`
  return el
}
