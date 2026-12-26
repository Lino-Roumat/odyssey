// One window. Firefox keeps the tabs, the pages and the extensions; this puts Odyssey's line and menu in front of them.
import { isWeb, pretty, searchUrl, site, toAddress } from './address.mjs'
import { makeBar } from './bar.mjs'
import { makeHome } from './home.mjs'
import { makePanel } from './panel.mjs'
import { h } from './parts.mjs'
import { makeScreen } from './screen.mjs'

const { BLOCKER, Odyssey, within } = ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs')
const { Downloads } = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs')
const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs')
const { PrivateBrowsingUtils } = ChromeUtils.importESModule('resource://gre/modules/PrivateBrowsingUtils.sys.mjs')
const { SessionStore } = ChromeUtils.importESModule('resource:///modules/sessionstore/SessionStore.sys.mjs')
const { SessionWindowUI } = ChromeUtils.importESModule('resource:///modules/sessionstore/SessionWindowUI.sys.mjs')

const PAGES = ['home', 'bookmarks', 'history', 'downloads', 'extensions', 'settings', 'more', 'find']
const USING = { camera: 'Camera on', microphone: 'Microphone on', screen: 'Sharing your screen' }
const privately = PrivateBrowsingUtils.isWindowPrivate(window)
const root = document.documentElement

const tabIds = new WeakMap()
let nextTab = 1
const idOf = (tab) => { if (!tabIds.has(tab)) tabIds.set(tab, nextTab++); return tabIds.get(tab) }
const tabOf = (id) => gBrowser.tabs.find((t) => idOf(t) === id)
/** The address of a tab that is being filled with what it had the last time. */
const comingBack = (tab) => {
  if (!SessionStore.isTabRestoring(tab)) return ''
  const { entries = [], index = entries.length } = JSON.parse(SessionStore.getTabState(tab))
  return entries[index - 1]?.url ?? ''
}
const addressOf = (tab) => {
  const url = tab.linkedBrowser.currentURI?.spec ?? ''
  if (url !== 'about:blank') return isBlankPageURL(url) || url === 'about:privatebrowsing' ? '' : url
  // a tab that sleeps, or has only just started, already knows where it goes
  const going = SessionStore.getLazyTabValue(tab, 'url') || tab.linkedBrowser.userTypedValue || comingBack(tab)
  return isWeb(going) ? going : ''
}

/** Whether a tab has no website. An empty window that a page opened belongs to that page, and an extension can bring a homepage of its own. */
function isEmpty (tab) {
  const browser = tab.linkedBrowser
  return started && !addressOf(tab) && !browser.currentURI?.schemeIs('moz-extension') && !browser.browsingContext?.opener
}
/** Whether the homepage is what the keyboard is about. */
const atHome = () => screen.home() === gBrowser.selectedTab

/** What stands above a tab while more than one is on screen. */
function about (tab) {
  const url = addressOf(tab)
  return { id: idOf(tab), title: url ? tab.label || pretty(url) : 'New tab', site: site(url), icon: (url && tab.getAttribute('image')) || null, loading: tab.hasAttribute('busy'), empty: isEmpty(tab) }
}

let panel = { open: false, mode: 'home', turn: 0 }
let bookmarked = false
let found = null
let unseen = false
const downloads = new Map()
let drawBar, drawPanel, home
let screen // which tabs are on screen, and where
let started = false // the tabs of last time are in the window
let news = 0 // goes up when bookmarks or history change

// ---- what is on screen ----------------------------------------------------------------

function state () {
  const tab = gBrowser.selectedTab
  const url = addressOf(tab)
  return {
    private: privately,
    maximized: window.windowState === window.STATE_MAXIMIZED,
    panelOpen: panel.open && panel.mode !== 'find',
    title: url ? tab.label || pretty(url) : '',
    site: site(url),
    // a page about a problem is Odyssey's own, whatever the address says
    secure: !/^http:/i.test(url) || /^about:/.test(gBrowser.selectedBrowser.documentURI?.spec ?? '') || gBrowser.selectedBrowser.browsingContext?.currentWindowGlobal?.isPotentiallyTrustworthy === true || /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])([:/]|$)/i.test(url),
    icon: tab.getAttribute('image') || null,
    loading: tab.hasAttribute('busy'),
    othersLoading: gBrowser.visibleTabs.some((t) => t !== tab && t.hasAttribute('busy')),
    canBack: gBrowser.canGoBack,
    canForward: gBrowser.canGoForward,
    empty: !url,
    using: USING[tab.getAttribute('sharing')] ?? null,
    count: gBrowser.visibleTabs.length,
    downloads: { active: [...downloads.values()].some((d) => d.state === 'progressing'), unseen }
  }
}

