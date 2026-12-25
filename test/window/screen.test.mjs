import assert from 'node:assert/strict'
import test from 'node:test'
import { open, site, until, wait } from './harness.mjs'

const page = (title, more = '') => ({ type: 'text/html', body: `<!doctype html><title>${title}</title><h1>${title}</h1><input id="field">${more}` })
const PAGES = {
  '/a': page('Atlas'),
  '/b': page('Boats', '<a id="link" href="/e">Eagles</a>'),
  '/c': page('Clouds'),
  '/d': page('Dunes', '<button id="big" onclick="document.documentElement.requestFullscreen()">Fill the screen</button>'),
  '/e': page('Eagles')
}
const using = (name, run, options) => test(name, { timeout: 90000 }, async () => {
  const web = await site(PAGES)
  let b
  try { b = await open(options); await run(b, web.at, web) } finally { await b?.close(); web.server.closeAllConnections(); web.server.close() }
})

/** Opens these pages, each in a tab. The last one is in front. */
async function start (b, at, ...letters) {
  const names = { a: 'Atlas', b: 'Boats', c: 'Clouds', d: 'Dunes' }
  for (const [i, letter] of letters.entries()) {
    if (i) { b.keys('ctrl+t'); await b.tabs(i + 1) }
    await b.go(`${at}/${letter}`)
    await b.titled(names[letter])
  }
}
/** What a person sees in the window: each page with its box, from the top left. The names that end with a star have the keyboard. */
const seen = (b) => b.run((w) => {
  const area = w.gBrowser.tabpanels.getBoundingClientRect()
  return w.gBrowser.tabs.map((tab) => ({ tab, panel: w.document.getElementById(tab.linkedPanel) }))
    .filter(({ panel }) => panel && (panel.hasAttribute('odyssey-place') || panel.classList.contains('deck-selected')))
    .map(({ tab, panel }) => {
      const r = panel.getBoundingClientRect()
      const page = tab.linkedBrowser.getBoundingClientRect()
      return { name: w.isBlankPageURL(tab.linkedBrowser.currentURI.spec) ? 'empty' : tab.label, current: tab.selected, corner: panel.getAttribute('odyssey-place') === 'corner', x: (r.x - area.x) / area.width, y: (r.y - area.y) / area.height, w: r.width / area.width, h: r.height / area.height, page: [w.mozInnerScreenX + page.x, w.mozInnerScreenY + page.y, page.width, page.height], active: tab.linkedBrowser.docShellIsActive }
    })
})
const round = (n) => Math.round(n * 10) / 10
const looks = (b, ...all) => until(`on screen: ${all.join(' | ')}`, async () => {
  const now = (await seen(b)).filter((x) => !x.corner)
  if (now.some((x) => !x.active)) throw new Error('one of them sleeps')
  const text = now.sort((p, q) => round(p.y) - round(q.y) || p.x - q.x).map((x) => `${x.name}${x.current ? '*' : ''} ${round(x.x)} ${round(x.y)} ${round(x.w)} ${round(x.h)}`)
  if (text.join(' | ') !== all.join(' | ')) throw new Error(text.join(' | '))
  return true
})
const corner = async (b) => (await seen(b)).find((x) => x.corner)
const inCorner = (b, name) => until(`${name} in the corner`, async () => { const it = await corner(b); return it?.name === name && it.active && it })
const pressIn = async (b, name, x = 200, y = 120) => { const it = (await seen(b)).find((p) => p.name === name); b.press(it.page[0] + x, it.page[1] + y) }

