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
  setTimeout: 'resource://gre/modules/Timer.sys.mjs',
  clearTimeout: 'resource://gre/modules/Timer.sys.mjs'
})

export const BLOCKER = 'uBlock0@raymondhill.net'
const { prefs } = Services
const HAS_BOOKMARK = 'EXISTS (SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id)'
const THEMES = { light: 0, dark: 1 }
const STARTUP_TIMEOUT = 15000

/** Gives a startup operation a deadline instead of leaving the window waiting forever. */
export function within (promise, label, ms = STARTUP_TIMEOUT) {
  let timer
  const expired = new Promise((_, reject) => {
    timer = lazy.setTimeout(() => reject(new Error(`${label} did not finish within ${ms / 1000} seconds`)), ms)
  })
  return Promise.race([promise, expired]).finally(() => lazy.clearTimeout(timer))
}

async function rows (sql, values = {}) {
  const connection = await within(lazy.PlacesUtils.promiseDBConnection(), 'Places initialization')
  const found = await within(connection.executeCached(sql, values), 'Places query')
  return found.map((r) => ({
    url: r.getResultByName('url'),
    title: r.getResultByName('title') || '',
    visits: r.getResultByName('visits') ?? 0,
    last: (r.getResultByName('last') ?? 0) / 1000
  }))
}

