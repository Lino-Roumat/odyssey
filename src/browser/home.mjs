// The homepage: what a tab shows while it has no website. One large field, and the person's own websites under it.
import { h, icon, iconButton, picture } from './parts.mjs'
import { followTyping, walkRows } from './typing.mjs'

export function makeHome (root, send) {
  let state = null // { tab, private, news, others }, or null while a website is on screen. `others` are the open tabs that can be put here, beside another tab.
  let undo = null // what was just taken away: { text, run }
  const typed = new Map() // each tab keeps what was typed in it

  const input = h('input', { type: 'text', 'aria-label': 'Address or search', placeholder: 'Type an address or search', spellcheck: 'false', autocomplete: 'off' })
  const list = h('div', { class: 'list' })
  const note = h('p', { class: 'note', role: 'status' })
  const cells = h('div', { class: 'cells' })
  const home = h('main', { class: 'home', 'aria-label': 'Homepage', hidden: true }, h('label', { class: 'ask' }, input), list, h('div', { class: 'sites' }, note, cells))
  root.append(home)

  const drawOthers = () => {
    const held = [...list.children].indexOf(root.activeElement)
    list.replaceChildren(...(state?.others.length
      ? [h('h3', {}, 'Or choose an open tab'), ...state.others.map((t) => h('button', { class: 'item', onclick: () => send('selectTab', t.id) }, picture(t.icon, t.loading), h('span', { class: 'cut' }, t.title), h('small', { class: 'cut' }, t.site)))]
      : []))
    if (held >= 0) (list.children[held] ?? input).focus()
  }
  const typing = followTyping({ input, list, send, quiet: drawOthers, down: () => (list.querySelector('.item') ?? cells.querySelector('.open'))?.focus() })
  walkRows(list, input)
  home.addEventListener('mousedown', () => send('useHome')) // it can be beside the tab that has the keyboard
  input.addEventListener('input', () => typed.set(state.tab, input.value))
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') typed.delete(state.tab)
    if (e.key !== 'Escape' || !input.value) return
    typed.delete(state.tab)
    input.value = ''
    typing.look()
  })

  // ---- the websites ---------------------------------------------------------------

  function cell (x) {
    const go = (e) => send('open', { url: x.url, behind: e.button === 1 || e.ctrlKey || e.metaKey })
    const take = (text, run, back) => async () => { undo = { text, run: back }; await run(); fill(); input.focus() }
    return h('div', { class: 'cell' },
      h('button', { class: 'open', title: x.title, onclick: go, onauxclick: (e) => { if (e.button === 1) go(e) } },
        h('span', { class: 'fav' }, x.icon ? h('img', { src: x.icon, alt: '' }) : icon('globe', 20)), h('b', { class: 'cut' }, x.title), h('span', { class: 'cut muted' }, x.site)),
      h('div', { class: 'tools' }, x.starred
        ? iconButton('starred', `Remove the bookmark ${x.title}`, take(`${x.title} is no longer a bookmark.`, () => send('removeBookmark', x.url), () => send('addBookmark', x)))
        : [iconButton('star', `Bookmark ${x.title}`, () => send('addBookmark', x)),
            iconButton('close', `Hide ${x.site}`, take(`${x.site} is hidden.`, () => send('hideSite', x.site), () => send('showSite', x.site)), { size: 14 })]))
  }

  let asked = 0
  async function fill () {
    const mine = ++asked
    const all = state.private ? [] : await send('homeSites')
    if (mine !== asked || !state) return
    const held = [...cells.querySelectorAll('button')].indexOf(root.activeElement)
    cells.replaceChildren(...all.map(cell))
    if (held >= 0) (cells.querySelectorAll('button')[held] ?? input).focus()
    if (undo) note.replaceChildren(undo.text, h('button', { class: 'quiet', onclick: async () => { const { run } = undo; undo = null; await run(); fill(); input.focus() } }, 'Undo'))
    else {
      note.replaceChildren(state.private
        ? 'Pages you open here are not kept in your history.'
        : !all.length
            ? 'The websites you visit most will appear here. Pages you mark with the star come first.'
            : all.some((x) => x.starred) ? '' : 'Pages you mark with the star come first.')
    }
  }

  // the arrow keys walk over the cells as they lie on the screen, and from the top row back to the field
  cells.addEventListener('keydown', (e) => {
    const wide = getComputedStyle(cells).gridTemplateColumns.split(' ').length
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -wide, ArrowDown: wide }[e.key]
    if (!step) return
    e.preventDefault()
    const all = [...cells.querySelectorAll('.open')]
    const next = all.indexOf(e.target.closest('.cell').querySelector('.open')) + step
    if (next < 0) input.focus()
    else all[next]?.focus()
  })
  home.addEventListener('contextmenu', (e) => { if (e.target !== input) e.preventDefault() })

  return {
    draw (next, place) {
      for (const side of ['top', 'right', 'bottom', 'left']) home.style[side] = place?.[side] ?? ''
      if (JSON.stringify(next) === JSON.stringify(state)) return
      const other = next?.tab !== state?.tab // another tab, or a website was here
      const sites = other || next?.news !== state?.news
      state = next
      home.hidden = !state
      if (!state) return
      if (other) {
        undo = null
        input.value = typed.get(state.tab) ?? ''
        typing.look()
      } else if (!typing.on) drawOthers()
      if (sites) fill()
    },
    focus () { input.focus(); input.select() }
  }
}
