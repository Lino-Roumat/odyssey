// Everything that floats: the address and the tabs, the lists behind them, and find.
import { h, icon, iconButton, picture } from './parts.mjs'

const CTRL = navigator.platform.startsWith('Mac') ? 'Cmd' : 'Ctrl'

export function makePanel (root, send) {
  let state = null // what the window said last
  let turn = null // which opening of the menu is on screen
  let view = null // { root, update } of that opening
  let seen = '' // what is drawn now
  const over = h('div', { class: 'over', hidden: true })
  root.append(over)

  const row = (name, text, run, keys, more = {}) => h('button', { class: 'item', onclick: run, ...more }, icon(name), text, keys ? h('small', {}, keys) : null)
  const openView = (name) => () => send('openPanel', name)

  function draw (next) {
    // only a real change is drawn, so a button is never replaced under the mouse
    const now = JSON.stringify(next)
    if (now === seen) return
    seen = now
    state = next
    over.hidden = !state
    if (!state) { turn = null; view = null; over.replaceChildren(); return }
    if (state.turn !== turn) {
      turn = state.turn
      view = VIEWS[state.mode]()
      over.replaceChildren(view.root)
      view.start?.()
    } else view.update?.()
  }

  // ---- address and tabs ----------------------------------------------------------

  function home () {
    const list = h('div', { class: 'list' })
    const foot = h('div', { class: 'foot' })
    const star = h('span')
    let rows = null // suggestions, once something is typed
    let active = 0
    let asked = 0

    const input = h('input', { type: 'text', 'aria-label': 'Address or search', placeholder: 'Type an address or search', spellcheck: 'false', autocomplete: 'off' })
    input.value = state.address

    const run = (r, inNewTab) => {
      if (r.kind === 'tab') send('selectTab', r.id)
      else send('open', { url: r.url, inNewTab })
    }
    const mark = () => [...list.children].forEach((e, i) => { e.setAttribute('aria-selected', String(i === active)); if (i === active) e.scrollIntoView({ block: 'nearest' }) })

    const NOTES = { tab: 'Open tab', bookmark: 'Bookmark', history: 'Visited' }
    const ICONS = { go: 'globe', search: 'search', bookmark: 'star', history: 'clock' }
    const drawRows = () => {
      list.replaceChildren(...rows.map((r) => h('button', { class: 'item', tabindex: '-1', onclick: (e) => run(r, e.ctrlKey || e.metaKey) },
        r.kind === 'tab' ? picture(r.icon) : icon(ICONS[r.kind]),
        h('span', { class: 'cut' }, r.title),
        r.site ? h('span', { class: 'cut site' }, r.site) : null,
        h('small', {}, r.note ?? NOTES[r.kind]))))
      mark()
    }
    const drawTabs = () => {
      list.replaceChildren(
        h('h3', {}, 'Open tabs'),
        ...state.tabs.map((t) => h('div', { class: 'item pair', 'aria-current': String(t.current), onauxclick: (e) => { if (e.button === 1) send('closeTab', t.id) } },
          h('button', { class: 'open', onclick: () => send('selectTab', t.id) }, picture(t.icon, t.loading), h('span', { class: 'cut title' }, t.title), h('span', { class: 'space' }), h('small', { class: 'cut muted' }, t.site)),
          iconButton('close', `Close ${t.title}`, () => send('closeTab', t.id), { size: 14 }))),
        row('plus', 'New tab', () => send('newTab'), `${CTRL} T`),
        ...(state.blocker ? [h('hr'), row('shield', state.blocker.name, () => send('openExtension', state.blocker.id), state.blocker.text)] : []))
    }
    const update = () => {
      star.replaceChildren(state.url ? iconButton(state.bookmarked ? 'starred' : 'star', state.bookmarked ? 'Remove this bookmark' : 'Bookmark this page', () => send('toggleBookmark')) : '')
      if (!rows) drawTabs()
    }

    input.addEventListener('input', async () => {
      const mine = ++asked
      if (!input.value.trim()) { rows = null; drawTabs(); return }
      const found = await send('suggest', input.value)
      if (mine !== asked) return
      rows = found
      active = 0
      drawRows()
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        // the rows can be one letter behind fast fingers, so the first row is always read from the field itself
        if (rows && active > 0) run(rows[active], e.altKey)
        else if (input.value === state.address && state.url) send('open', { url: state.url })
        else send('go', { text: input.value, inNewTab: e.altKey })
      } else if (rows && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
        mark()
      } else if (!rows && e.key === 'ArrowDown') {
        e.preventDefault()
        list.querySelector('[aria-current="true"] .open')?.focus()
      }
    })
    // copying the whole address gives all of it, with https
    input.addEventListener('copy', (e) => {
      if (input.value !== state.address || input.selectionStart !== 0 || input.selectionEnd !== input.value.length || !state.url) return
      e.preventDefault()
      e.clipboardData.setData('text/plain', state.url)
    })
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const all = [...list.querySelectorAll('.open, .item:not(.pair)')]
      const next = all.indexOf(root.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) input.focus()
      else all[Math.min(next, all.length - 1)]?.focus()
    })

    const quiet = (name, text, mode) => h('button', { class: 'quiet', onclick: openView(mode) }, icon(name), text)
    foot.append(quiet('star', 'Bookmarks', 'bookmarks'), quiet('clock', 'History', 'history'), quiet('save', 'Downloads', 'downloads'), quiet('puzzle', 'Extensions', 'extensions'), quiet('gear', 'Settings', 'settings'), h('span', { class: 'space' }), iconButton('more', 'More', openView('more'), { size: 18 }))
    update()
    return {
      root: h('div', { class: 'menu panel' }, h('label', { class: 'find' }, icon('search'), input, star), list, h('hr'), foot),
      start: () => { input.focus(); input.select() },
      update
    }
  }

  // ---- the lists behind it ---------------------------------------------------------

  function page (title, list, ...tools) {
    const back = iconButton('left', 'Back to the tabs', openView('home'), { size: 18 })
    const root = h('div', { class: 'menu panel', tabindex: '-1' }, h('div', { class: 'head' }, back, h('span', {}, title), h('span', { class: 'space' }), ...tools), list)
    return { root, start: () => root.focus() }
  }

  const empty = (text) => h('p', { class: 'empty' }, text)

  function links (title, ask, forget, nothingYet, name, when) {
    const list = h('div', { class: 'list' })
    const fill = async () => {
      const all = await send(ask)
      list.replaceChildren(...(all.length ? all.map((x) => h('div', { class: 'item pair' },
        h('button', { class: 'open', onclick: (e) => send('open', { url: x.url, inNewTab: e.ctrlKey || e.metaKey }) }, icon(name), h('span', { class: 'cut' }, x.title), h('span', { class: 'space' }), h('small', { class: 'cut muted' }, when ? when(x) : x.site)),
        iconButton('close', `Remove ${x.title}`, async () => { await send(forget, x.url); fill() }, { size: 14 }))) : [empty(nothingYet)]))
    }
    fill()
    return page(title, list)
  }

  const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
  const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
  const when = (time) => (new Date(time).toDateString() === new Date().toDateString() ? hour : day).format(time)

  function size (bytes) {
    if (bytes < 1000) return `${bytes} bytes`
    const units = ['KB', 'MB', 'GB']
    let n = bytes / 1000
    while (n >= 1000 && units.length > 1) { n /= 1000; units.shift() }
    return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[0]}`
  }

  function downloads () {
    const list = h('div', { class: 'list' })
    const about = (d) => ({
      progressing: d.total ? `${size(d.received)} of ${size(d.total)}` : size(d.received),
      completed: size(d.received),
      cancelled: 'Stopped',
      interrupted: 'Did not finish. Try it again.'
    })[d.state]
    const update = () => {
      list.replaceChildren(...(state.downloads?.length ? state.downloads.map((d) => h('div', { class: 'item pair' },
        h('button', { class: 'open', disabled: d.state !== 'completed', title: 'Show in its folder', onclick: () => send('showDownload', d.id) },
          d.state === 'progressing' ? picture(null, true) : icon('file'), h('span', { class: 'cut' }, d.name), h('span', { class: 'space' }), h('small', { class: 'muted' }, about(d))),
        d.state === 'progressing' ? iconButton('close', `Stop ${d.name}`, () => send('cancelDownload', d.id), { size: 14 }) : null)) : [empty('Files you download will appear here. They are saved in your Downloads folder.')]))
    }
    update()
    return { ...page('Downloads', list), update }
  }

  function extensions () {
    const list = h('div', { class: 'list' })
    const update = () => list.replaceChildren(
      ...(state.extensions?.length ? state.extensions.map((x) => h('div', { class: 'item pair' },
        h('button', { class: 'open', disabled: !x.opens, title: x.title, onclick: () => send('openExtension', x.id) }, x.icon ? picture(x.icon) : icon('puzzle'), h('span', { class: 'cut' }, x.name), h('span', { class: 'space' }), x.badge ? h('small', { class: 'muted' }, x.badge) : null),
        iconButton('gear', `Settings of ${x.name}`, () => send('manageExtension', x.id), { size: 14 }))) : [empty('Extensions you add will appear here.')]),
      h('hr'),
      row('plus', 'Get more extensions', () => send('findExtensions')),
      row('gear', 'Turn extensions on or off', () => send('manageExtensions'), `${CTRL} Shift A`))
    update()
    return { ...page('Extensions', list), update }
  }

  function settings () {
    const list = h('div', { class: 'list settings' })
    const line = (name, text, control) => h('div', { class: 'row' }, h('div', { class: 'words' }, h('b', {}, name), h('span', {}, text)), control)
    const pick = (key, value, choices) => h('div', { class: 'pick' }, choices.map(([id, text]) => h('button', { 'aria-pressed': String(id === value), onclick: async () => { await send('set', { key, value: id }); fill() } }, text)))
    const news = h('span', { role: 'status' })
    const renew = h('button', { class: 'button', onclick: () => send(state.updates.step === 'ready' ? 'installUpdate' : 'lookForUpdate') })
    const about = line(`Odyssey ${state.updates.version}`, news, renew)
    const update = () => {
      const { step, next, percent } = state.updates
      news.textContent = {
        off: 'Only the installed program can update itself.',
        idle: 'See if there is a newer version.',
        looking: 'Looking for a newer version.',
        newest: 'This is the newest version.',
        getting: `Getting version ${next}, ${percent}%.`,
        ready: `Version ${next} is ready. Odyssey closes for a moment, then opens again.`,
        failed: 'That did not work. Check your internet connection, then try again.'
      }[step]
      renew.textContent = { ready: 'Restart and update', failed: 'Try again' }[step] ?? 'Check for updates'
      renew.classList.toggle('main', step === 'ready')
      renew.disabled = ['off', 'looking', 'getting'].includes(step)
    }
    const origin = h('p', { class: 'origin' }, `Made from Mozilla’s open source code (${state.updates.engine}). Not officially associated with Mozilla or its products.`)
    let sure = false
    const fill = async () => {
      const s = await send('settings')
      const held = [...list.querySelectorAll('button')].indexOf(root.activeElement)
      list.replaceChildren(
        line('How it looks', 'Websites that can be dark follow it too.', pick('theme', s.theme, [['system', 'Same as computer'], ['light', 'Light'], ['dark', 'Dark']])),
        line('Search', 'Used when you type words instead of an address.', pick('engine', s.engine, s.engines.map((e) => [e.id, e.name]))),
        line('Open the last tabs again', 'When you start the browser.', h('button', { class: 'switch', role: 'switch', 'aria-checked': String(s.restore), 'aria-label': 'Open the last tabs again', onclick: async () => { await send('set', { key: 'restore', value: !s.restore }); fill() } }, h('span'))),
        sure === true
          ? line('Clear everything?', 'You will be signed out of websites. This cannot be undone.', h('div', { class: 'actions' }, h('button', { class: 'button', onclick: () => { sure = false; fill() } }, 'Keep'), h('button', { class: 'button danger', onclick: async () => { await send('clearEverything'); sure = 'done'; fill() } }, 'Clear everything')))
          : line('History and website data', sure === 'done' ? 'Cleared.' : 'Pages you visited, sign-ins and stored files. Bookmarks stay.', h('button', { class: 'button danger', onclick: () => { sure = true; fill() } }, 'Clear')),
        line('Passwords, languages and more', 'All the other settings, on a page of their own.', h('button', { class: 'button', onclick: () => send('moreSettings') }, 'Open')),
        about,
        origin)
      if (held >= 0) (list.querySelectorAll('button')[held] ?? list.querySelector('.button')).focus()
      if (sure === 'done') sure = false
    }
    fill()
    update()
    return { ...page('Settings', list), update }
  }

  function more () {
    const list = h('div', { class: 'list' })
    const step = (name, label, by) => iconButton(name, label, () => send('zoom', by), { size: 14 })
    const update = () => list.replaceChildren(
      row('web', 'New window', () => send('newWindow'), `${CTRL} N`),
      row('private', 'New private window', () => send('newPrivateWindow'), `${CTRL} Shift N`),
      row('redo', 'Open the last closed tab', () => send('reopenTab'), `${CTRL} Shift T`, { disabled: !state.canReopen }),
      h('hr'),
      h('div', { class: 'item' }, icon('search'), 'Zoom', h('span', { class: 'stepper' }, step('minimize', 'Smaller', -1), h('button', { title: 'Back to 100%', onclick: () => send('zoom', 0) }, h('span', {}, `${state.zoom}%`)), step('plus', 'Larger', 1))),
      row('file', 'Find on this page', openView('find'), `${CTRL} F`, { disabled: !state.url }),
      row('print', 'Print', () => send('print'), `${CTRL} P`, { disabled: !state.url }),
      row('shield', 'What this website may use', () => send('sitePermissions'), null, { disabled: !state.url }),
      row('code', 'Look behind the page', () => send('devtools'), 'F12', { disabled: !state.url }))
    update()
    return { ...page('More', list), update }
  }

  // ---- small ones --------------------------------------------------------------------

  function find () {
    const count = h('small')
    const input = h('input', { type: 'text', 'aria-label': 'Find on this page', placeholder: 'Find on this page', spellcheck: 'false' })
    const next = (back) => { if (input.value) send('find', { text: input.value, next: true, back }) }
    input.addEventListener('input', () => send('find', { text: input.value }))
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(e.shiftKey) })
    const update = () => { count.textContent = !input.value || !state.found ? '' : state.found.of ? `${state.found.at} of ${state.found.of}` : 'Not found' }
    return {
      root: h('div', { class: 'menu finder', role: 'search' }, h('div', { class: 'find' }, icon('search'), input, count, iconButton('up', 'The one before', () => next(true)), iconButton('down', 'The next one', () => next(false)), iconButton('close', 'Close', () => send('closePanel'), { size: 14 }))),
      start: () => input.focus(),
      update
    }
  }

  const VIEWS = {
    home,
    more,
    settings,
    downloads,
    find,
    extensions,
    bookmarks: () => links('Bookmarks', 'bookmarks', 'removeBookmark', 'Pages you mark with the star will appear here.', 'star'),
    history: () => links('History', 'history', 'forget', 'Pages you visit will appear here.', 'clock', (x) => `${x.site}, ${when(x.last)}`)
  }

  over.addEventListener('mousedown', (e) => { if (!e.target.closest('.menu')) send('closePanel') })
  over.addEventListener('contextmenu', (e) => { if (e.target.localName !== 'input') e.preventDefault() })
  over.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !state) return
    e.preventDefault()
    send('closePanel')
  })
  return draw
}