function panelState () {
  const tab = gBrowser.selectedTab
  const url = addressOf(tab)
  const extensions = panel.mode === 'extensions' || panel.mode === 'home' ? extensionList() : []
  const blocker = panel.mode === 'home' && isWeb(url) ? extensions.find((x) => x.id === BLOCKER && x.opens) : null
  return {
    mode: panel.mode,
    turn: panel.turn,
    address: url ? pretty(url) : '',
    url,
    bookmarked,
    tabs: gBrowser.visibleTabs.map((t) => ({ ...about(t), current: t === tab, front: t === screen.front, beside: screen.has(t), corner: t === screen.corner })),
    full: screen.full,
    corner: tab === screen.corner,
    canReopen: SessionStore.getClosedTabCountForWindow(window) > 0,
    zoom: Math.round(ZoomManager.getZoomForBrowser(gBrowser.selectedBrowser) * 100),
    found,
    blocker: blocker && { id: blocker.id, name: blocker.name, text: /^\d/.test(blocker.badge) ? `${blocker.badge} blocked here` : blocker.badge ? 'Reload the page to start blocking' : 'Nothing blocked here' }, // "!" is a page that was there first
    extensions,
    updates: panel.mode === 'settings' ? { version: Odyssey.about?.version ?? '', engine: Odyssey.about?.engine ?? '', ...Odyssey.updates, recovery: Odyssey.recovery ? { ...Odyssey.recovery } : null } : null,
    downloads: panel.mode === 'downloads' ? [...downloads.values()].sort((a, b) => b.start - a.start).map(({ source, ...about }) => about) : null
  }
}

let waiting = false
/** Draws again, at most once for each frame. */
function update () {
  if (waiting || !drawBar) return
  waiting = true
  requestAnimationFrame(() => {
    waiting = false
    if (window.closed) return
    drawBar(state())
    drawPanel(panel.open ? panelState() : null)
    screen.draw()
    drawHome()
    holdFocus() // the button that had it can be gone
  })
}

function drawHome () {
  const typing = !!page.shadowRoot.activeElement?.closest('.home')
  const tab = screen.home()
  const others = tab && screen.has(tab) ? gBrowser.visibleTabs.filter((t) => !screen.has(t) && t !== screen.corner && !isEmpty(t)).map(about) : []
  home.draw(tab ? { tab: idOf(tab), private: privately, news, others } : null, tab && screen.placeOf(tab))
  if (typing && !atHome()) gBrowser.selectedBrowser.focus() // the website is there now
}

async function lookForBookmark () {
  const url = addressOf(gBrowser.selectedTab)
  const answer = !!url && await Odyssey.isBookmarked(url)
  if (url === addressOf(gBrowser.selectedTab)) { bookmarked = answer; update() }
}

const float = document.getElementById('odyssey-float') // the menu, and find
const page = document.getElementById('odyssey-page') // the homepage, and the lines between tabs

let follow = null // extensions change their numbers without telling the window

function openPanel (mode = 'home') {
  if (document.fullscreenElement || !PAGES.includes(mode) || (mode === 'find' && atHome())) return
  if (panel.open && panel.mode === 'find' && mode !== 'find') stopFind()
  panel = { open: true, mode, turn: panel.turn + 1 }
  if (mode === 'downloads') unseen = false
  float.dataset.open = mode
  if (mode === 'find') {
    const { top, right } = screen.placeOf(gBrowser.selectedTab)
    float.style.setProperty('--find-top', top)
    float.style.setProperty('--find-right', right)
  }
  clearInterval(follow)
  if (mode === 'home' || mode === 'extensions') follow = setInterval(update, 400)
  drawPanel(panelState())
  update()
}

