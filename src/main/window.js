'use strict'
const { BrowserWindow, WebContentsView, dialog, nativeTheme } = require('electron')
const { isWeb, toAddress, searchUrl, site, pretty } = require('./address')
const { problem, permission } = require('./words')

const BAR = 32
const UI = 'odyssey://ui/'
const ZOOM = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
const PAGE = { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'document-user-activation-required' }
const ground = () => (nativeTheme.shouldUseDarkColors ? '#141416' : '#fcfcfb')
let nextTab = 1

/** One window: the line at the top (frame.html), one view for each tab, and one see-through view on top for what floats (panel.html). */
class Window {
  constructor (browser, { isPrivate = false, tabs = [], current = 0, url = null, bounds = {} } = {}) {
    this.browser = browser
    this.private = isPrivate
    this.session = browser.sessionFor(isPrivate)
    this.tabs = []
    this.current = null
    this.closedTabs = []
    this.panel = { open: false, mode: 'home', turn: 0 }

    const ui = { preload: browser.preload, partition: browser.uiPartition, sandbox: true, contextIsolation: true, nodeIntegration: false }
    this.win = new BrowserWindow({ width: 1280, height: 800, ...bounds, minWidth: 420, minHeight: 320, frame: false, show: false, backgroundColor: ground(), title: 'Odyssey', webPreferences: ui })
    this.float = new WebContentsView({ webPreferences: ui })
    this.float.setBackgroundColor('#00000000')
    this.float.setVisible(false)
    this.win.contentView.addChildView(this.float)
    for (const contents of [this.win.webContents, this.float.webContents]) {
      contents.on('will-navigate', (event) => event.preventDefault())
      contents.setWindowOpenHandler(() => ({ action: 'deny' }))
      contents.on('before-input-event', (event, input) => this.key(event, input))
      contents.on('did-finish-load', () => this.update())
    }
    this.win.once('ready-to-show', () => this.win.show())
    for (const name of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) this.win.on(name, () => { this.layout(); this.update() })
    this.win.on('blur', () => { if (!['find', 'ask'].includes(this.panel.mode)) this.closePanel() })
    this.win.on('close', () => browser.closing(this))
    this.win.on('closed', () => {
      this.gone = true
      for (const tab of this.tabs) tab.view?.webContents?.close()
      this.float.webContents?.close()
      browser.closed(this)
    })
    this.win.loadURL(UI + 'frame.html')
    this.float.webContents.loadURL(UI + 'panel.html')

    for (const saved of tabs) this.addTab({ url: saved.url, title: saved.title, icon: saved.icon, sleeping: true })
    if (url) this.select(this.addTab({ url }))
    else if (this.tabs.length) this.select(this.tabs[Math.min(Math.max(current, 0), this.tabs.length - 1)])
    else this.newTab()
  }

  // ---- tabs -------------------------------------------------------------

  /** `view` is given when a page opened this tab itself; `sleeping` tabs load when they are first looked at. */
  addTab ({ url = '', title = '', icon = null, view = null, after = null, sleeping = false, guessed = false } = {}) {
    const tab = { id: nextTab++, url, title, icon, view: null, loading: false, error: null, asks: [], guessed: guessed ? url : null, touched: 0 }
    const place = after ? this.tabs.indexOf(after) + 1 : this.tabs.length
    this.tabs.splice(place, 0, tab)
    if (view) this.wire(tab, view)
    else if (url && !sleeping) this.load(tab, url)
    this.update()
    return tab
  }

