// Which websites the homepage shows. Nothing of the browser is in here, so it is easy to test.
import { ENGINES, isWeb, pretty, site } from './address.mjs'

const isSearch = (url) => Object.values(ENGINES).some((engine) => url.startsWith(engine.url))

/** The page that stands for a whole website: its front page when that was visited, or else the page used most. */
function door (pages) {
  const urls = pages.map((page) => new URL(page.url))
  const front = urls.findIndex((u) => u.pathname === '/' && !u.search)
  const plain = urls.findIndex((u) => !u.search)
  return pages[Math.max(front >= 0 ? front : plain, 0)]
}

/**
 * First the pages with a star, in the order they got it, so that they keep their places. Then the websites visited most.
 * Both lists come with the page used most in front. `hidden` has the names of websites that the person took away.
 */
export function homeSites ({ bookmarks = [], history = [], hidden = [], limit = 8 }) {
  const show = (page, starred) => ({ url: page.url, title: page.title || pretty(page.url), site: site(page.url), starred })
  const starred = bookmarks.filter((page) => isWeb(page.url)).slice(0, limit).sort((a, b) => a.added - b.added).map((page) => show(page, true))

  const websites = new Map()
  for (const page of history) {
    // a list of search results is not a website someone wants to go back to, and the field above does the same
    if (!isWeb(page.url) || isSearch(page.url)) continue
    const name = site(page.url)
    const known = websites.get(name) ?? { pages: [], visits: 0, rank: 0 }
    known.pages.push(page)
    known.visits += page.visits
    known.rank += Math.max(page.rank, 0)
    websites.set(name, known)
  }
  const visited = [...websites]
    .filter(([name, known]) => known.visits > 1 && !hidden.includes(name)) // once can be an accident
    .sort(([, a], [, b]) => b.rank - a.rank || b.visits - a.visits)
    .map(([, known]) => show(door(known.pages), false))
    .filter((page) => !starred.some((other) => other.url === page.url))
  return [...starred, ...visited].slice(0, limit)
}