function closePanel () {
  if (!panel.open) return
  if (panel.mode === 'find') stopFind()
  panel = { ...panel, open: false }
  delete float.dataset.open
  clearInterval(follow)
  drawPanel(null)
  gBrowser.selectedBrowser.focus()
  update()
}

// Firefox gives the focus to the page when a window or a tab is new, a moment after the menu or the homepage is there. Nothing behind them can be used, so they keep it.
let last = null
function holdFocus () {
  const layer = float.shadowRoot
  if (layer.activeElement || Services.focus.activeWindow !== window) return
  if (panel.open) {
    if (panel.mode !== 'find') (last?.isConnected && last.closest('.menu') ? last : layer.querySelector('.menu input') ?? layer.querySelector('.menu'))?.focus()
    return
  }
  if (page.shadowRoot.activeElement) return
  // the line at the top may have the focus here, and so may a question that Firefox asks
  const now = document.activeElement
  const lost = !now || now === document.body || now === root || now === gBrowser.selectedBrowser || document.getElementById('navigator-toolbox').contains(now)
  if (lost && atHome() && !gBrowser.selectedTab.hasAttribute('busy')) home.focus()
}
function keepFocus () {
  const back = () => requestAnimationFrame(holdFocus)
  for (const layer of [float.shadowRoot, page.shadowRoot]) {
    layer.addEventListener('focusin', (event) => { last = event.target })
    layer.addEventListener('focusout', back)
  }
  window.addEventListener('activate', back)
}

// ---- going places ---------------------------------------------------------------------

function open (url, { inNewTab = false, guessed = false, behind = false } = {}) {
  const safe = isWeb(url) || /^(about:|file:|view-source:)/i.test(url)
  if (!safe) return
  closePanel()
  // a name typed without https is tried with https first, and with http when that does not answer
  const options = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), ...(guessed && { schemelessInput: Ci.nsILoadInfo.SchemelessInputTypeSchemeless }) }
  const target = guessed ? url.replace(/^https:/, 'http:') : url
  if (behind || (inNewTab && addressOf(gBrowser.selectedTab))) openTrustedLinkIn(target, 'tab', { ...options, relatedToCurrent: true, inBackground: behind })
  else openTrustedLinkIn(target, 'current', { ...options, allowInheritPrincipal: false })
  if (!behind) gBrowser.selectedBrowser.focus()
}

function go (text, inNewTab) {
  const address = toAddress(text)
  open(address?.url ?? searchUrl(text, Odyssey.engine), { inNewTab, guessed: address?.guessed })
}

function newTab () {
  closePanel()
  gBrowser.selectedTab = gBrowser.addTrustedTab(BROWSER_NEW_TAB_URL, { skipAnimation: true })
}

/** One more place on the screen, with the homepage in it, where an address or an open tab can be chosen. */
function splitScreen () {
  closePanel()
  if (screen.full) return
  const tab = gBrowser.addTrustedTab(BROWSER_NEW_TAB_URL, { skipAnimation: true })
  screen.beside(screen.front, tab)
  gBrowser.selectedTab = tab
}

/** Puts a tab next to the one that is on screen, or takes it away from there. */
function toggleBeside (tab) {
  if (screen.has(tab)) screen.out(tab)
  else screen.beside(screen.front, tab)
}

function toggleCorner (tab) {
  if (tab === screen.corner) screen.fromCorner()
  else screen.toCorner(tab)
}

function selectTab (tab) {
  const empty = atHome() && screen.front
  closePanel()
  if (empty && screen.fill(empty, tab)) return // it was chosen for the empty place beside another tab
  gBrowser.selectedTab = tab
  gBrowser.selectedBrowser.focus()
}

/** The homepage has the address field already. Everywhere else it is in the menu. */
function typeAddress () {
  if (!atHome()) { openPanel('home'); return }
  closePanel()
  home.focus()
}

async function toggleBookmark () {
  const tab = gBrowser.selectedTab
  const url = addressOf(tab)
  if (!isWeb(url)) return
  if (await Odyssey.isBookmarked(url)) await Odyssey.removeBookmark(url)
  else await Odyssey.addBookmark(url, tab.label)
  lookForBookmark()
}

