// What a person types, and how an address is shown. Nothing of the browser is in here, so it is easy to test.

export const ENGINES = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' }
}

const parse = (text) => { try { return new URL(text) } catch { return null } }
export const isWeb = (url) => /^https?:\/\//i.test(url) && parse(url) !== null

// the browser's own pages, a file on this computer, and the text behind a page
const OWN = /^(about:[a-z]|file:\/\/|view-source:https?:\/\/)/i
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
const NAME = /^([\p{L}\p{N}_]([\p{L}\p{N}_-]*[\p{L}\p{N}_])?\.)+(\p{L}{2,}|xn--[a-z0-9-]+)\.?$/iu

/** The address that the text names, or null when it is something to search for. */
export function toAddress (text) {
  const typed = text.trim()
  if (!typed || /\s/.test(typed)) return null
  if (OWN.test(typed)) return parse(typed) && { url: typed, guessed: false }
  if (/^https?:\/\//i.test(typed)) {
    const url = parse(typed)
    return url && { url: url.href, guessed: false }
  }
  const host = typed.split(/[/?#]/)[0]
  if (host.includes('@')) return null
  const name = host.replace(/:\d{1,5}$/, '')
  const local = name.toLowerCase() === 'localhost' || IPV4.test(name) || /^\[[\da-f:.]+\]$/i.test(name)
  if (!local && !NAME.test(name)) return null
  const url = parse((local ? 'http://' : 'https://') + typed)
  // `guessed`: the person did not type https, so http may be tried when https does not answer
  return url && { url: url.href, guessed: !local }
}

export const searchUrl = (text, engine) => (ENGINES[engine] ?? ENGINES.google).url + encodeURIComponent(text.trim())

/** The website's own name. It comes from the address, never from the page, so a page cannot fake it. */
export function site (url) {
  const u = parse(url)
  if (!u || !/^https?:$/.test(u.protocol)) return ''
  return u.host.replace(/^www\./, '')
}

/** The address as shown in the address field. */
export function pretty (url) {
  const u = parse(url)
  if (!u || !/^https?:$/.test(u.protocol)) return url
  const shown = u.protocol === 'https:' ? u.href.slice('https://'.length) : u.href
  return u.pathname === '/' && !u.search && !u.hash ? shown.replace(/\/$/, '') : shown
}

/** Rows under the address field. The first one is always what Enter does with the text as typed. */
export function suggest ({ text, tabs = [], bookmarks = [], history = [], engine = 'google', limit = 7, now = Date.now() }) {
  const typed = text.trim()
  if (!typed) return []
  const address = toAddress(typed)
  const rows = [address
    ? { kind: 'go', title: pretty(address.url), url: address.url, note: 'Open' }
    : { kind: 'search', title: typed, url: searchUrl(typed, engine), note: `Search with ${(ENGINES[engine] ?? ENGINES.google).name}` }]
  const words = typed.toLowerCase().split(/\s+/)
  const matches = (x) => { const all = `${x.title} ${pretty(x.url)}`.toLowerCase(); return words.every((w) => all.includes(w)) }
  const seen = new Set(address ? [address.url] : [])
  const add = (kind, list) => {
    for (const x of list) {
      if (rows.length >= limit) return
      if (seen.has(x.url) || !matches(x)) continue
      seen.add(x.url)
      rows.push({ kind, id: x.id, icon: x.icon, title: x.title || pretty(x.url), url: x.url, site: site(x.url) })
    }
  }
  if (address) seen.delete(address.url) // an open tab with this address is still worth offering
  add('tab', tabs)
  if (address) seen.add(address.url)
  add('bookmark', bookmarks)
  const score = (x) => (site(x.url).startsWith(words[0]) ? 100 : 0) + Math.min(x.visits, 20) * 2 - (now - x.last) / 864e5
  add('history', history.filter(matches).sort((a, b) => score(b) - score(a)))
  return rows
}