  wire (tab, view = new WebContentsView({ webPreferences: { ...PAGE, session: this.session } })) {
    tab.view = view
    view.setBackgroundColor('#ffffff')
    view.setVisible(false)
    this.win.contentView.addChildView(view, 0)
    const page = view.webContents
    const changed = () => this.update()

    page.on('did-start-loading', () => { tab.loading = true; changed() })
    page.on('did-stop-loading', () => { tab.loading = false; changed() })
    page.on('did-start-navigation', (event) => {
      if (!event.isMainFrame || event.isSameDocument) return
      tab.error = null
      this.refuseAsks(tab)
      this.show()
    })
    page.on('did-navigate', (event, url, status) => {
      tab.url = url === 'about:blank' ? '' : url
      tab.title = ''
      tab.icon = null
      tab.guessed = null
      if (!this.private && isWeb(url) && !(status >= 400)) this.browser.store.visit(url, '')
      this.browser.tabsChanged()
      this.show()
    })
    page.on('did-navigate-in-page', (event, url, isMainFrame) => {
      if (!isMainFrame) return
      tab.url = url
      if (!this.private && isWeb(url)) this.browser.store.visit(url, tab.title)
      this.browser.tabsChanged()
      changed()
    })
    page.on('page-title-updated', (event, title) => {
      tab.title = title
      if (!this.private) this.browser.store.rename(tab.url, title)
      this.browser.tabsChanged()
      changed()
    })
    page.on('page-favicon-updated', (event, urls) => this.loadIcon(tab, urls))
    page.on('did-fail-load', (event, code, text, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return // -3: stopped, or another page took over
      if (tab.guessed === url && !(code <= -200 && code > -300)) {
        this.load(tab, url.replace(/^https:/, 'http:'))
        return
      }
      tab.url = url
      tab.title = ''
      tab.icon = null
      tab.error = problem(code)
      this.show()
      if (tab === this.current && !this.panel.open) this.focusPage() // the page is hidden now, and would swallow the keys
    })
    page.on('render-process-gone', (event, details) => {
      if (details.reason === 'clean-exit') return
      tab.error = problem('gone')
      tab.loading = false
      this.show()
    })
    page.on('will-prevent-unload', (event) => {
      const leave = dialog.showMessageBoxSync(this.win, { type: 'question', message: 'Leave this page?', detail: 'What you typed on it may be lost.', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1 })
      if (leave === 0) event.preventDefault()
    })
    page.on('input-event', (event, input) => { if (/^(mouseDown|rawKeyDown|keyDown|gestureTap|touchEnd)$/.test(input.type)) tab.touched = Date.now() })
    page.on('before-input-event', (event, input) => this.key(event, input))
    page.on('context-menu', (event, params) => { if (tab === this.current) this.openContext(tab, params) })
    page.on('found-in-page', (event, result) => { this.found = { at: result.activeMatchOrdinal, of: result.matches }; changed() })
    page.on('enter-html-full-screen', () => { this.wide = tab; this.closePanel(); this.layout() })
    page.on('leave-html-full-screen', () => { this.wide = null; this.layout() })
    page.once('destroyed', () => this.remove(tab))
    page.setWindowOpenHandler(({ url, disposition }) => {
      // a page may open a tab only right after a click or a key
      if (Date.now() - tab.touched > 5000 || !(isWeb(url) || url === 'about:blank' || url.startsWith('blob:'))) return { action: 'deny' }
      return {
        action: 'allow',
        outlivesOpener: true,
        createWindow: (options) => {
          const child = new WebContentsView({ webContents: options.webContents, webPreferences: { ...PAGE, session: this.session } })
          const next = this.addTab({ url: isWeb(url) ? url : '', view: child, after: tab })
          if (disposition !== 'background-tab') this.select(next)
          return child.webContents
        }
      }
    })
  }

  load (tab, url) {
    if (!tab.view) this.wire(tab)
    tab.url = url
    tab.error = null
    tab.loading = true
    tab.view.webContents.loadURL(url).catch(() => {}) // did-fail-load says what went wrong
    if (tab === this.current) this.show()
  }

  select (tab) {
    if (!tab || tab === this.current) return
    if (this.panel.open && this.panel.mode === 'find') this.closePanel()
    this.current = tab
    if (tab.url && !tab.view) this.load(tab, tab.url)
    this.found = null
    this.browser.tabsChanged()
    this.show()
    if (!this.panel.open) this.focusPage()
  }