// ---- find on the page -------------------------------------------------------------------

let finder = null
const results = {
  onFindResult () {},
  onMatchesCountResult ({ searchString, current, total }) {
    if (!panel.open || panel.mode !== 'find' || searchString !== results.text) return
    found = { at: current, of: total }
    update()
  }
}

function find ({ text, next = false, back = false }) {
  const now = gBrowser.selectedBrowser.finder
  if (finder !== now) {
    finder?.removeResultListener(results)
    finder = now
    finder.addResultListener(results)
    finder.onFindbarOpen?.()
  }
  results.text = text
  if (!text) { found = null; finder.removeSelection(); finder.highlight(false, '', false); update(); return }
  if (next) finder.findAgain(text, back, false, false)
  else { finder.fastFind(text, false, false); finder.highlight(true, text, false) }
  finder.requestMatchesCount(text, { linksOnly: false })
}

function stopFind () {
  found = null
  if (!finder) return
  finder.highlight(false, '', false)
  finder.enableSelection()
  finder.onFindbarClose?.()
  finder.removeResultListener(results)
  finder = null
}

// ---- extensions ---------------------------------------------------------------------------

function extensionList () {
  const tab = gBrowser.selectedTab
  return gUnifiedExtensions.getActivePolicies().map((policy) => {
    const action = gUnifiedExtensions.browserActionFor(policy)?.action
    const icons = action?.getProperty(tab, 'icon') ?? {}
    const size = Object.keys(icons).map(Number).sort((a, b) => a - b).find((n) => n >= 32) ?? Math.max(...Object.keys(icons).map(Number))
    return {
      id: policy.id,
      name: policy.name,
      icon: icons[size] ?? null,
      title: action?.getProperty(tab, 'title') || policy.name,
      badge: action?.getProperty(tab, 'badgeText') || '',
      opens: !!action && action.getProperty(tab, 'enabled') !== false
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

function openExtension (id) {
  const policy = WebExtensionPolicy.getByID(id)
  const button = policy && gUnifiedExtensions.browserActionFor(policy)
  closePanel()
  button?.triggerAction(window)
}

// Firefox hangs its small windows (questions from websites, extensions) on buttons that Odyssey does not show. They hang on the line instead.
function hangOnTheLine () {
  const bar = document.getElementById('odyssey-bar').shadowRoot
  const hidden = document.getElementById('navigator-toolbox')
  const openPopup = XULPopupElement.prototype.openPopup
  XULPopupElement.prototype.openPopup = function (anchor, options, ...rest) {
    const arrow = this.localName === 'panel' && this.getAttribute('type') === 'arrow'
    if (!arrow || (anchor && !hidden.contains(anchor))) return openPopup.call(this, anchor, options, ...rest)
    const place = this.id === 'customizationui-widget-panel' ? 'tabs' : 'name'
    const position = place === 'tabs' ? 'bottomright topright' : 'bottomcenter topcenter'
    return openPopup.call(this, bar.getElementById(place), typeof options === 'object' && options ? { ...options, position } : { position })
  }
  // an extension's own small window opens by itself, without Firefox's list of extensions around it
  gUnifiedExtensions.openPanel = async () => {}
  gUnifiedExtensions.togglePanel = async () => openPanel('extensions')
}

// ---- everything the line and the menu can ask for -------------------------------------------

const actions = {
  minimize: () => window.minimize(),
  maximize: () => (window.windowState === window.STATE_MAXIMIZED ? window.restore() : window.maximize()),
  close: () => BrowserCommands.tryToCloseWindow(),
  back: () => gBrowser.goBack(),
  forward: () => gBrowser.goForward(),
  reload: () => BrowserCommands.reload(),
  stop: () => gBrowser.stop(),
  togglePanel: (mode) => (panel.open && panel.mode !== 'find' ? closePanel() : openPanel(mode)),
  openPanel,
  closePanel,
  go: ({ text, inNewTab }) => { if (text.trim()) go(text, inNewTab) },
  open: ({ url, inNewTab, behind }) => open(url, { inNewTab, behind }),
  selectTab: (id) => { const tab = tabOf(id); if (tab) selectTab(tab); else closePanel() },
  closeTab: (id) => { const tab = tabOf(id); if (tab) gBrowser.removeTab(tab) },
  newTab,
  typeAddress,
  splitScreen,
  toggleBeside: (id) => { const tab = tabOf(id); if (tab) toggleBeside(tab) },
  toggleCorner: (id) => { const tab = id ? tabOf(id) : gBrowser.selectedTab; if (tab) toggleCorner(tab) },
  useHome: () => { const tab = screen.home(); if (tab && !tab.selected) gBrowser.selectedTab = tab },
  reopenTab: () => { closePanel(); SessionWindowUI.undoCloseTab(window) },
  newWindow: () => { closePanel(); OpenBrowserWindow() },
  newPrivateWindow: () => { closePanel(); OpenBrowserWindow({ private: true }) },
  suggest: (text) => Odyssey.suggest(text, gBrowser.visibleTabs.filter((t) => t !== gBrowser.selectedTab && addressOf(t)).map((t) => ({ id: idOf(t), title: t.label, url: addressOf(t), icon: t.getAttribute('image') || null }))),
  toggleBookmark,
  bookmarks: () => Odyssey.bookmarks(),
  removeBookmark: async (url) => { await Odyssey.removeBookmark(url); lookForBookmark() },
  addBookmark: async ({ url, title }) => { if (!(await Odyssey.isBookmarked(url))) await Odyssey.addBookmark(url, title) },
  homeSites: () => Odyssey.homeSites(),
  hideSite: (name) => Odyssey.hideSite(name),
  showSite: (name) => Odyssey.showSite(name),
  history: () => Odyssey.history(),
  forget: (url) => Odyssey.forget(url),
  showDownload: (id) => downloads.get(id)?.source.showContainingDirectory(),
  cancelDownload: (id) => downloads.get(id)?.source.cancel(),
  zoom: (by) => { by === 0 ? FullZoom.reset() : by > 0 ? FullZoom.enlarge() : FullZoom.reduce(); setTimeout(update, 60) },
  print: () => { closePanel(); document.getElementById('cmd_print').doCommand() },
  devtools: () => { closePanel(); openDevTools() },
  sitePermissions: () => { closePanel(); gPermissionPanel.openPopup() },
  find,
  settings: () => Odyssey.settings(),
  set: ({ key, value }) => Odyssey.set(key, value),
  moreSettings: () => { closePanel(); openPreferences() },
  clearEverything: () => Odyssey.clearEverything(),
  openExtension,
  manageExtension: (id) => { closePanel(); BrowserAddonUI.manageAddon(id) },
  manageExtensions: () => { closePanel(); BrowserAddonUI.openAddonsMgr('addons://list/extension') },
  findExtensions: () => open('https://addons.mozilla.org/firefox/extensions/', { inNewTab: true }),
  lookForUpdate: () => Odyssey.lookForUpdate(),
  installUpdate: () => Odyssey.installUpdate(),
  retryStartup: () => Odyssey.retryStartup()
}
const send = (name, value) => actions[name](value)

function openDevTools () {
  const { require } = ChromeUtils.importESModule('resource://devtools/shared/loader/Loader.sys.mjs')
  require('devtools/client/framework/devtools-browser').gDevToolsBrowser.toggleToolboxCommand(window.gBrowser, ChromeUtils.now())
}

// Firefox's own shortcuts stay. These few open Odyssey's menu instead of a part of Firefox that is not on screen.
const INSTEAD = {
  cmd_newNavigatorTab: newTab,
  cmd_newNavigatorTabNoEvent: newTab,
  'Browser:OpenLocation': typeAddress,
  'Tools:Search': typeAddress,
  cmd_find: () => openPanel('find'),
  cmd_findAgain: () => (panel.mode === 'find' && panel.open && results.text ? find({ text: results.text, next: true }) : openPanel('find')),
  cmd_findPrevious: () => (panel.mode === 'find' && panel.open && results.text ? find({ text: results.text, next: true, back: true }) : openPanel('find')),
  'Browser:ShowAllHistory': () => openPanel('history'),
  key_gotoHistory: () => openPanel('history'),
  'Tools:Downloads': () => openPanel('downloads'),
  'Browser:ShowAllBookmarks': () => openPanel('bookmarks'),
  'Browser:SearchBookmarks': typeAddress,
  'Browser:AddBookmarkAs': toggleBookmark,
  viewBookmarksSidebarKb: () => openPanel('bookmarks'),
  viewBookmarksToolbarKb: () => openPanel('bookmarks'),
  cmd_openUnifiedExtensionsPanel: () => openPanel('extensions'),
  'odyssey-settings': () => openPanel('settings'),
  'odyssey-address': typeAddress,
  'odyssey-private': () => actions.newPrivateWindow(),
  'odyssey-split': splitScreen,
  'odyssey-corner': () => toggleCorner(gBrowser.selectedTab),
  'Browser:AddTabSplitView': splitScreen,
  'Browser:SeparateTabSplitView': () => { if (screen.has(screen.front)) screen.only(screen.front) }
}

function wireKeys () {
  window.addEventListener('command', (event) => {
    const run = INSTEAD[event.target.id]
    if (!run) return
    event.stopImmediatePropagation()
    event.preventDefault()
    run()
  }, true)
  document.getElementById('key_undoCloseWindow')?.remove() // Ctrl Shift N opens a private window here, as in most browsers
  const keys = document.createXULElement('keyset')
  for (const [id, about] of Object.entries({ 'odyssey-private': { key: 'N', modifiers: 'accel,shift' }, 'odyssey-settings': { key: ',', modifiers: 'accel' }, 'odyssey-address': { keycode: 'VK_F6' }, 'odyssey-split': { key: 'L', modifiers: 'accel,shift' }, 'odyssey-corner': { key: 'F', modifiers: 'accel,shift' } })) {
    const key = document.createXULElement('key')
    key.id = id
    for (const [name, value] of Object.entries(about)) key.setAttribute(name, value)
    keys.append(key)
  }
  document.getElementById('mainKeyset').after(keys)
}

// ---- listening ------------------------------------------------------------------------------

function wireTabs () {
  for (const name of ['TabOpen', 'TabClose', 'TabMove', 'TabAttrModified', 'TabPinned', 'TabUnpinned', 'TabShow', 'TabHide', 'SSTabRestored']) gBrowser.tabContainer.addEventListener(name, update)
  gBrowser.tabContainer.addEventListener('TabSelect', () => {
    if (panel.open && panel.mode === 'find') closePanel()
    lookForBookmark()
    update()
  })
  gBrowser.addProgressListener({
    QueryInterface: ChromeUtils.generateQI(['nsIWebProgressListener', 'nsISupportsWeakReference']),
    onLocationChange (progress, request, location, flags) {
      if (!progress.isTopLevel) return
      if (panel.open && panel.mode === 'find' && !(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT)) closePanel()
      lookForBookmark()
      update()
    },
    onStateChange: update,
    onSecurityChange: update
  })
  window.addEventListener('sizemodechange', update)
  window.addEventListener('fullscreen', update)
  window.addEventListener('MozDOMFullscreen:Entered', closePanel)
  window.addEventListener('deactivate', (event) => { if (event.target === window && panel.open && panel.mode !== 'find' && addressOf(gBrowser.selectedTab)) closePanel() })
  const listen = (events, run) => {
    PlacesUtils.observers.addListener(events, run)
    window.addEventListener('unload', () => PlacesUtils.observers.removeListener(events, run), { once: true })
  }
  listen(['bookmark-added', 'bookmark-removed'], () => lookForBookmark())
  let soon = null // many can change at once
  listen(['bookmark-added', 'bookmark-removed', 'page-visited', 'page-removed', 'history-cleared'], () => { clearTimeout(soon); soon = setTimeout(() => { news++; update() }, 100) })
}

async function wireDownloads () {
  let next = 1
  const ids = new Map()
  const read = (d) => ({
    source: d,
    id: ids.get(d),
    name: PathUtils.filename(d.target.path),
    state: d.succeeded ? 'completed' : !d.stopped ? 'progressing' : d.canceled ? 'cancelled' : 'interrupted',
    received: d.succeeded ? d.target.size || d.currentBytes : d.currentBytes,
    total: d.hasProgress ? d.totalBytes : 0,
    start: +d.startTime
  })
  const view = {
    onDownloadAdded (d) { ids.set(d, next++); downloads.set(ids.get(d), read(d)); update() },
    onDownloadChanged (d) {
      const before = downloads.get(ids.get(d))
      const now = read(d)
      downloads.set(now.id, now)
      if (before?.state === 'progressing' && now.state === 'completed') unseen = !(panel.open && panel.mode === 'downloads')
      update()
    },
    onDownloadRemoved (d) { downloads.delete(ids.get(d)); ids.delete(d); update() }
  }
  const list = await Downloads.getList(privately ? Downloads.PRIVATE : Downloads.PUBLIC)
  await list.addView(view)
  window.addEventListener('unload', () => list.removeView(view), { once: true })
}

/** Firefox offers this for a link already. It gets the name it has everywhere else here. */
function nameSplitScreen () {
  const item = document.getElementById('context-openlinkinsplitview')
  if (!item) return
  item.removeAttribute('data-l10n-id')
  item.setAttribute('label', 'Open Link in Split Screen')
}

/** The tabs that were open in the Odyssey before this one, read by Odyssey.sys.mjs. They load when they are looked at. */
function openWaitingTabs () {
  const tabs = Odyssey.waitingTabs
  if (!tabs || privately) return
  Odyssey.waitingTabs = null
  const empty = gBrowser.tabs.length === 1 && !addressOf(gBrowser.selectedTab) ? gBrowser.selectedTab : null
  const made = tabs.map((t) => gBrowser.addTrustedTab(t.url, { skipAnimation: true, createLazyBrowser: true, lazyTabTitle: t.title || undefined }))
  if (empty) { closePanel(); gBrowser.selectedTab = made[0]; gBrowser.removeTab(empty) }
  Odyssey.waitingTabsOpened()
}

function start () {
  const style = () => ['style.css', 'browser.css'].map((name) => h('link', { rel: 'stylesheet', href: `chrome://odyssey/content/${name}` }))
  const bar = document.getElementById('odyssey-bar').attachShadow({ mode: 'open' })
  const layer = float.attachShadow({ mode: 'open' })
  const under = page.attachShadow({ mode: 'open' })
  for (const place of [bar, layer, under]) place.append(...style())
  drawBar = makeBar(bar, send)
  home = makeHome(under, send)
  drawPanel = makePanel(layer, send)
  screen = makeScreen({ layer: under, style, about, send, changed: update })
  // messages about a page (a pop-up that was stopped, for example) come under the line
  document.getElementById('browser').before(document.getElementById('notifications-toolbar') ?? '', document.getElementById('tab-notification-deck') ?? '')
  nameSplitScreen()
  keepFocus()
  wireKeys()
  wireTabs()
  drawBar(state())
  const recoverStart = (error) => {
    Odyssey.recover(error)
    // Keep the window usable: Settings has a clear retry action for this failure.
    root.setAttribute('odyssey-recovery', 'true')
    root.setAttribute('odyssey-ready', 'true')
    started = true
    try { screen.bringBack(); update() } catch {}
  }
  within(delayedStartupPromise, 'startup').then(async () => {
    try {
      hangOnTheLine()
      await within(wireDownloads(), 'download initialization')
      openWaitingTabs()
      await within(lookForBookmark(), 'bookmark check')
      // The homepage only shows when no tab of last time comes back, and never waits forever.
      await within(Promise.all([Odyssey.ready ?? Promise.resolve(), SessionStore.promiseAllWindowsRestored]), 'startup and window restoration')
      started = true
      screen.bringBack()
      update()
      root.setAttribute('odyssey-ready', 'true')
      if (Odyssey.recovery) root.setAttribute('odyssey-recovery', 'true')
      else root.removeAttribute('odyssey-recovery')
    } catch (error) {
      recoverStart(error)
    }
  }).catch(recoverStart)
}

window.odyssey = { update, open: openPanel, openWaitingTabs, refresh: update }
if (window.gBrowser) start()
else window.addEventListener('DOMContentLoaded', start, { once: true })