using('two, three and four tabs are on screen together, and each of them can be used', async (b, at) => {
  await start(b, at, 'a', 'b', 'c', 'd')
  await looks(b, 'Dunes* 0 0 1 1')
  await b.click('bar', 'Dunes')
  await b.click('float', 'Show Atlas beside this tab')
  await looks(b, 'Dunes* 0 0 0.5 1', 'Atlas 0.5 0 0.5 1')
  await b.click('float', 'Show Boats beside this tab')
  await looks(b, 'Dunes* 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'Boats 0.5 0.5 0.5 0.5')
  await b.click('float', 'Show Clouds beside this tab')
  const four = ['Dunes 0 0 0.5 0.5', 'Atlas 0.5 0 0.5 0.5', 'Boats 0 0.5 0.5 0.5', 'Clouds 0.5 0.5 0.5 0.5']
  const with4 = (name) => four.map((x) => x.replace(`${name} `, `${name}* `))
  await looks(b, ...with4('Dunes'))
  // four are the most
  assert.equal((await b.parts('float', '.item')).find((x) => x.text.startsWith('Split the screen')).off, true)
  b.keys('Escape')

  // a press in a page makes it the one that the line at the top and the keyboard are about
  for (const name of ['Boats', 'Atlas', 'Clouds']) {
    await pressIn(b, name)
    await b.titled(name)
    await looks(b, ...with4(name))
    await b.clickInPage('#field')
    b.type(name.toLowerCase())
    await until('the text', () => b.inPage(() => document.getElementById('field').value).then((text) => text === name.toLowerCase()))
    assert.equal(await b.inPage(() => document.visibilityState), 'visible')
  }

  // another tab hides them all, and they come back together
  b.keys('ctrl+t')
  await looks(b, 'empty* 0 0 1 1')
  b.keys('ctrl+w')
  await until('all four again', async () => (await seen(b)).length === 4)
  await pressIn(b, 'Atlas')
  await looks(b, ...with4('Atlas'))

  // out of the split screen, closed, and brought back to its place
  await b.click('tab Boats', 'Take it out of the split screen')
  await looks(b, 'Dunes 0 0 0.5 1', 'Atlas* 0.5 0 0.5 0.5', 'Clouds 0.5 0.5 0.5 0.5')
  await b.tabs(4)
  await b.click('tab Atlas', 'Close Atlas')
  await b.tabs(3)
  await until('two are left', async () => (await seen(b)).map((x) => x.name).sort().join() === 'Clouds,Dunes')
  b.keys('ctrl+shift+t')
  await looks(b, 'Dunes 0 0 0.5 1', 'Atlas* 0.5 0 0.5 0.5', 'Clouds 0.5 0.5 0.5 0.5')
  await b.click('tab Atlas', 'Show only this tab')
  await looks(b, 'Atlas* 0 0 1 1')
  assert.equal(await b.run((w) => w.document.querySelectorAll('.odyssey-frame, [odyssey-place]').length), 0)
  await b.tabs(4)
})

using('an empty place takes an address or a tab that is open', async (b, at) => {
  await start(b, at, 'a', 'b')
  b.keys('ctrl+shift+l')
  await looks(b, 'Boats 0 0 0.5 1', 'empty* 0.5 0 0.5 1')
  await until('the open tabs', async () => (await b.parts('page', '.home .item')).map((x) => x.text).join() === `Atlas ${at}`)
  await b.click('page', 'Atlas')
  await looks(b, 'Boats 0 0 0.5 1', 'Atlas* 0.5 0 0.5 1')
  await b.tabs(2)
  await b.click('bar', 'Atlas')
  await b.click('float', 'Split the screen')
  await looks(b, 'Boats 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'empty* 0.5 0.5 0.5 0.5')
  await b.go(`${at}/c`)
  await looks(b, 'Boats 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'Clouds* 0.5 0.5 0.5 0.5')
  // two empty places: the homepage goes where the person presses
  b.keys('alt+Home')
  await looks(b, 'Boats 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'empty* 0.5 0.5 0.5 0.5')
  await pressIn(b, 'Atlas')
  b.keys('alt+Home')
  await looks(b, 'Boats 0 0 0.5 1', 'empty* 0.5 0 0.5 0.5', 'empty 0.5 0.5 0.5 0.5')
  const field = () => b.run((w) => { const input = w.document.getElementById('odyssey-page').shadowRoot.querySelector('.home input'); return input.matches(':focus') && input.getBoundingClientRect().y / w.innerHeight })
  await until('the field at the top', async () => { const y = await field(); return y && y < 0.5 })
  const lower = (await seen(b)).find((x) => x.y > 0.4)
  b.press(lower.page[0] + 60, lower.page[1] + 60)
  await until('the field at the bottom', async () => (await field()) > 0.5)
  b.type(`${at}/d`)
  b.keys('Return')
  await looks(b, 'Boats 0 0 0.5 1', 'empty 0.5 0 0.5 0.5', 'Dunes* 0.5 0.5 0.5 0.5')
})

using('the line between tabs can be moved, and tabs change places', async (b, at) => {
  await start(b, at, 'a', 'b', 'c')
  await b.click('bar', 'Clouds')
  await b.click('float', 'Show Atlas beside this tab')
  await b.click('float', 'Show Boats beside this tab')
  b.keys('Escape')
  await looks(b, 'Clouds* 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'Boats 0.5 0.5 0.5 0.5')
  const [upright, flat] = await b.parts('page', '.seam')
  b.drag([upright.x, upright.y], [upright.x - 256, upright.y])
  b.drag([flat.x + 200, flat.y], [flat.x + 200, flat.y + 150])
  await looks(b, 'Clouds* 0 0 0.3 1', 'Atlas 0.3 0 0.7 0.7', 'Boats 0.3 0.7 0.7 0.3')
  // no tab gets lost at the side
  const line = (await b.parts('page', '.seam'))[0]
  b.drag([line.x, line.y], [2, line.y])
  await until('a small one', async () => { const { w } = (await seen(b)).find((x) => x.name === 'Clouds'); return w > 0.14 && w < 0.16 })
  await b.run((w) => w.document.getElementById('odyssey-page').shadowRoot.querySelector('.seam').focus())
  b.keys('Right', 'Right')
  await until('a little more', async () => { const { w } = (await seen(b)).find((x) => x.name === 'Clouds'); return w > 0.18 && w < 0.2 })

  const [from] = await b.parts('tab Clouds', '.label')
  const to = (await seen(b)).find((x) => x.name === 'Boats').page
  b.drag([from.x, from.y], [to[0] + 100, to[1] + 100])
  await until('they changed places', async () => (await seen(b)).find((x) => x.name === 'Boats').w < 0.2)
  await looks(b, 'Boats 0 0 0.2 1', 'Atlas 0.2 0 0.8 0.7', 'Clouds* 0.2 0.7 0.8 0.3')
  assert.equal(await b.run((w) => w.document.querySelectorAll('.odyssey-cover, [odyssey-drop]').length), 0)
})

using('a tab stays in the corner while others are used, and it can be used itself', async (b, at) => {
  await start(b, at, 'a', 'b')
  b.keys('ctrl+shift+f')
  await inCorner(b, 'Boats')
  await looks(b, 'Atlas* 0 0 1 1')
  // it stays while the person goes to other pages and tabs
  await b.go(`${at}/c`)
  await b.titled('Clouds')
  await inCorner(b, 'Boats')
  b.keys('ctrl+t')
  await looks(b, 'empty* 0 0 1 1')
  await inCorner(b, 'Boats')
  await b.go(`${at}/d`)
  await looks(b, 'Dunes* 0 0 1 1')

  // it is a real page
  await pressIn(b, 'Boats', 300, 200)
  await b.titled('Boats')
  await looks(b, 'Dunes 0 0 1 1')
  await b.clickInPage('#field')
  b.type('hello')
  await until('the text', async () => (await b.inPage(() => document.getElementById('field').value)) === 'hello')
  await pressIn(b, 'Dunes')
  await b.titled('Dunes')

  // also beside a split screen
  await b.click('bar', 'Dunes')
  await b.click('float', 'Show Clouds beside this tab')
  b.keys('Escape')
  await looks(b, 'Dunes* 0 0 0.5 1', 'Clouds 0.5 0 0.5 1')
  await inCorner(b, 'Boats')
  await pressIn(b, 'Boats', 300, 200)
  await b.titled('Boats')
  await looks(b, 'Dunes 0 0 0.5 1', 'Clouds 0.5 0 0.5 1')

  // the tabs behind it are closed one after the other, and in the end it is the only one
  b.keys('ctrl+Tab')
  await until('another one', async () => (await b.title()) !== 'Boats')
  b.keys('ctrl+w')
  await b.tabs(2)
  await inCorner(b, 'Boats')
  assert.notEqual(await b.title(), 'Boats')
  b.keys('ctrl+w')
  await b.tabs(1)
  await looks(b, 'Boats* 0 0 1 1')
  // the only tab leaves an empty one behind
  b.keys('ctrl+shift+f')
  await inCorner(b, 'Boats')
  await looks(b, 'empty* 0 0 1 1')
  await b.tabs(2)
})

using('the corner can be another one, larger, and it is left again', async (b, at) => {
  await start(b, at, 'a', 'b', 'c')
  await b.click('bar', 'Clouds')
  await b.click('float', 'Keep Atlas in the corner')
  b.keys('Escape')
  let it = await inCorner(b, 'Atlas')
  assert.ok(it.x > 0.5 && it.y > 0.5, 'it starts at the bottom right')
  const [name] = await b.parts('tab Atlas', '.label')
  b.drag([name.x, name.y], [300, 200])
  it = await until('the top left', async () => { const now = await corner(b); return now.x < 0.05 && now.y < 0.05 && now })
  await wait(300) // it glides to its place
  const [side] = await b.parts('tab Atlas', '[data-side="wh"]')
  b.drag([side.x, side.y], [side.x + 100, side.y + 80])
  await until('a larger one', async () => { const { page } = await corner(b); return Math.abs(page[2] - it.page[2] - 100) < 3 && Math.abs(page[3] - it.page[3] - 80) < 3 })
  // there is one corner
  await b.click('bar', 'Clouds')
  await b.click('float', 'Keep Boats in the corner')
  b.keys('Escape')
  const next = await inCorner(b, 'Boats')
  assert.ok(next.x < 0.05 && Math.abs(next.page[2] - it.page[2] - 100) < 3, 'the place and the size stay')
  await looks(b, 'Clouds* 0 0 1 1')
  await b.click('tab Boats', 'Take it out of the corner')
  await until('no corner', async () => !(await corner(b)))
  await b.titled('Clouds')
  await b.tabs(3)
  await b.click('bar', 'Clouds')
  await b.click('float', 'Keep this tab in the corner')
  await inCorner(b, 'Clouds')
  await b.click('tab Clouds', 'Show it large')
  await looks(b, 'Clouds* 0 0 1 1')
  await b.tabs(3)
  b.keys('ctrl+shift+f')
  await inCorner(b, 'Clouds')
  await b.click('tab Clouds', 'Close Clouds')
  await b.tabs(2)
  await until('no corner', async () => !(await corner(b)))
})

using('a page that fills the screen has it for itself, and then everything is back', async (b, at) => {
  await start(b, at, 'a', 'c', 'd')
  await b.click('bar', 'Dunes')
  await b.click('float', 'Keep Atlas in the corner')
  await b.click('float', 'Show Clouds beside this tab')
  b.keys('Escape')
  await looks(b, 'Dunes* 0 0 0.5 1', 'Clouds 0.5 0 0.5 1')
  await b.clickInPage('#big')
  await until('the whole screen', () => b.inPage(() => innerWidth === screen.width && innerHeight === screen.height))
  assert.equal(await b.run((w) => [...w.document.querySelectorAll('.odyssey-frame, #odyssey-page')].filter((x) => x.checkVisibility()).length), 0)
  b.keys('Escape')
  await looks(b, 'Dunes* 0 0 0.5 1', 'Clouds 0.5 0 0.5 1')
  await inCorner(b, 'Atlas')
})

using('a link opens beside its page with the right button', async (b, at) => {
  await start(b, at, 'b')
  const place = await b.inPage(() => { const r = document.getElementById('link').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
  const [{ page: [x, y] }] = await seen(b)
  b.press(x + place[0], y + place[1], 3)
  const item = await until('the menu of the link', () => b.run((w) => {
    const item = w.document.getElementById('context-openlinkinsplitview')
    const r = item.getBoundingClientRect()
    return item.closest('menupopup').state === 'open' && r.height > 0 && { label: item.label, at: [w.mozInnerScreenX + r.x + 40, w.mozInnerScreenY + r.y + r.height / 2] }
  }))
  assert.equal(item.label, 'Open Link in Split Screen')
  await wait(300)
  b.press(...item.at)
  await looks(b, 'Boats 0 0 0.5 1', 'Eagles* 0.5 0 0.5 1')
})

test('the split screen and the corner are there again after a restart', { timeout: 90000 }, async () => {
  const { server, at } = await site(PAGES)
  let b
  const leave = async () => {
    await b.click('bar', 'Close the window')
    await Promise.race([b.ended, wait(15000).then(() => { throw new Error('The browser did not end') })])
    await b.close()
  }
  try {
    b = await open()
    const { folder } = b
    await start(b, at, 'a', 'b', 'c', 'd')
    await b.click('bar', 'Dunes')
    await b.click('float', 'Show Atlas beside this tab')
    await b.click('float', 'Show Clouds beside this tab')
    await b.click('float', 'Keep Boats in the corner')
    b.keys('Escape')
    await looks(b, 'Dunes* 0 0 0.5 1', 'Atlas 0.5 0 0.5 0.5', 'Clouds 0.5 0.5 0.5 0.5')
    const [upright] = await b.parts('page', '.seam')
    b.drag([upright.x, upright.y], [upright.x + 256, upright.y])
    await looks(b, 'Dunes* 0 0 0.7 1', 'Atlas 0.7 0 0.3 0.5', 'Clouds 0.7 0.5 0.3 0.5')
    await leave()
    b = await open({ folder })
    await looks(b, 'Dunes* 0 0 0.7 1', 'Atlas 0.7 0 0.3 0.5', 'Clouds 0.7 0.5 0.3 0.5')
    await inCorner(b, 'Boats')
    // they are loaded, not only named
    for (const name of ['Clouds', 'Boats']) { await pressIn(b, name, 200, 15); await b.titled(name); assert.equal(await b.inPage(() => document.querySelector('h1').textContent), name) }
    await b.tabs(4)

    // the split screen that Firefox has itself, which could be made in 0.4
    await b.click('tab Dunes', 'Show only this tab')
    await looks(b, 'Dunes* 0 0 1 1')
    await b.run((w) => {
      const [x, y] = ['Atlas', 'Clouds'].map((name) => w.gBrowser.tabs.find((t) => t.label === name))
      Object.getPrototypeOf(w.gBrowser).addTabSplitView.call(w.gBrowser, [x, y], { insertBefore: x })
    })
    await wait(300)
    await leave()
    b = await open({ folder })
    await looks(b, 'Dunes* 0 0 1 1')
    await b.click('bar', 'Dunes')
    await b.click('float', 'Clouds', '.pair .open')
    await looks(b, 'Atlas 0 0 0.5 1', 'Clouds* 0.5 0 0.5 1')
    assert.equal(await b.run((w) => w.gBrowser.splitViews.length), 0)
  } finally { await b?.close(); server.closeAllConnections(); server.close() }
})
