// What all windows share: the settings, bookmarks and history, the first start, and new versions.
import { AppConstants } from 'resource://gre/modules/AppConstants.sys.mjs'
import { ENGINES, isWeb, pretty, site, suggest } from 'chrome://odyssey/content/address.mjs'
import { homeSites } from 'chrome://odyssey/content/sites.mjs'

const lazy = {}
ChromeUtils.defineESModuleGetters(lazy, {
  AboutNewTab: 'resource:///modules/AboutNewTab.sys.mjs',
  AddonManager: 'resource://gre/modules/AddonManager.sys.mjs',
  BrowserWindowTracker: 'resource:///modules/BrowserWindowTracker.sys.mjs',
  ExtensionPermissions: 'resource://gre/modules/ExtensionPermissions.sys.mjs',
  PlacesBrowserStartup: 'moz-src:///browser/components/places/PlacesBrowserStartup.sys.mjs',
  PlacesUtils: 'resource://gre/modules/PlacesUtils.sys.mjs',
  SessionSaver: 'resource:///modules/sessionstore/SessionSaver.sys.mjs',
  Sanitizer: 'resource:///modules/Sanitizer.sys.mjs',
  setTimeout: 'resource://gre/modules/Timer.sys.mjs'
})

export const BLOCKER = 'uBlock0@raymondhill.net'
const { prefs } = Services
const HAS_BOOKMARK = 'EXISTS (SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id)'
const THEMES = { light: 0, dark: 1 }

async function rows (sql, values = {}) {
  const connection = await lazy.PlacesUtils.promiseDBConnection()
  const found = await connection.executeCached(sql, values)
  return found.map((r) => ({
    url: r.getResultByName('url'),
    title: r.getResultByName('title') || '',
    visits: r.getResultByName('visits') ?? 0,
    last: (r.getResultByName('last') ?? 0) / 1000
  }))
}

