'use strict'
const { app, ipcMain, nativeTheme, protocol, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { Store } = require('./store')
const { Downloads } = require('./downloads')
const { Updates } = require('./updates')
const { Window, UI, ground } = require('./window')
const { permission } = require('./words')
const { ENGINES, isWeb, suggest, site, pretty } = require('./address')

const UI_FOLDER = path.join(__dirname, '..', 'ui')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2' }
const RULES = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data:"

protocol.registerSchemesAsPrivileged([{ scheme: 'odyssey', privileges: { standard: true, secure: true } }])
app.setName('Odyssey')
app.setAppUserModelId('odyssey.browser')
// Websites choose what to send by this line, so it names only the engine that draws them.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|odyssey)\/\S+/gi, '')

class Browser {
  constructor () {
    this.windows = new Set()
    this.preload = path.join(__dirname, 'preload.js')
    this.uiPartition = 'odyssey-ui'
    this.store = new Store(path.join(app.getPath('userData'), 'data'))
    this.downloads = new Downloads(() => app.getPath('downloads'), () => this.updateAll())
    this.updates = new Updates({ version: app.getVersion(), updater: app.isPackaged ? require('electron-updater').autoUpdater : null, changed: () => this.updateAll() })
    this.answers = new WeakMap()
    this.ready = new WeakSet()
    this.privateCount = 0
    nativeTheme.themeSource = this.store.settings.theme
    nativeTheme.on('updated', () => { for (const w of this.windows) w.win.setBackgroundColor(ground()) })
    session.fromPartition(this.uiPartition).protocol.handle('odyssey', (request) => this.serve(request))
    ipcMain.handle('ui', (event, name, value) => {
      const window = [...this.windows].find((w) => w.win.webContents === event.sender || w.float.webContents === event.sender)
      if (!window || !event.senderFrame?.url.startsWith(UI) || !Object.hasOwn(actions, name)) return
      return actions[name](window, value)
    })
  }

  /** The browser's own pages, from its own folder and nowhere else. */
  async serve (request) {
    const file = path.join(UI_FOLDER, path.normalize(new URL(request.url).pathname))
    const type = TYPES[path.extname(file)]
    if (!file.startsWith(UI_FOLDER + path.sep) || !type) return new Response('', { status: 404 })
    try {
      return new Response(await fs.promises.readFile(file), { headers: { 'content-type': type, 'content-security-policy': RULES } })
    } catch { return new Response('', { status: 404 }) }
  }

  /** Private windows each get a memory of their own, which is gone when they close. */
  sessionFor (isPrivate) {
    const s = isPrivate ? session.fromPartition(`private-${++this.privateCount}`) : session.defaultSession
    if (!this.ready.has(s)) {
      this.ready.add(s)
      this.downloads.watch(s)
      s.setPermissionRequestHandler((page, name, answer, details) => {
        const window = page && this.windowOf(page)
        if (window) window.ask(page, name, details, answer)
        else answer(false)
      })
      s.setPermissionCheckHandler((page, name, origin, details) => {
        const question = permission(name, { ...details, mediaTypes: details.mediaType ? [details.mediaType] : [] }, site(origin))
        return question === 'yes' || (question !== 'no' && this.answersFor(s).get(`${site(origin)} ${question.title}`) === true)
      })
    }
    return s
  }

  answersFor (s) {
    if (!this.answers.has(s)) this.answers.set(s, new Map())
    return this.answers.get(s)
  }

  windowOf (page) { return [...this.windows].find((w) => w.tabs.some((t) => t.view?.webContents === page)) }

  openWindow (options = {}) {
    if (!options.isPrivate) this.leaving = false
    const near = [...this.windows].at(-1)?.win.getNormalBounds()
    const window = new Window(this, { ...(near && { bounds: { x: near.x + 28, y: near.y + 28, width: near.width, height: near.height } }), ...options })
    this.windows.add(window)
    return window
  }

  updateAll () { for (const w of this.windows) w.update() }

  tabsChanged () {
    if (this.leaving) return
    const open = [...this.windows].filter((w) => !w.private && !w.gone).map((w) => w.saved()).filter((w) => w.tabs.length)
    this.store.windows = open
    this.store.save('windows')
  }

  /** Closing the last window ends the browser, so its tabs are kept for the next time. */
  closing (window) {
    if ([...this.windows].filter((w) => !w.private).length <= 1 && !window.private) { this.tabsChanged(); this.leaving = true }
  }

  closed (window) {
    this.windows.delete(window)
    if (window.private) { window.session.clearStorageData(); window.session.clearCache() }
    this.tabsChanged()
  }

  start (urls) {
    const saved = this.store.settings.restore ? this.store.windows.filter((w) => Array.isArray(w?.tabs) && w.tabs.length) : []
    for (const { tabs, current, bounds } of saved) this.openWindow({ tabs: tabs.filter((t) => isWeb(t?.url ?? '')), current, bounds })
    if (urls.length || !this.windows.size) this.openUrls(urls)
  }

  openUrls (urls) {
    const window = [...this.windows].findLast((w) => !w.private)
    this.leaving = false
    if (!window) { this.openWindow({ tabs: urls.map((url) => ({ url })) }); return }
    for (const url of urls) window.select(window.addTab({ url }))
    if (window.win.isMinimized()) window.win.restore()
    window.win.focus()
  }

  async clearEverything () {
    this.store.clearHistory()
    const s = session.defaultSession
    await Promise.all([s.clearStorageData(), s.clearCache(), s.clearAuthCache()])
    this.answers.delete(s)
    for (const w of this.windows) if (!w.private) w.closedTabs = []
    this.updateAll()
  }
}

/** Everything the browser's own pages can ask for. */
const actions = {
  minimize: (w) => w.win.minimize(),
  maximize: (w) => (w.win.isMaximized() ? w.win.unmaximize() : w.win.maximize()),
  close: (w) => w.win.close(),
  back: (w) => w.back(),
  forward: (w) => w.forward(),
  reload: (w) => w.reload(),
  stop: (w) => w.stop(),
  togglePanel: (w, mode) => (w.menuOpen ? w.closePanel() : w.openPanel(mode === 'downloads' ? mode : 'home')),
  openPanel: (w, mode) => { if (['home', 'bookmarks', 'history', 'downloads', 'settings', 'more', 'find'].includes(mode)) w.openPanel(mode) },
  closePanel: (w) => w.closePanel(),
  go: (w, { text, inNewTab }) => { if (String(text).trim()) w.go(String(text), !!inNewTab) },
  open: (w, { url, inNewTab }) => w.open(String(url), { inNewTab: !!inNewTab }),
  selectTab: (w, id) => { w.select(w.tabs.find((t) => t.id === id)); w.closePanel() },
  closeTab: (w, id) => w.closeTab(w.tabs.find((t) => t.id === id)),
  newTab: (w) => w.newTab(),
  reopenTab: (w) => { w.closePanel(); w.reopenTab() },
  newWindow: (w) => { w.closePanel(); browser.openWindow() },
  newPrivateWindow: (w) => { w.closePanel(); browser.openWindow({ isPrivate: true }) },
  zoom: (w, by) => w.zoom(Number(by)),
  print: (w) => { w.closePanel(); w.current?.view?.webContents.print() },
  find: (w, { text, next, back }) => w.find(String(text), { next: !!next, back: !!back }),
  answer: (w, yes) => w.answerAsk(yes === true),
  context: (w, id) => w.runContext(id),
  toggleBookmark: (w) => w.toggleBookmark(),
  removeBookmark: (w, url) => { if (browser.store.isBookmarked(url)) browser.store.toggleBookmark(url); w.update() },
  bookmarks: () => browser.store.bookmarks.map(({ url, title }) => ({ url, title, site: site(url) })),
  history: () => browser.store.recent().map(({ url, title, last }) => ({ url, title: title || pretty(url), site: site(url), last })),
  forget: (w, url) => browser.store.forget(url),
  clearEverything: () => browser.clearEverything(),
  suggest: (w, text) => suggest({
    text: String(text).slice(0, 2000),
    tabs: w.tabs.filter((t) => t !== w.current && isWeb(t.url)),
    bookmarks: browser.store.bookmarks,
    history: [...browser.store.history.values()],
    engine: browser.store.settings.engine
  }),
  settings: () => ({ ...browser.store.settings, engines: Object.entries(ENGINES).map(([id, { name }]) => ({ id, name })) }),
  set: (w, { key, value }) => {
    if (browser.store.set(key, value) && key === 'theme') nativeTheme.themeSource = value
  },
  showDownload: (w, id) => { const d = browser.downloads.find(id); if (d) shell.showItemInFolder(d.path) },
  cancelDownload: (w, id) => browser.downloads.cancel(id),
  lookForUpdate: () => browser.updates.look(),
  installUpdate: () => {
    // the installer may not wait for a slow goodbye, so everything is saved first
    browser.tabsChanged()
    browser.store.flush()
    browser.updates.install()
  }
}

const urlsIn = (list) => list.slice(1).filter(isWeb)
let browser

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (event, argv) => {
    const urls = urlsIn(argv)
    if (urls.length) browser?.openUrls(urls)
    else browser?.openWindow()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => browser?.store.flush())
  app.on('before-quit', () => { if (browser) { browser.tabsChanged(); browser.leaving = true } })
  app.whenReady().then(() => {
    browser = new Browser()
    browser.start(urlsIn(process.argv))
  })
}
