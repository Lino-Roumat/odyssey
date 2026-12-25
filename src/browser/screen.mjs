// Which tabs are on screen: one, or up to four next to each other, and one more in a corner that stays while the others change.
// Firefox shows one tab at a time. Here the panels of the others are shown too, each in a place of its own.
import { HEAD, MOST, cornerStyle, lines, nearest, places, pull, readCorner, share } from './layout.mjs'
import { h, iconButton, picture } from './parts.mjs'

const { SessionStore } = ChromeUtils.importESModule('resource:///modules/sessionstore/SessionStore.sys.mjs')

// what Firefox keeps with each tab, so everything is back after a restart
const BESIDE = 'odyssey-beside' // { id, at, x, y }: which tabs belong together, and in which order
const CORNER = 'odyssey-corner'
const SIDES = ['top', 'right', 'bottom', 'left', 'width', 'height']

/**
 * `about` says what to write above a tab: { id, title, site, icon, loading, empty }.
 * `layer` lies over the pages and gets the lines between them. `changed` runs when other tabs are on screen.
 */
export function makeScreen ({ layer, style, about, send, changed }) {
  const groups = new Map() // tab -> { id, tabs, x, y }, the tabs that are shown together
  const frames = new Map() // tab -> what is drawn around it, for the tabs that are on screen now
  let front = gBrowser.selectedTab // the tab that fills the window, or one of those that share it
  let corner = null
  let ready = false // the tabs of last time are in the window

  const panelOf = (tab) => document.getElementById(tab.linkedPanel)
  const open = () => gBrowser.visibleTabs
  const together = () => groups.get(front)?.tabs ?? [front]
  const shown = () => (corner ? [...together(), corner] : together())
  /** The tab that was looked at last, of those that are not in the corner. */
  const newest = () => open().filter((t) => t !== corner).sort((a, b) => b.lastAccessed - a.lastAccessed)[0]

  // Firefox asks this list which tabs must keep drawing although another one is selected.
  Object.defineProperty(gBrowser, 'splitViewBrowsers', { configurable: true, get: () => (shown().length > 1 ? shown().map((t) => t.linkedBrowser) : []) })
  // Its own split screen has two places. Whatever asks for that gets this one.
  gBrowser.addTabSplitView = ([tab, next]) => { beside(tab, next) }
  // After a tab closes, one that is still on screen comes next. The one in the corner is the last choice.
  const next = gBrowser._findTabToBlurTo
  gBrowser._findTabToBlurTo = function (tab, without = []) {
    if (!tab.selected) return null
    const others = (tab === corner ? [front, ...together()] : groups.get(tab)?.tabs ?? []).filter((t) => t !== tab && !t.closing && !without.includes(t))
    return others[0] ?? next.call(this, tab, corner && open().some((t) => t !== tab && t !== corner) ? [...without, corner] : without)
  }

  // ---- which tabs ---------------------------------------------------------------------

  function leave (tab) {
    const group = groups.get(tab)
    if (!group) return
    groups.delete(tab)
    group.tabs = group.tabs.filter((t) => t !== tab)
    if (group.tabs.length < 2) for (const t of group.tabs) groups.delete(t)
  }

  /** Makes the tabs what they were asked to be, and then puts them there. */
  function settle () {
    const now = open()
    for (const tab of [...groups.keys()]) if (!now.includes(tab)) leave(tab)
    // a corner is only a corner while there is something behind it
    if (corner && (!now.includes(corner) || now.length === 1)) corner = null
    const selected = gBrowser.selectedTab
    if (selected !== corner) front = selected
    else if (!now.includes(front)) front = newest()
    wake()
    // Firefox waits a moment until the page of another tab can be drawn. The old ones stay until then.
    if (panelOf(selected)?.classList.contains('deck-selected')) place()
    keep()
    changed()
  }

  /** Gives `next` a place beside `tab`. */
  function beside (tab, next, at = Infinity) {
    if (tab === next || tab === corner) return false
    const group = groups.get(tab) ?? { id: Services.uuid.generateUUID().toString(), tabs: [tab], x: 0.5, y: 0.5 }
    if (group.tabs.includes(next) || group.tabs.length >= MOST) return false
    leave(next)
    if (corner === next) corner = null
    // the list of tabs, and Ctrl Tab, have them next to each other too
    gBrowser.moveTabAfter(next, group.tabs.at(-1))
    group.tabs.splice(at, 0, next)
    for (const t of group.tabs) groups.set(t, group)
    settle()
    return true
  }

  /** Takes a tab away from the others. It stays open. */
  function out (tab) {
    const others = groups.get(tab)?.tabs.filter((t) => t !== tab)
    if (!others) return
    leave(tab)
    if (tab === front) front = others[0]
    if (tab.selected) gBrowser.selectedTab = others[0]
    settle()
  }

  /** Only this one. The others stay open. */
  function only (tab) {
    for (const t of groups.get(tab)?.tabs ?? []) leave(t)
    if (corner === tab) corner = null
    gBrowser.selectedTab = tab
    settle()
  }

  /** Puts another tab where this one is. */
  function swap (tab, other) {
    const group = groups.get(tab)
    if (tab === other || !group?.tabs.includes(other)) return
    const [a, b] = [group.tabs.indexOf(tab), group.tabs.indexOf(other)]
    group.tabs[a] = other
    group.tabs[b] = tab
    settle()
  }

  /** An empty place gets a tab that is open already. */
  function fill (empty, tab) {
    const group = groups.get(empty)
    if (!group || !about(empty).empty || group.tabs.includes(tab)) return false
    leave(tab)
    if (corner === tab) corner = null
    group.tabs[group.tabs.indexOf(empty)] = tab
    groups.delete(empty)
    groups.set(tab, group)
    gBrowser.moveTabAfter(tab, empty)
    gBrowser.selectedTab = tab
    gBrowser.removeTab(empty)
    settle()
    return true
  }

  function toCorner (tab) {
    if (tab === corner || about(tab).empty) return
    const others = groups.get(tab)?.tabs.filter((t) => t !== tab)
    leave(tab)
    corner = tab
    if (tab === front) front = others?.[0] ?? newest() ?? gBrowser.addTrustedTab(BROWSER_NEW_TAB_URL, { skipAnimation: true })
    if (tab.selected) gBrowser.selectedTab = front
    settle()
  }

  /** Ends the corner. The tab stays open, and fills the window when it is asked for `large`. */
  function fromCorner (large = false) {
    const tab = corner
    if (!tab) return
    corner = null
    if (large) front = tab
    gBrowser.selectedTab = large ? tab : front
    settle()
  }

  // ---- on the screen ---------------------------------------------------------------------

  /** Pages that are about to be seen are loaded and drawn. */
  function wake () {
    const tabs = shown()
    if (tabs.length < 2) return
    for (const tab of tabs) gBrowser._insertBrowser(tab)
    // Firefox loads the tabs of last time when they are looked at, and this tells it so
    const asleep = tabs.filter((t) => t.hasAttribute('pending'))
    if (asleep.length) gBrowser.tabContainer.dispatchEvent(new CustomEvent('TabSplitViewActivate', { bubbles: true, detail: { tabs: asleep } }))
    if (!document.hidden) for (const tab of tabs) if (!tab.linkedBrowser.docShellIsActive) tab.linkedBrowser.docShellIsActive = true
  }

  const framed = (event) => [...frames.keys()].find((t) => t.linkedPanel === event.currentTarget.id)
  /** A press in a page makes it the one that the line at the top and the keyboard are about. */
  function pick (event) {
    const tab = framed(event)
    if (tab && !tab.selected && event.target !== frames.get(tab)?.root) gBrowser.selectedTab = tab
  }
  // the address of a link under the mouse is written at the bottom of its own page
  function point (event) {
    gBrowser.appendStatusPanel(event.type === 'mouseover' ? framed(event)?.linkedBrowser : undefined)
  }
  const HEARS = [['focus', pick, true], ['click', pick, false], ['mouseover', point, false], ['mouseout', point, false]]

  function put (tab, where, css) {
    const panel = panelOf(tab)
    if (!frames.has(tab)) {
      frames.set(tab, null)
      for (const hears of HEARS) panel.addEventListener(...hears)
    }
    panel.setAttribute('odyssey-place', where)
    for (const side of SIDES) panel.style[side] = css[side] ?? ''
    // a tab that has the whole window behind a corner has nothing around it
    if (where === 'whole') { frames.get(tab)?.root.remove(); frames.set(tab, null); return }
    if (!frames.get(tab)) {
      frames.set(tab, makeFrame(tab))
      panel.append(frames.get(tab).root)
    }
  }

  function away (tab) {
    const panel = panelOf(tab)
    frames.get(tab)?.root.remove()
    frames.delete(tab)
    if (!panel) return
    for (const hears of HEARS) panel.removeEventListener(...hears)
    panel.removeAttribute('odyssey-place')
    for (const side of SIDES) panel.style[side] = ''
    if (tab.linkedBrowser && !tab.closing) tab.linkedBrowser.docShellIsActive = gBrowser.shouldActivateDocShell(tab.linkedBrowser)
  }

  function place () {
    const tabs = shown()
    for (const tab of [...frames.keys()]) if (tabs.length < 2 || !tabs.includes(tab)) away(tab)
    const group = groups.get(front)
    if (tabs.length > 1) {
      const all = places(together().length, group)
      together().forEach((tab, i) => put(tab, group ? 'beside' : 'whole', all[i]))
      if (corner) put(corner, 'corner', cornerStyle(size()))
    }
    drawLines(group)
    draw()
  }

  const seams = h('div', { class: 'seams' })
  layer.prepend(seams)
  let seamsFor = ''
  function drawLines (group) {
    const all = lines(group?.tabs.length ?? 1, group)
    const names = { x: 'Width', y: 'Height' }
    const now = all.map((l) => l.way).join()
    if (now !== seamsFor) {
      seamsFor = now
      seams.replaceChildren(...all.map(({ way }) => h('div', { class: 'seam', role: 'separator', tabindex: '0', 'data-way': way, 'aria-label': `${names[way]} of the tabs`, 'aria-orientation': way === 'x' ? 'vertical' : 'horizontal', onpointerdown: (e) => dragLine(e, way), ondblclick: () => moveLine(way, 0.5), onkeydown: (e) => stepLine(e, way) })))
    }
    all.forEach(({ way, at, ...css }, i) => {
      const seam = seams.children[i]
      for (const side of SIDES) seam.style[side] = css[side] ?? ''
      seam.setAttribute('aria-valuenow', Math.round(at * 100))
    })
  }

  function moveLine (way, to) {
    const group = groups.get(front)
    if (!group) return
    group[way] = share(to)
    place()
    keep()
  }
  function stepLine (event, way) {
    const step = { x: { ArrowLeft: -0.02, ArrowRight: 0.02 }, y: { ArrowUp: -0.02, ArrowDown: 0.02 } }[way][event.key]
    if (!step) return
    event.preventDefault()
    moveLine(way, groups.get(front)[way] + step)
  }

  // ---- what is around a tab -----------------------------------------------------------------

  const alone = (tab) => (tab === corner ? fromCorner(true) : only(tab))

  /** The name, the buttons, and for the corner also the sides that can be pulled. Its parts stay, so none is replaced under the mouse. */
  function makeFrame (tab) {
    const root = h('div', { class: 'odyssey-frame' })
    const inside = root.attachShadow({ mode: 'open' })
    let fav = h('span', { class: 'fav' })
    const title = h('span', { class: 'cut title' })
    const site = h('span', { class: 'cut site' })
    const name = h('button', { class: 'label', onpointerdown: (e) => dragTab(e, tab), onclick: () => { gBrowser.selectedTab = tab }, ondblclick: () => alone(tab) }, fav, title, site)
    const large = iconButton('maximize', '', () => alone(tab), { size: 14 })
    const small = iconButton('minimize', '', () => (tab === corner ? fromCorner() : out(tab)), { size: 14 })
    const close = iconButton('close', '', () => send('closeTab', about(tab).id), { size: 14 })
    const blank = h('button', { class: 'blank', hidden: true, onclick: () => { gBrowser.selectedTab = tab; send('typeAddress') } }, 'Type an address or search')
    const sides = ['w', 'h', 'wh'].map((which) => h('div', { class: 'side', 'data-side': which, onpointerdown: (e) => dragSide(e, which) }))
    inside.append(...style(), h('div', { class: 'line' }, name, h('div', { class: 'tools' }, small, large, close)), blank, ...sides)
    const call = (button, text) => { button.title = text; button.setAttribute('aria-label', text) }
    let seen = ''
    return {
      root,
      draw (state) {
        const now = JSON.stringify(state)
        if (now === seen) return
        seen = now
        root.dataset.kind = state.corner ? 'corner' : 'beside'
        root.dataset.at = state.corner ?? ''
        root.toggleAttribute('data-current', state.current)
        const shows = picture(state.icon, state.loading)
        fav.replaceWith(shows)
        fav = shows
        title.textContent = state.title
        site.textContent = state.site === state.title ? '' : state.site
        name.setAttribute('aria-label', state.site ? `${state.title}, ${state.site}` : state.title)
        call(large, state.corner ? 'Show it large' : 'Show only this tab')
        call(small, state.corner ? 'Take it out of the corner' : 'Take it out of the split screen')
        call(close, `Close ${state.title}`)
        blank.hidden = !state.blank
        for (const side of sides) side.hidden = !state.corner
      }
    }
  }

  function draw () {
    const at = home()
    for (const [tab, frame] of frames) {
      if (!frame || !tab.linkedBrowser) continue
      const { title, site, icon, loading, empty } = about(tab)
      frame.draw({ title, site, icon, loading, blank: empty && tab !== at, current: tab.selected, corner: tab === corner ? size().corner : null })
    }
  }

  /** The tab that has the homepage in it. There is one homepage, so an empty tab beside it only says that it is empty. */
  function home () {
    const empty = together().filter((t) => about(t).empty)
    return empty.find((t) => t.selected) ?? empty[0] ?? null
  }

  /** The place of a tab in the window, under the line with its name. */
  function placeOf (tab) {
    const group = groups.get(tab)
    if (!group) return { top: '0px', right: '0px', bottom: '0px', left: '0px' }
    const at = places(group.tabs.length, group)[group.tabs.indexOf(tab)]
    return { ...at, top: `calc(${at.top} + ${HEAD}px)` }
  }

  // ---- with the mouse -------------------------------------------------------------------------

  /** Websites would take the mouse as soon as it is over them, so nothing else can be reached while something is dragged. */
  function drag (event, cursor, { move, done, far = 0 }) {
    if (event.button !== 0) return
    const listen = (how) => { for (const [name, run] of [['pointermove', step], ['pointerup', end], ['pointercancel', end], ['blur', end]]) window[`${how}EventListener`](name, run, true) }
    const from = [event.clientX, event.clientY]
    let cover = null
    const step = (e) => {
      const [dx, dy] = [e.clientX - from[0], e.clientY - from[1]]
      if (!cover) {
        if (Math.hypot(dx, dy) < far) return
        cover = h('div', { class: 'odyssey-cover' })
        cover.style.cursor = cursor
        document.body.append(cover)
      }
      move({ x: e.clientX, y: e.clientY, dx, dy })
    }
    const end = (e) => {
      if (e.type === 'blur' && e.target !== window) return // only when another program comes in front
      listen('remove')
      if (!cover) return
      cover.remove()
      done(e.type === 'pointerup')
    }
    listen('add')
    if (!far) step(event)
  }

  const area = () => gBrowser.tabpanels.getBoundingClientRect()

  function dragLine (event, way) {
    const all = area()
    const group = groups.get(front)
    const from = group[way]
    drag(event, way === 'x' ? 'ew-resize' : 'ns-resize', {
      move: ({ dx, dy }) => { group[way] = share(from + (way === 'x' ? dx / all.width : dy / all.height)); place() },
      done: keep
    })
  }

  /** A tab beside others changes places with the one it is dropped on. The one in the corner goes to another corner. */
  function dragTab (event, tab) {
    const panel = panelOf(tab)
    if (tab !== corner) {
      let over = null
      const mark = (other) => {
        if (over === other) return
        if (over) panelOf(over)?.removeAttribute('odyssey-drop')
        over = other
        if (over) panelOf(over).setAttribute('odyssey-drop', '')
      }
      drag(event, 'grabbing', {
        far: 6,
        move: ({ x, y }) => mark(together().find((t) => {
          const r = panelOf(t).getBoundingClientRect()
          return t !== tab && x >= r.left && x < r.right && y >= r.top && y < r.bottom
        }) ?? null),
        done: (dropped) => { const other = over; mark(null); if (dropped && other) swap(tab, other) }
      })
      return
    }
    drag(event, 'grabbing', {
      far: 6,
      move: ({ dx, dy }) => { panel.style.transform = `translate(${dx}px, ${dy}px)` },
      done: (dropped) => {
        const all = area()
        const now = panel.getBoundingClientRect()
        panel.style.transform = ''
        if (!dropped) return
        resize({ ...size(), corner: nearest(now.x + now.width / 2 - all.x, now.y + now.height / 2 - all.y, all.width, all.height) })
        // it glides from where it was let go
        const then = panel.getBoundingClientRect()
        panel.animate([{ transform: `translate(${now.x - then.x}px, ${now.y - then.y}px)` }, { transform: 'none' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140, easing: 'ease-out' })
      }
    })
  }

  let sized = null // which corner, and how large. A new window starts with what was chosen last.
  function size () { return (sized ??= readCorner(Services.prefs.getStringPref('odyssey.corner'))) }
  function resize (to, forGood = true) {
    sized = to
    if (forGood) Services.prefs.setStringPref('odyssey.corner', JSON.stringify(to))
    place()
  }

  function dragSide (event, which) {
    const all = area()
    const { width: w, height: h } = panelOf(corner).getBoundingClientRect()
    const from = { corner: size().corner, w, h }
    const cursor = which === 'w' ? 'ew-resize' : which === 'h' ? 'ns-resize' : ['br', 'tl'].includes(from.corner) ? 'nwse-resize' : 'nesw-resize'
    drag(event, cursor, {
      move: ({ dx, dy }) => resize(pull(from, which.includes('w') ? dx : 0, which.includes('h') ? dy : 0, all.width, all.height), false),
      done: () => resize(size())
    })
  }

  // ---- the next time -----------------------------------------------------------------------------

  const read = (tab) => { try { return JSON.parse(SessionStore.getCustomTabValue(tab, BESIDE)) } catch { return null } }
  function write (tab, name, value) {
    if (SessionStore.getCustomTabValue(tab, name) === value) return
    if (value) SessionStore.setCustomTabValue(tab, name, value)
    else SessionStore.deleteCustomTabValue(tab, name)
  }
  function keep () {
    if (!ready) return
    for (const tab of open()) {
      const group = groups.get(tab)
      write(tab, BESIDE, group ? JSON.stringify({ id: group.id, at: group.tabs.indexOf(tab), x: group.x, y: group.y }) : '')
      write(tab, CORNER, tab === corner ? '1' : '')
    }
  }

  /** Puts the tabs of last time where they were. */
  function bringBack () {
    const kept = Map.groupBy(open().filter((t) => !groups.has(t) && read(t)?.id), (t) => read(t).id)
    for (const [id, all] of kept) {
      const tabs = all.sort((a, b) => read(a).at - read(b).at).slice(0, MOST)
      const { x, y } = read(tabs[0])
      const group = { id, tabs, x: share(x), y: share(y) }
      if (tabs.length > 1) for (const t of tabs) groups.set(t, group)
    }
    // Firefox's own split screen, which Odyssey 0.4 had by accident
    for (const split of gBrowser.splitViews) {
      const tabs = split.tabs
      const group = { id: Services.uuid.generateUUID().toString(), tabs, x: 0.5, y: 0.5 }
      split.unsplitTabs()
      if (tabs.length > 1) for (const t of tabs) groups.set(t, group)
    }
    corner ??= open().find((t) => !groups.has(t) && SessionStore.getCustomTabValue(t, CORNER)) ?? null
    ready = true
    settle()
  }

  // ---- listening -----------------------------------------------------------------------------------

  for (const name of ['TabSelect', 'TabClose', 'TabHide', 'TabShow']) gBrowser.tabContainer.addEventListener(name, settle)
  window.addEventListener('SSWindowRestoring', () => { ready = false })
  window.addEventListener('SSWindowRestored', bringBack)
  // a tab that was closed and comes back finds its old place, when that is still there
  gBrowser.tabContainer.addEventListener('SSTabRestoring', ({ target: tab }) => {
    if (!ready || groups.has(tab) || tab === corner) return
    const old = read(tab)
    const group = old && [...groups.values()].find((g) => g.id === old.id)
    if (!group || !beside(group.tabs[0], tab, old.at)) keep()
  })
  // another tab is in front now
  new MutationObserver(place).observe(gBrowser.tabpanels, { attributeFilter: ['selectedIndex'] })

  return {
    beside,
    out,
    only,
    fill,
    toCorner,
    fromCorner,
    bringBack,
    draw,
    home,
    placeOf,
    get front () { return front },
    get corner () { return corner },
    get full () { return together().length >= MOST },
    has: (tab) => groups.has(tab) && together().includes(tab)
  }
}