export const Odyssey = {
  about: null,

  /** Runs once, before the first window opens. */
  start () {
    lazy.AboutNewTab.newTabURL = 'about:blank'
    this.useTheme()
    this.blockerReady = this.openBlockerInPrivate().catch(console.error)
    this.ready = this.prepare().catch(console.error)
  },

  async prepare () {
    this.about = await (await fetch('chrome://odyssey/content/version.json')).json()
    if (!prefs.getBoolPref('odyssey.imported', false)) {
      await this.importOld()
      prefs.setBoolPref('odyssey.imported', true)
      prefs.savePrefFile(null)
    }
  },

  /** The ad blocker works in private windows too. The person can turn that off, so this is done once. */
  async openBlockerInPrivate () {
    if (prefs.getBoolPref('odyssey.blocker.private', false)) return
    await lazy.AddonManager.readyPromise
    const blocker = await lazy.AddonManager.getAddonByID(BLOCKER)
    if (!blocker) return
    await lazy.ExtensionPermissions.add(BLOCKER, { permissions: ['internal:privateBrowsingAllowed'], origins: [] })
    if (blocker.isActive) await blocker.reload()
    prefs.setBoolPref('odyssey.blocker.private', true)
  },

  // ---- settings -------------------------------------------------------------------

  get engine () {
    const chosen = prefs.getStringPref('odyssey.engine', 'google')
    return Object.hasOwn(ENGINES, chosen) ? chosen : 'google'
  },

  settings () {
    return {
      theme: prefs.getStringPref('odyssey.theme', 'system'),
      engine: this.engine,
      engines: Object.entries(ENGINES).map(([id, { name }]) => ({ id, name })),
      restore: prefs.getIntPref('browser.startup.page', 3) === 3
    }
  },

  set (key, value) {
    if (key === 'theme' && ['system', 'light', 'dark'].includes(value)) { prefs.setStringPref('odyssey.theme', value); this.useTheme() }
    if (key === 'engine' && Object.hasOwn(ENGINES, value)) prefs.setStringPref('odyssey.engine', value)
    if (key === 'restore' && typeof value === 'boolean') prefs.setIntPref('browser.startup.page', value ? 3 : 0)
  },

  useTheme () {
    const theme = prefs.getStringPref('odyssey.theme', 'system')
    if (Object.hasOwn(THEMES, theme)) prefs.setIntPref('ui.systemUsesDarkTheme', THEMES[theme])
    else prefs.clearUserPref('ui.systemUsesDarkTheme')
  },

  // ---- bookmarks and history --------------------------------------------------------

  async suggest (text, tabs) {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6)
    if (!words.length) return []
    const values = Object.fromEntries(words.map((w, i) => [`w${i}`, `%${w.replace(/[/%_]/g, '/$&')}%`]))
    const matches = words.map((w, i) => `(h.url LIKE :w${i} ESCAPE '/' OR h.title LIKE :w${i} ESCAPE '/')`).join(' AND ')
    const pick = (which) => rows(`SELECT h.url, h.title, h.visit_count AS visits, h.last_visit_date AS last FROM moz_places h WHERE h.hidden = 0 AND ${which} AND ${matches} ORDER BY h.frecency DESC LIMIT 60`, values)
    const [bookmarks, history] = await Promise.all([pick(HAS_BOOKMARK), pick('h.last_visit_date IS NOT NULL')])
    return suggest({ text, tabs, bookmarks: bookmarks.filter((x) => isWeb(x.url)), history: history.filter((x) => isWeb(x.url)), engine: this.engine })
  },

  async bookmarks () {
    const all = await rows('SELECT h.url, coalesce(b.title, h.title) AS title, 0 AS visits, b.dateAdded AS last FROM moz_bookmarks b JOIN moz_places h ON h.id = b.fk WHERE b.type = 1 AND substr(h.url, 1, 6) <> \'place:\' GROUP BY h.id ORDER BY b.dateAdded DESC, b.id DESC LIMIT 500')
    return all.map((x) => ({ url: x.url, title: x.title || pretty(x.url), site: site(x.url) }))
  },

  async history () {
    const all = await rows('SELECT h.url, h.title, h.visit_count AS visits, h.last_visit_date AS last FROM moz_places h WHERE h.hidden = 0 AND h.last_visit_date IS NOT NULL ORDER BY h.last_visit_date DESC LIMIT 200')
    return all.map((x) => ({ url: x.url, title: x.title || pretty(x.url), site: site(x.url), last: x.last }))
  },

  async isBookmarked (url) {
    try { return !!(await lazy.PlacesUtils.bookmarks.fetch({ url })) } catch { return false }
  },

  async addBookmark (url, title) {
    await lazy.PlacesUtils.bookmarks.insert({ parentGuid: lazy.PlacesUtils.bookmarks.unfiledGuid, url, title: title || pretty(url) })
  },

  async removeBookmark (url) {
    const found = []
    await lazy.PlacesUtils.bookmarks.fetch({ url }, (b) => found.push(b.guid))
    for (const guid of found) await lazy.PlacesUtils.bookmarks.remove(guid)
  },

  forget: (url) => lazy.PlacesUtils.history.remove(url),

  // ---- the websites on the homepage --------------------------------------------------

  /** The names of websites that the person took off the homepage. */
  get hidden () {
    try { return JSON.parse(prefs.getStringPref('odyssey.home.hidden')) } catch { return [] }
  },

  hideSite (name) { prefs.setStringPref('odyssey.home.hidden', JSON.stringify([...new Set([...this.hidden, name])])) },
  showSite (name) { prefs.setStringPref('odyssey.home.hidden', JSON.stringify(this.hidden.filter((x) => x !== name))) },

  async homeSites () {
    const connection = await lazy.PlacesUtils.promiseDBConnection()
    const read = async (sql) => (await connection.executeCached(sql)).map((r) => Object.fromEntries(['url', 'title', 'visits', 'rank', 'added'].map((name) => [name, r.getResultByName(name)])))
    const [bookmarks, history] = await Promise.all([
      read("SELECT h.url, coalesce(b.title, h.title) AS title, h.visit_count AS visits, h.frecency AS rank, b.dateAdded AS added FROM moz_bookmarks b JOIN moz_places h ON h.id = b.fk WHERE b.type = 1 AND substr(h.url, 1, 4) = 'http' GROUP BY h.id ORDER BY h.frecency DESC, b.dateAdded DESC LIMIT 20"),
      read('SELECT h.url, h.title, h.visit_count AS visits, h.frecency AS rank, 0 AS added FROM moz_places h WHERE h.hidden = 0 AND h.last_visit_date IS NOT NULL ORDER BY h.frecency DESC LIMIT 1000')
    ])
    return Promise.all(homeSites({ bookmarks, history, hidden: this.hidden }).map(async (x) => ({ ...x, icon: await this.icon(x.url) })))
  },

  /** A website's small picture, kept from the last visit, so nothing is asked from the internet. */
  async icon (url) {
    try { return (await lazy.PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url), 40))?.dataURI.spec ?? null } catch { return null }
  },

  // ---- clearing ------------------------------------------------------------------------

  /** Bookmarks, extensions and saved passwords stay. */
  async clearEverything () {
    prefs.clearUserPref('odyssey.home.hidden') // it has names of websites in it
    await lazy.Sanitizer.sanitize(['cache', 'cookies', 'offlineApps', 'history', 'formdata', 'downloads', 'sessions', 'siteSettings'], { ignoreTimespan: true })
  },

  // ---- the first start after the earlier Odyssey --------------------------------------

  /** Odyssey 0.2 and before kept bookmarks, history, open tabs and settings as small files. They are read, and left as they are. */
  async importOld () {
    const place = (name) => Services.dirsvc.get(name, Ci.nsIFile).path
    const folder = PathUtils.join(AppConstants.platform === 'win' ? place('AppData') : Services.env.get('XDG_CONFIG_HOME') || PathUtils.join(place('Home'), '.config'), 'Odyssey', 'data')
    const read = async (name) => { try { return await IOUtils.readJSON(PathUtils.join(folder, `${name}.json`)) } catch { return null } }
    const list = (x) => (Array.isArray(x) ? x : [])

    const settings = await read('settings')
    if (settings) for (const key of ['theme', 'engine', 'restore']) this.set(key, settings[key])

    const tabs = settings?.restore !== false ? list(await read('windows')).flatMap((w) => list(w?.tabs)).filter((t) => isWeb(t?.url)) : []
    let opened = null
    if (tabs.length) {
      await Promise.race([this.blockerReady, new Promise((resolve) => lazy.setTimeout(resolve, 5000))])
      // the first window opens them, now or when it is there
      opened = new Promise((resolve) => { this.waitingTabsOpened = resolve })
      this.waitingTabs = tabs
      lazy.BrowserWindowTracker.getTopWindow({ private: false })?.odyssey?.openWaitingTabs()
    }

    // on its first start Firefox empties the bookmarks once more, so wait until it is done
    await new Promise((resolve) => {
      const topic = 'places-browser-init-complete'
      const done = () => { Services.obs.removeObserver(done, topic); resolve() }
      Services.obs.addObserver(done, topic)
      lazy.PlacesBrowserStartup.notifyIfInitializationComplete() // the message comes at once when it is done already
    })
    for (const { url, title } of list(await read('bookmarks')).reverse()) {
      if (isWeb(url) && !(await this.isBookmarked(url))) await this.addBookmark(url, title)
    }
    const pages = list(await read('history')).filter((x) => isWeb(x?.url) && Number.isFinite(x.last)).map((x) => ({ url: x.url, title: x.title || undefined, visits: [{ date: new Date(Math.min(x.last, Date.now())) }] }))
    if (pages.length) await lazy.PlacesUtils.history.insertMany(pages)

    // Firefox writes down which tabs are open only now and then. Until these are, they are not brought over yet.
    if (opened) { await opened; await lazy.SessionSaver.run() }
  },

  // ---- new versions ------------------------------------------------------------------

  /** Where the look for a newer version stands, for the settings. Nothing happens until someone asks for it. */
  updates: { step: Services.appinfo.OS === 'WINNT' ? 'idle' : 'off' },

  toUpdate (step, about = {}) {
    this.updates = { step, ...about }
    for (const window of lazy.BrowserWindowTracker.orderedWindows) window.odyssey?.update()
  },

  /** A newer version is downloaded as soon as it is found. */
  async lookForUpdate () {
    if (!['idle', 'newest', 'failed'].includes(this.updates.step)) return
    this.toUpdate('looking')
    try {
      const from = prefs.getStringPref('odyssey.update.url')
      const news = await this.get(`${from}latest.yml`)
      const read = (name) => new RegExp(`^${name}: *['"]?([^'"\\s]+)`, 'm').exec(new TextDecoder().decode(news))?.[1] ?? ''
      const [next, name, sha512] = ['version', 'path', 'sha512'].map(read)
      if (!/^\d+(\.\d+)+$/.test(next) || !/^[\w.-]+\.exe$/.test(name) || !sha512) throw new Error('The list of versions cannot be read')
      if (Services.vc.compare(next, this.about.version) <= 0) { this.toUpdate('newest'); return }
      this.toUpdate('getting', { next, percent: 0 })
      const bytes = await this.get(from + name, (percent) => { if (percent !== this.updates.percent) this.toUpdate('getting', { next, percent }) })
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-512', bytes))
      if (digest.toBase64() !== sha512) throw new Error('The new version is not the file that was published')
      this.installer = PathUtils.join(PathUtils.tempDir, 'odyssey-update', name)
      await IOUtils.makeDirectory(PathUtils.parent(this.installer), { ignoreExisting: true })
      await IOUtils.write(this.installer, bytes)
      this.toUpdate('ready', { next })
    } catch (error) {
      console.error(error)
      this.toUpdate('failed')
    }
  },

  async get (url, tell = () => {}) {
    const answer = await fetch(url, { cache: 'no-store' })
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`)
    const size = Number(answer.headers.get('content-length'))
    const parts = []
    let done = 0
    for await (const part of answer.body) {
      parts.push(part)
      done += part.length
      if (size) tell(Math.floor(done / size * 100))
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer())
  },

  /** Lets the installer take over: it waits until this browser is closed, and opens the new one. */
  installUpdate () {
    if (this.updates.step !== 'ready') return
    const program = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile)
    program.initWithPath(this.installer)
    const run = Cc['@mozilla.org/process/util;1'].createInstance(Ci.nsIProcess)
    run.init(program)
    const words = ['--updated', '--force-run']
    run.runwAsync(words, words.length)
    Services.startup.quit(Ci.nsIAppStartup.eForceQuit)
  }
}
