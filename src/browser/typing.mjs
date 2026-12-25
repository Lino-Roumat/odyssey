// What happens under an address field while someone types, in the menu and on the homepage: the rows, the arrow keys and Enter.
import { h, icon, picture } from './parts.mjs'

const NOTES = { tab: 'Open tab', bookmark: 'Bookmark', history: 'Visited' }
const ICONS = { go: 'globe', search: 'search', bookmark: 'star', history: 'clock' }

/** The arrow keys go over the rows of a list, and from the first one back to the field. */
export function walkRows (list, input) {
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...list.querySelectorAll('.open, .item:not(.pair)')]
    const next = all.indexOf(e.target.closest('.pair')?.querySelector('.open') ?? e.target) + (e.key === 'ArrowDown' ? 1 : -1)
    if (next < 0) input.focus()
    else all[Math.min(next, all.length - 1)]?.focus()
  })
}

/**
 * `quiet` runs when nothing is typed any more, and fills the list with something else or with nothing.
 * `enter` can do something of its own with Enter, and then answers true. `down` is the arrow down while there are no rows.
 */
export function followTyping ({ input, list, send, quiet, enter = () => false, down = () => {} }) {
  let rows = null // suggestions, once something is typed
  let active = 0
  let asked = 0

  const run = (r, inNewTab) => {
    if (r.kind === 'tab') send('selectTab', r.id)
    else send('open', { url: r.url, inNewTab })
  }
  const mark = () => [...list.children].forEach((e, i) => { e.setAttribute('aria-selected', String(i === active)); if (i === active) e.scrollIntoView({ block: 'nearest' }) })
  const drawRows = () => {
    list.replaceChildren(...rows.map((r) => h('button', { class: 'item', tabindex: '-1', onclick: (e) => run(r, e.ctrlKey || e.metaKey) },
      r.kind === 'tab' ? picture(r.icon) : icon(ICONS[r.kind]),
      h('span', { class: 'cut' }, r.title),
      r.site ? h('span', { class: 'cut site' }, r.site) : null,
      h('small', {}, r.note ?? NOTES[r.kind]))))
    mark()
  }
  /** Reads the field again. */
  const look = async () => {
    const mine = ++asked
    if (!input.value.trim()) { rows = null; quiet(); return }
    const found = await send('suggest', input.value)
    if (mine !== asked) return
    rows = found
    active = 0
    drawRows()
  }

  input.addEventListener('input', look)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      asked++ // rows that are still on their way are too late
      // the rows can be one letter behind fast fingers, so the first row is always read from the field itself
      if (rows && active > 0) run(rows[active], e.altKey)
      else if (!enter()) send('go', { text: input.value, inNewTab: e.altKey })
    } else if (rows && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      mark()
    } else if (!rows && e.key === 'ArrowDown') {
      e.preventDefault()
      down()
    }
  })
  return { look, get on () { return rows !== null } }
}