export const Odyssey = {
  about: null,
  recovery: null,
  startup: 0,
  waitingTabs: null,
  waitingTabsOpened: null,
  tabsOpened: null,
  oldTabsOpened: false,

  /** Runs once, before the first window opens. */
  start () {
    lazy.AboutNewTab.newTabURL = 'about:blank'
    this.useTheme()
    this.beginStartup()
  },

  beginStartup () {
    const generation = ++this.startup
    this.recovery = null
    for (const window of lazy.BrowserWindowTracker.orderedWindows) {
      window.document.documentElement.removeAttribute('odyssey-recovery')
      window.odyssey?.refresh()
    }
    this.blockerReady = within(this.openBlockerInPrivate(), 'ad blocker initialization')
    this.ready = within(this.prepare(), 'startup')
    this.blockerReady.catch((error) => this.recover(error, generation))
    this.ready.catch((error) => this.recover(error, generation))
  },

  recover (error, generation = this.startup) {
    if (generation !== this.startup) return
    this.recovery = { message: error?.message || 'Odyssey could not finish starting.' }
    for (const window of lazy.BrowserWindowTracker.orderedWindows) {
      window.document.documentElement.setAttribute('odyssey-recovery', 'true')
      window.odyssey?.refresh()
    }
  },

  /** The settings menu offers this action after a failed start or migration. */
  async retryStartup () {
    if (this.retrying) return this.retrying
    this.retrying = (async () => {
      this.beginStartup()
      try { await this.ready } catch {}
      for (const window of lazy.BrowserWindowTracker.orderedWindows) window.odyssey?.refresh()
    })().finally(() => { this.retrying = null })
    return this.retrying
  },

  async prepare () {
    const answer = await within(fetch('chrome://odyssey/content/version.json'), 'version information')
    this.about = await within(answer.json(), 'version information')
    if (!prefs.getBoolPref('odyssey.imported', false)) {
      await this.importOld()
      prefs.setBoolPref('odyssey.imported', true)
      prefs.savePrefFile(null)
    }
  },

  /** The ad blocker works in private windows too. The person can turn that off, so this is done once. */
  async openBlockerInPrivate () {
    if (prefs.getBoolPref('odyssey.blocker.private', false)) return
    await within(lazy.AddonManager.readyPromise, 'ad blocker initialization')
    const blocker = await within(lazy.AddonManager.getAddonByID(BLOCKER), 'ad blocker initialization')
    if (!blocker) return
    await within(lazy.ExtensionPermissions.add(BLOCKER, { permissions: ['internal:privateBrowsingAllowed'], origins: [] }), 'ad blocker permissions')
    if (blocker.isActive) await within(blocker.reload(), 'ad blocker reload')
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
    const connection = await within(lazy.PlacesUtils.promiseDBConnection(), 'Places initialization')
    const read = async (sql) => (await within(connection.executeCached(sql), 'Places query')).map((r) => Object.fromEntries(['url', 'title', 'visits', 'rank', 'added'].map((name) => [name, r.getResultByName(name)])))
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
    const read = async (name) => {
      const file = PathUtils.join(folder, `${name}.json`)
      if (!await within(IOUtils.exists(file), 'old data')) return null
      return within(IOUtils.readJSON(file), `old ${name} data`)
    }
    const list = (x) => (Array.isArray(x) ? x : [])
    const mark = (key) => { prefs.setBoolPref(key, true); prefs.savePrefFile(null) }

    const settings = await read('settings')
    if (settings) for (const key of ['theme', 'engine', 'restore']) this.set(key, settings[key])

    const tabs = settings?.restore !== false ? list(await read('windows')).flatMap((w) => list(w?.tabs)).filter((t) => isWeb(t?.url)) : []
    if (tabs.length && !prefs.getBoolPref('odyssey.imported.tabs', false) && !this.oldTabsOpened) {
      await within(this.blockerReady, 'old tabs')
      // Reuse the promise and list after a retry: a window may already have opened them.
      if (!this.tabsOpened) {
        this.tabsOpened = new Promise((resolve) => { this.waitingTabsOpened = resolve })
        this.waitingTabs = tabs
      }
      lazy.BrowserWindowTracker.getTopWindow({ private: false })?.odyssey?.openWaitingTabs()
      await within(this.tabsOpened, 'old tabs')
      this.oldTabsOpened = true
      mark('odyssey.imported.tabs')
      // Save the session before a later import step can fail.
      await within(lazy.SessionSaver.run(), 'session saving')
    }

    // On its first start Firefox empties the bookmarks once more, so wait until it is done.
    const topic = 'places-browser-init-complete'
    let done
    const ready = new Promise((resolve) => {
      done = () => { Services.obs.removeObserver(done, topic); resolve() }
      Services.obs.addObserver(done, topic)
      lazy.PlacesBrowserStartup.notifyIfInitializationComplete()
    })
    try { await within(ready, 'Places initialization') } finally { if (done) Services.obs.removeObserver(done, topic) }

    for (const { url, title } of list(await read('bookmarks')).reverse()) {
      if (!isWeb(url)) continue
      const found = await within(lazy.PlacesUtils.bookmarks.fetch({ url }), 'bookmark check')
      if (!found) await within(this.addBookmark(url, title), 'bookmark import')
    }
    if (!prefs.getBoolPref('odyssey.imported.history', false)) {
      const pages = list(await read('history')).filter((x) => isWeb(x?.url) && Number.isFinite(x.last)).map((x) => ({ url: x.url, title: x.title || undefined, visits: [{ date: new Date(Math.min(x.last, Date.now())) }] }))
      if (pages.length) await within(lazy.PlacesUtils.history.insertMany(pages), 'history import')
      mark('odyssey.imported.history')
    }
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
    const folder = PathUtils.join(PathUtils.tempDir, 'odyssey-update')
    try {
      // A retry starts with a clean temporary folder, never with a partial download.
      await within(IOUtils.remove(folder, { recursive: true, ignoreMissing: true }), 'update cleanup')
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
      this.installer = PathUtils.join(folder, name)
      await within(IOUtils.makeDirectory(folder, { ignoreExisting: true }), 'update cleanup')
      await within(IOUtils.write(this.installer, bytes), 'update cleanup')
      this.toUpdate('ready', { next })
    } catch (error) {
      await within(IOUtils.remove(folder, { recursive: true, ignoreMissing: true }), 'update cleanup').catch(() => {})
      console.error(error)
      this.toUpdate('failed', { next: this.updates.next, message: error.message })
    }
  },

  async get (url, tell = () => {}) {
    return within((async () => {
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
    })(), 'download', 120000)
  },

  /** Saves the session, lets the installer wait, and closes gracefully; the old program stays if starting fails. */
  async installUpdate () {
    if (this.updates.step !== 'ready') return
    try {
      await within(lazy.SessionSaver.run(), 'session saving', 30000)
      const program = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile)
      program.initWithPath(this.installer)
      const run = Cc['@mozilla.org/process/util;1'].createInstance(Ci.nsIProcess)
      run.init(program)
      const words = ['--updated', '--force-run']
      run.runwAsync(words, words.length)
      this.toUpdate('installing', { next: this.updates.next })
      // eAttemptQuit lets Firefox save and close its windows instead of force-killing the process.
      Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit)
    } catch (error) {
      console.error(error)
      this.toUpdate('failed', { next: this.updates.next, message: 'The update could not start. The version you had is still here. Try again.' })
    }
  }
}