  step (by) { this.select(this.tabs[(this.tabs.indexOf(this.current) + by + this.tabs.length) % this.tabs.length]) }

  newTab () {
    this.select(this.addTab())
    this.openPanel('home')
  }

  closeTab (tab) {
    if (!tab) return
    if (tab.view) tab.view.webContents.close({ waitForBeforeUnload: true })
    else this.remove(tab)
  }

  remove (tab) {
    const place = this.tabs.indexOf(tab)
    if (this.gone || place < 0) return
    this.refuseAsks(tab)
    if (tab.view) this.win.contentView.removeChildView(tab.view)
    if (tab.url) this.closedTabs.push({ url: tab.url, title: tab.title, place })
    if (this.tabs.length === 1) { this.win.close(); return }
    this.tabs.splice(place, 1)
    if (this.wide === tab) this.wide = null
    if (tab === this.current) { this.current = null; this.select(this.tabs[Math.min(place, this.tabs.length - 1)]) }
    this.browser.tabsChanged()
    this.update()
  }

  reopenTab () {
    const last = this.closedTabs.pop()
    if (last) this.select(this.addTab({ url: last.url, title: last.title, after: this.tabs[last.place - 1] }))
  }

  async loadIcon (tab, urls) {
    const page = tab.url
    const url = urls.find((u) => /^(https?|data:image\/)/i.test(u))
    if (!url) return
    try {
      let icon = url
      if (!url.startsWith('data:')) {
        const answer = await this.session.fetch(url)
        const type = (answer.headers.get('content-type') ?? '').split(';')[0].trim()
        const bytes = Buffer.from(await answer.arrayBuffer())
        if (!answer.ok || !/^image\/[\w.+-]+$/.test(type) || bytes.length > 200_000) return
        icon = `data:${type};base64,${bytes.toString('base64')}`
      }
      if (icon.length > 300_000 || tab.url !== page) return
      tab.icon = icon
      this.browser.tabsChanged()
      this.update()
    } catch {} // a page without a picture keeps the plain one
  }

  // ---- what is on screen --------------------------------------------------

  layout () {
    if (this.gone) return
    const { width, height } = this.win.getContentBounds()
    const top = this.wide ? 0 : BAR
    this.current?.view?.setBounds({ x: 0, y: top, width, height: Math.max(0, height - top) })
    const size = { find: [400, 76], ask: [492, 260] }[this.panel.mode]
    if (!size) this.float.setBounds({ x: 0, y: BAR, width, height: Math.max(0, height - BAR) })
    else {
      const w = Math.min(size[0], width)
      this.float.setBounds({ x: this.panel.mode === 'find' ? width - w : Math.round((width - w) / 2), y: BAR, width: w, height: Math.min(size[1], height - BAR) })
    }
  }

  show () {
    if (this.gone) return
    for (const tab of this.tabs) tab.view?.setVisible(tab === this.current && !!tab.url && !tab.error)
    this.layout()
    this.nextAsk()
    this.update()
  }

  /** Tells both pages of the browser what to draw, at most once for each turn of the event loop. */
  update () {
    if (this.pending || this.gone) return
    this.pending = setImmediate(() => {
      this.pending = null
      if (this.gone) return
      const state = this.state()
      this.win.setTitle(state.title ? `${state.title} - Odyssey` : 'Odyssey')
      this.win.webContents.send('state', state)
      this.float.webContents.send('state', { ...state, panel: this.panel.open ? this.panelState() : null })
    })
  }

