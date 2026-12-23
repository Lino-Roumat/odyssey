'use strict'
// What the browser remembers, as small JSON files in one folder.
const fs = require('node:fs')
const path = require('node:path')

const HISTORY_LIMIT = 5000
const DEFAULTS = { theme: 'system', engine: 'google', restore: true }
const ALLOWED = { theme: ['system', 'light', 'dark'], engine: ['google', 'duckduckgo', 'bing'], restore: [true, false] }

class Store {
  constructor (folder) {
    this.folder = folder
    fs.mkdirSync(folder, { recursive: true })
    this.waiting = new Set()
    this.settings = { ...DEFAULTS, ...this.read('settings', {}) }
    for (const key in ALLOWED) if (!ALLOWED[key].includes(this.settings[key])) this.settings[key] = DEFAULTS[key]
    this.bookmarks = this.list('bookmarks')
    this.history = new Map(this.list('history').map((x) => [x.url, x]))
    this.windows = this.read('windows', [])
    if (!Array.isArray(this.windows)) this.windows = []
  }

  file (name) { return path.join(this.folder, `${name}.json`) }

  read (name, otherwise) {
    let text
    try { text = fs.readFileSync(this.file(name), 'utf8') } catch { return otherwise }
    try { return JSON.parse(text) ?? otherwise } catch {
      // keep a file that cannot be read, instead of writing over it
      try { fs.renameSync(this.file(name), `${this.file(name)}.broken`) } catch {}
      return otherwise
    }
  }

  list (name) {
    const all = this.read(name, [])
    return Array.isArray(all) ? all.filter((x) => x && typeof x.url === 'string') : []
  }

  content (name) { return name === 'history' ? [...this.history.values()] : this[name] }

  save (name) {
    this.waiting.add(name)
    this.timer ??= setTimeout(() => this.flush(), 800)
    this.timer.unref?.()
  }

  flush () {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const name of this.waiting) {
      const next = `${this.file(name)}.new`
      try {
        fs.writeFileSync(next, JSON.stringify(this.content(name)))
        fs.renameSync(next, this.file(name))
        this.waiting.delete(name)
      } catch (error) { console.error(`Could not save ${name}:`, error.message) }
    }
  }

  set (key, value) {
    if (!ALLOWED[key]?.includes(value)) return false
    this.settings[key] = value
    this.save('settings')
    return true
  }

  isBookmarked (url) { return this.bookmarks.some((x) => x.url === url) }

  toggleBookmark (url, title) {
    if (this.isBookmarked(url)) this.bookmarks = this.bookmarks.filter((x) => x.url !== url)
    else this.bookmarks.unshift({ url, title: title || url })
    this.save('bookmarks')
  }

  visit (url, title, now = Date.now()) {
    const old = this.history.get(url)
    this.history.delete(url) // the newest is always last
    this.history.set(url, { url, title: title || old?.title || '', visits: (old?.visits ?? 0) + 1, last: now })
    while (this.history.size > HISTORY_LIMIT) this.history.delete(this.history.keys().next().value)
    this.save('history')
  }

  rename (url, title) {
    const entry = this.history.get(url)
    if (!entry || entry.title === title) return
    entry.title = title
    this.save('history')
  }

  forget (url) { if (this.history.delete(url)) this.save('history') }
  clearHistory () { this.history.clear(); this.save('history') }
  recent (count = 200) { return [...this.history.values()].slice(-count).reverse() }
}

module.exports = { Store, DEFAULTS, HISTORY_LIMIT }
