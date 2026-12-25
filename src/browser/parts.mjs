// Line icons on a 24 grid with a 1.6 line, and a short way to make elements. Text from websites only ever goes in as text.
const LINES = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  down: '<path d="M7 10l5 5 5-5"/>',
  up: '<path d="M7 14l5-5 5 5"/>',
  left: '<path d="M14 7l-5 5 5 5"/>',
  right: '<path d="M10 7l5 5-5 5"/>',
  redo: '<path d="M5 12a7 7 0 1 0 2.1-5L5 9M5 4.5V9h4.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-1h-11v11h1"/>',
  pen: '<path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5z"/>',
  file: '<path d="M6 3.5h8l4.5 4.5v12.5h-12.5zM14 3.5v4.5h4.5"/>',
  web: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
  code: '<path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>',
  save: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4.5 19.5h15"/>',
  split: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15"/>',
  corner: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path fill="currentColor" d="M12.5 12.5h4.5v3.5h-4.5z"/>',
  minimize: '<path d="M6 12h12"/>',
  maximize: '<rect x="6.5" y="6.5" width="11" height="11"/>',
  restore: '<rect x="6" y="9" width="9" height="9"/><path d="M9 9V6h9v9h-3"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.2"/>',
  star: '<path d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  starred: '<path fill="currentColor" d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  shield: '<path d="M12 3.5l7 2.5v5.5c0 4.5-2.8 7.4-7 9-4.2-1.6-7-4.5-7-9V6z"/>',
  puzzle: '<path d="M9.5 6.5a2.2 2.2 0 1 1 4.4 0h4.6v4.6a2.2 2.2 0 1 0 0 4.4v4h-13v-13z"/>',
  private: '<path d="M3.5 12c2.2-4 5-6 8.5-6s6.3 2 8.5 6c-2.2 4-5 6-8.5 6s-6.3-2-8.5-6zM5.5 19.5l13-15"/>',
  print: '<path d="M7.5 8.5V4h9v4.5M7.5 16.5h-3v-8h15v8h-3M7.5 14h9v6h-9z"/>',
  cut: '<circle cx="7" cy="7" r="2.5"/><circle cx="7" cy="17" r="2.5"/><path d="M9.2 8.3L19 17M9.2 15.7L19 7"/>'
}

const drawn = new Map()

export function icon (name, size = 16) {
  if (!drawn.has(name)) drawn.set(name, new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${LINES[name]}</svg>`, 'image/svg+xml').documentElement)
  const svg = document.importNode(drawn.get(name), true)
  svg.setAttribute('width', size)
  svg.setAttribute('height', size)
  return svg
}

/** h('button', { class: 'item', onclick: run }, icon('plus'), 'New tab') */
export function h (tag, about = {}, ...inside) {
  const element = document.createElement(tag)
  if (tag === 'button') element.type = 'button'
  for (const [name, value] of Object.entries(about)) {
    if (value === null || value === undefined || value === false) continue
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value)
    else element.setAttribute(name, value === true ? '' : value)
  }
  element.append(...inside.flat().filter((x) => x !== null && x !== undefined && x !== false))
  return element
}

export const iconButton = (name, label, run, { size = 16, ...about } = {}) => h('button', { class: 'icon-button', 'aria-label': label, title: label, onclick: run, ...about }, icon(name, size))

/** A website's own small picture, the blinking square while it loads, or a plain globe. */
export function picture (src, loading) {
  const place = h('span', { class: 'fav' })
  if (loading) place.append(h('span', { class: 'busy', title: 'Loading' }))
  else if (src) place.append(h('img', { src, alt: '', onerror: (e) => e.target.replaceWith(icon('globe')) }))
  else place.append(icon('globe'))
  return place
}