  state () {
    const tab = this.current
    const history = tab?.view?.webContents.navigationHistory
    const downloads = this.browser.downloads
    return {
      private: this.private,
      maximized: this.win.isMaximized(),
      panelOpen: this.menuOpen,
      title: tab?.title || (tab?.url ? pretty(tab.url) : ''),
      site: site(tab?.url ?? ''),
      secure: !/^http:/i.test(tab?.url ?? '') || /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])([:/]|$)/i.test(tab.url),
      icon: tab?.icon ?? null,
      loading: !!tab?.loading,
      othersLoading: this.tabs.some((x) => x !== tab && x.loading),
      canBack: !!history?.canGoBack(),
      canForward: !!history?.canGoForward(),
      empty: !tab?.url,
      error: tab?.error ?? null,
      count: this.tabs.length,
      downloads: { active: downloads.active, unseen: downloads.unseen }
    }
  }

  panelState () {
    const tab = this.current
    const { mode, turn, extra } = this.panel
    const at = tab?.view?.webContents.getZoomFactor() ?? 1
    return {
      mode,
      turn,
      extra,
      address: tab?.url ? pretty(tab.url) : '',
      url: tab?.url ?? '',
      bookmarked: !!tab?.url && this.browser.store.isBookmarked(tab.url),
      tabs: this.tabs.map((x) => ({ id: x.id, title: x.title || (x.url ? pretty(x.url) : 'Empty tab'), site: site(x.url), icon: x.icon, loading: x.loading, current: x === tab })),
      canReopen: this.closedTabs.length > 0,
      zoom: Math.round(at * 100),
      found: this.found ?? null,
      downloads: mode === 'downloads' ? this.browser.downloads.list() : null,
      updates: mode === 'settings' ? this.browser.updates.state() : null
    }
  }

  /** The menu under the page name, and not one of the small panels that open by themselves. */
  get menuOpen () { return this.panel.open && !['find', 'ask', 'context'].includes(this.panel.mode) }

  openPanel (mode, extra = null) {
    if (this.wide) return
    if (this.panel.open && this.panel.mode === 'find' && mode !== 'find') this.stopFind()
    this.panel = { open: true, mode, extra, turn: this.panel.turn + 1 }
    if (mode === 'downloads') this.browser.downloads.unseen = false
    this.layout()
    this.win.contentView.addChildView(this.float) // back on top
    this.float.setVisible(true)
    this.float.webContents.focus()
    this.update()
  }

  closePanel () {
    if (!this.panel.open || this.gone) return
    if (this.panel.mode === 'find') this.stopFind()
    this.panel = { ...this.panel, open: false, extra: null }
    this.float.setVisible(false)
    this.focusPage()
    this.update()
    this.nextAsk()
  }

  focusPage () {
    const tab = this.current
    if (tab?.view && tab.url && !tab.error) tab.view.webContents.focus()
    else this.win.webContents.focus()
  }

  // ---- going places -------------------------------------------------------

  go (text, inNewTab = false) {
    const address = toAddress(text)
    this.open(address?.url ?? searchUrl(text, this.browser.store.settings.engine), { inNewTab, guessed: address?.guessed })
  }

  open (url, { inNewTab = false, guessed = false } = {}) {
    if (!isWeb(url)) return
    this.closePanel()
    if (inNewTab && this.current?.url) { this.select(this.addTab({ url, guessed, after: this.current })); return }
    this.current.guessed = guessed ? url : null
    this.load(this.current, url)
    this.focusPage()
  }

  back () { const h = this.current?.view?.webContents.navigationHistory; if (h?.canGoBack()) h.goBack() }
  forward () { const h = this.current?.view?.webContents.navigationHistory; if (h?.canGoForward()) h.goForward() }

  reload (fresh = false) {
    const tab = this.current
    if (!tab?.url) return
    if (tab.error || !tab.view) this.load(tab, tab.url)
    else if (fresh) tab.view.webContents.reloadIgnoringCache()
    else tab.view.webContents.reload()
  }

  stop () { this.current?.view?.webContents.stop() }

  zoom (by) {
    const page = this.current?.view?.webContents
    if (!page) return
    const now = page.getZoomFactor()
    const next = by === 0 ? 1 : by > 0 ? ZOOM.find((z) => z > now + 0.01) : ZOOM.findLast((z) => z < now - 0.01)
    if (next) page.setZoomFactor(next)
    this.update()
  }

  find (text, { next = false, back = false } = {}) {
    const page = this.current?.view?.webContents
    if (!page) return
    if (text) page.findInPage(text, { forward: !back, findNext: !next })
    else this.stopFind()
  }

  stopFind () {
    this.found = null
    this.current?.view?.webContents.stopFindInPage('keepSelection')
    this.update()
  }

  // ---- questions from websites ---------------------------------------------

  ask (page, name, details, answer) {
    const tab = this.tabs.find((x) => x.view?.webContents === page)
    const from = site(details.securityOrigin || details.requestingUrl || page.getURL())
    const question = permission(name, details, from || 'this page')
    if (question === 'yes' || question === 'no' || !tab || !from) { answer(question === 'yes'); return }
    const key = `${from} ${question.title}`
    const answers = this.browser.answersFor(this.session)
    if (answers.has(key)) { answer(answers.get(key)); return }
    tab.asks.push({ question, answer: (yes, remember) => { if (remember) answers.set(key, yes); answer(yes) } })
    this.nextAsk()
  }

  nextAsk () {
    const waiting = this.current?.asks[0]
    if (this.panel.open && this.panel.mode === 'ask' && this.panel.extra !== waiting?.question) { this.panel.open = false; this.float.setVisible(false) }
    if (waiting && !this.panel.open) this.openPanel('ask', waiting.question)
  }

  answerAsk (yes) {
    const first = this.current?.asks.shift()
    first?.answer(yes, true)
    if (this.panel.mode === 'ask') this.closePanel()
  }

  refuseAsks (tab) {
    for (const x of tab.asks.splice(0)) x.answer(false, false)
    if (tab === this.current && this.panel.open && this.panel.mode === 'ask') this.closePanel()
  }

  // ---- the right button ------------------------------------------------------

  openContext (tab, at) {
    const { clipboard } = require('electron')
    const page = tab.view.webContents
    const groups = []
    const act = (label, icon, run, enabled = true) => ({ label, icon, run, enabled })
    if (at.misspelledWord) groups.push(at.dictionarySuggestions.slice(0, 4).map((word) => act(word, 'pen', () => page.replaceMisspelling(word))))
    if (isWeb(at.linkURL)) {
      groups.push([
        act('Open link in a new tab', 'plus', () => this.addTab({ url: at.linkURL, after: tab })),
        act('Open link in a private window', 'private', () => this.browser.openWindow({ isPrivate: true, url: at.linkURL })),
        act('Copy link address', 'copy', () => clipboard.writeText(at.linkURL))
      ])
    }
    if (at.mediaType === 'image' && at.srcURL) {
      groups.push([
        ...(isWeb(at.srcURL) ? [act('Open picture in a new tab', 'plus', () => this.addTab({ url: at.srcURL, after: tab }))] : []),
        act('Copy picture', 'copy', () => page.copyImageAt(at.x, at.y)),
        act('Save picture', 'save', () => page.downloadURL(at.srcURL))
      ])
    }
    const chosen = at.selectionText.trim()
    if (at.isEditable) {
      groups.push([
        act('Cut', 'cut', () => page.cut(), at.editFlags.canCut),
        act('Copy', 'copy', () => page.copy(), at.editFlags.canCopy),
        act('Paste', 'file', () => page.paste(), at.editFlags.canPaste)
      ])
    } else if (chosen) {
      const short = chosen.length > 24 ? `${chosen.slice(0, 24)}…` : chosen
      groups.push([
        act('Copy', 'copy', () => page.copy()),
        act(`Search for “${short}”`, 'search', () => this.select(this.addTab({ url: searchUrl(chosen, this.browser.store.settings.engine), after: tab })))
      ])
    }
    if (!groups.length) {
      const { canBack, canForward } = this.state()
      groups.push([act('Back', 'left', () => this.back(), canBack), act('Forward', 'right', () => this.forward(), canForward), act('Reload', 'redo', () => this.reload())])
      groups.push([act('Print', 'print', () => page.print())])
    }
    groups.push([act('Inspect', 'code', () => page.inspectElement(at.x, at.y))])
    this.contextActions = groups.flat()
    let id = 0
    this.openPanel('context', { x: at.x, y: at.y - (this.wide ? BAR : 0), groups: groups.map((g) => g.map(({ label, icon, enabled }) => ({ id: id++, label, icon, enabled }))) })
  }

  runContext (id) {
    const action = this.contextActions?.[id]
    this.closePanel()
    if (action?.enabled) action.run()
  }

  // ---- the keyboard ------------------------------------------------------------

  key (event, input) {
    if (input.type !== 'keyDown') return
    const mod = process.platform === 'darwin' ? input.meta : input.control
    const key = input.key.length === 1 ? input.key.toLowerCase() : input.key
    const name = `${mod ? 'Mod+' : ''}${input.alt ? 'Alt+' : ''}${input.shift ? 'Shift+' : ''}${key}`
    const page = this.current?.view?.webContents
    const run = {
      'Mod+t': () => this.newTab(),
      'Mod+w': () => this.closeTab(this.current),
      'Mod+Shift+t': () => this.reopenTab(),
      'Mod+n': () => this.browser.openWindow(),
      'Mod+Shift+n': () => this.browser.openWindow({ isPrivate: true }),
      'Mod+Shift+w': () => this.win.close(),
      'Mod+l': () => this.openPanel('home'),
      'Alt+d': () => this.openPanel('home'),
      F6: () => this.openPanel('home'),
      'Mod+k': () => this.openPanel('home'),
      'Mod+h': () => this.openPanel('history'),
      'Mod+j': () => this.openPanel('downloads'),
      'Mod+Shift+o': () => this.openPanel('bookmarks'),
      'Mod+,': () => this.openPanel('settings'),
      'Mod+d': () => this.toggleBookmark(),
      'Mod+f': () => { if (page && !this.current.error) this.openPanel('find') },
      'Mod+p': () => page?.print(),
      'Mod+r': () => this.reload(),
      F5: () => this.reload(),
      'Mod+Shift+r': () => this.reload(true),
      'Mod+F5': () => this.reload(true),
      'Alt+ArrowLeft': () => this.back(),
      'Alt+ArrowRight': () => this.forward(),
      'Control+Tab': () => this.step(1),
      'Mod+Tab': () => this.step(1),
      'Mod+Shift+Tab': () => this.step(-1),
      'Mod+PageDown': () => this.step(1),
      'Mod+PageUp': () => this.step(-1),
      'Mod+=': () => this.zoom(1),
      'Mod++': () => this.zoom(1),
      'Mod+Shift++': () => this.zoom(1),
      'Mod+-': () => this.zoom(-1),
      'Mod+0': () => this.zoom(0),
      F11: () => this.win.setFullScreen(!this.win.isFullScreen()),
      F12: () => page?.toggleDevTools(),
      'Mod+Shift+i': () => page?.toggleDevTools()
    }[name] ?? (mod && !input.alt && !input.shift && /^[1-9]$/.test(key) ? () => this.select(key === '9' ? this.tabs.at(-1) : this.tabs[key - 1]) : null)
    if (!run) {
      if (key === 'Escape' && !this.panel.open && this.current?.loading) this.stop() // the page still gets the key
      return
    }
    event.preventDefault()
    run()
  }

  toggleBookmark () {
    const tab = this.current
    if (!isWeb(tab?.url ?? '')) return
    this.browser.store.toggleBookmark(tab.url, tab.title)
    this.browser.updateAll()
  }

  /** What it takes to open this window again. */
  saved () {
    const tabs = this.tabs.filter((x) => isWeb(x.url))
    return { bounds: this.win.getNormalBounds(), current: Math.max(0, tabs.indexOf(this.current)), tabs: tabs.map(({ url, title, icon }) => ({ url, title, icon })) }
  }
}

module.exports = { Window, UI, ground }
