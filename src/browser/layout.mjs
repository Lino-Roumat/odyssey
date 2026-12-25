// Where everything goes when more than one tab is on screen. Only numbers and words, so it is tested without a window.

/** The most tabs next to each other. */
export const MOST = 4
/** The line above each tab, with its name and its buttons. */
export const HEAD = 28
/** The space between two tabs. The line in it can be dragged. */
export const GAP = 5
/** How far the tab in the corner stays away from the sides of the window. */
export const EDGE = 16
export const CORNERS = ['br', 'bl', 'tr', 'tl']
export const SMALLEST = { w: 240, h: 170 }
const FIRST = { corner: 'br', w: 400, h: 300 }

const between = (low, n, high) => Math.max(low, Math.min(n, high))
/** One tab never becomes too small to find again. */
export const share = (n) => (Number.isFinite(n) ? between(0.15, n, 0.85) : 0.5)

const percent = (n) => `${Math.round(n * 1e4) / 100}%`
const before = (n) => `calc(100% - ${percent(n)})`
const after = (n) => `calc(${percent(n)} + ${GAP}px)`

/**
 * The places of 1 to 4 tabs, as distances to the sides of the window. x and y say where the lines between them are.
 * Two are next to each other. Three are one large and two small. Four are a square.
 */
export function places (count, { x = 0.5, y = 0.5 } = {}) {
  const all = { top: '0px', right: '0px', bottom: '0px', left: '0px' }
  const [left, right] = [{ ...all, right: before(x) }, { ...all, left: after(x) }]
  const top = (place) => ({ ...place, bottom: before(y) })
  const bottom = (place) => ({ ...place, top: after(y) })
  return [[], [all], [left, right], [left, top(right), bottom(right)], [top(left), top(right), bottom(left), bottom(right)]][count]
}

/** The lines between the tabs. `way` is the direction in which one is dragged. */
export function lines (count, { x = 0.5, y = 0.5 } = {}) {
  const upright = { way: 'x', at: x, top: '0px', bottom: '0px', left: percent(x) }
  const flat = { way: 'y', at: y, top: percent(y), right: '0px', left: count === 3 ? after(x) : '0px' }
  return count < 2 ? [] : count === 2 ? [upright] : [upright, flat]
}

/** What was kept about the corner. Anything that cannot be read becomes the first setting. */
export function readCorner (text) {
  let kept = null
  try { kept = JSON.parse(text) } catch {}
  const size = (name) => (Number.isFinite(kept?.[name]) ? Math.max(SMALLEST[name], Math.round(kept[name])) : FIRST[name])
  return { corner: CORNERS.includes(kept?.corner) ? kept.corner : FIRST.corner, w: size('w'), h: size('h') }
}

/** The corner that is nearest to a point, in an area of this size. */
export const nearest = (x, y, width, height) => (y < height / 2 ? 't' : 'b') + (x < width / 2 ? 'l' : 'r')

/** The new size after its inner side was pulled this far. It stays inside the window. */
export function pull ({ corner, w, h }, dx, dy, width, height) {
  return {
    corner,
    w: Math.round(between(SMALLEST.w, w + (corner[1] === 'r' ? -dx : dx), Math.max(SMALLEST.w, width - 2 * EDGE))),
    h: Math.round(between(SMALLEST.h, h + (corner[0] === 'b' ? -dy : dy), Math.max(SMALLEST.h, height - 2 * EDGE)))
  }
}

/** How the tab in the corner is placed. A small window makes it smaller, but its own size is kept. */
export function cornerStyle ({ corner, w, h }) {
  const edge = `${EDGE}px`
  return {
    top: corner[0] === 't' ? edge : 'auto',
    bottom: corner[0] === 'b' ? edge : 'auto',
    left: corner[1] === 'l' ? edge : 'auto',
    right: corner[1] === 'r' ? edge : 'auto',
    width: `min(${w}px, calc(100% - ${2 * EDGE}px))`,
    height: `min(${h}px, calc(100% - ${2 * EDGE}px))`
  }
}
