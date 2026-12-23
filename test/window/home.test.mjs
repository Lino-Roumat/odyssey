import assert from 'node:assert/strict'
import test from 'node:test'
import { pack, writeZip } from '../../scripts/zip.mjs'
import { open, site, until, wait } from './harness.mjs'

const using = (name, run, options) => test(name, { timeout: 90000 }, async () => {
  const web = await site()
  let b
  try { b = await open(options); await run(b, web.at, web) } finally { await b?.close(); web.server.closeAllConnections(); web.server.close() }
})

const homepage = (b) => until('the homepage', async () => (await b.parts('float', '.home')).length === 1)
const website = (b) => until('no homepage', async () => (await b.parts('float', '.home')).length === 0)
const names = async (b) => (await b.parts('float', '.cell b')).map((x) => x.text)
const shows = (b, ...all) => until(`the websites ${all}`, async () => { const now = await names(b); if (now.join() !== all.join()) throw new Error(now.join()); return true })
const field = (b) => b.run((w) => { const input = w.document.getElementById('odyssey-float').shadowRoot.querySelector('.home input'); return { text: input.value, on: input.matches(':focus') } })
const typedIn = (b, text) => until(`"${text}" in the field`, async () => { const now = await field(b); return now.on && now.text === text })
/** Other websites that were visited before, as the browser remembers them. */
const visited = (b, sites) => b.run(async (w, sites) => {
  const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs')
  for (const [title, visits] of sites) await PlacesUtils.history.insert({ url: `https://${title.toLowerCase()}.example/`, title, visits: Array.from({ length: visits }, (_, i) => ({ date: new Date(Date.now() - i * 36e5) })) })
}, sites)

using('the homepage is there at the start, in a new tab and after going back, and takes what is typed', async (b, at) => {
  await homepage(b)
  assert.equal((await b.parts('float', '.panel')).length, 0)
  assert.equal((await b.parts('float', '.home .note'))[0].text, 'The websites you visit most will appear here. Pages you mark with the star come first.')
  await typedIn(b, '')
  b.type(at)
  await typedIn(b, at)
  b.keys('Return')
  await b.titled('Harbour walks')
  await website(b)
  // the website has the keyboard now
  await until('the page scrolls', async () => { b.keys('End'); return b.inPage(() => scrollY > 0) })
  b.keys('ctrl+t')
  await homepage(b)
  await typedIn(b, '')
  // each tab keeps what was typed in it
  b.type('two wal')
  await typedIn(b, 'two wal')
  b.nth(1)
  await website(b)
  b.nth(2)
  await homepage(b)
  await typedIn(b, 'two wal')
  await until('rows for it', async () => (await b.parts('float', '.home .item')).length)
  b.keys('Escape')
  await typedIn(b, '')
  assert.equal((await b.parts('float', '.home .item')).length, 0)
  b.keys('ctrl+w')
  await b.titled('Harbour walks')
  b.keys('alt+Home')
  await homepage(b)
  await typedIn(b, '')
  await b.click('bar', 'Back')
  await b.titled('Harbour walks')
  await website(b)
})

using('the menu opens over the homepage, and gives the keyboard back', async (b) => {
  await homepage(b)
  await b.click('bar', 'New tab')
  await until('the menu', async () => (await b.parts('float', '.panel')).length)
  await until('the keyboard in the menu', () => b.run((w) => !!w.document.getElementById('odyssey-float').shadowRoot.activeElement?.closest('.panel')))
  b.keys('Escape')
  await typedIn(b, '')
  b.keys('ctrl+h')
  await until('the history', async () => (await b.parts('float', '.panel')).length)
  b.keys('ctrl+l')
  await until('the closed menu', async () => (await b.parts('float', '.panel')).length === 0)
  await typedIn(b, '')
  // there is nothing to find on this page
  b.keys('ctrl+f')
  await wait(300)
  assert.equal((await b.parts('float', '.finder')).length, 0)
})

using('websites that are visited often are one click away, and a star keeps them first', async (b, at) => {
  await visited(b, [['Post', 9], ['Films', 6], ['Atlas', 3], ['Once', 1]])
  await shows(b, 'Post', 'Films', 'Atlas')
  assert.equal((await b.parts('float', '.home .note'))[0].text, 'Pages you mark with the star come first.')
  await b.click('float', 'Bookmark Atlas')
  await shows(b, 'Atlas', 'Post', 'Films')
  // hide one, and take that back
  await b.click('float', 'Hide post.example')
  await shows(b, 'Atlas', 'Films')
  await b.click('float', 'Undo')
  await shows(b, 'Atlas', 'Post', 'Films')
  await b.click('float', 'Remove the bookmark Atlas')
  await shows(b, 'Post', 'Films', 'Atlas')
  await b.click('float', 'Undo')
  await shows(b, 'Atlas', 'Post', 'Films')

  // from the keyboard, and with the mouse
  await b.run(async (w, url) => ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.addBookmark(url, 'Walks'), `http://${at}/`)
  await shows(b, 'Atlas', 'Walks', 'Post', 'Films')
  await typedIn(b, '')
  b.keys('Down', 'Right', 'Return')
  await b.titled('Harbour walks')
  b.keys('ctrl+t')
  await homepage(b)
  const walks = (await b.parts('float', '.cell .open')).find((x) => x.text.startsWith('Walks'))
  b.press(walks.x, walks.y, 2)
  await b.tabs(3)
  await homepage(b) // the middle button opens it behind
  b.press(walks.x, walks.y)
  await b.titled('Harbour walks')
  await b.tabs(3)
})

using('clearing everything also clears the homepage, but bookmarks stay', async (b) => {
  await visited(b, [['Post', 9], ['Films', 6], ['Atlas', 3]])
  await shows(b, 'Post', 'Films', 'Atlas')
  await b.click('float', 'Bookmark Films')
  await shows(b, 'Films', 'Post', 'Atlas')
  await b.click('float', 'Hide post.example')
  await shows(b, 'Films', 'Atlas')
  b.keys('ctrl+comma')
  await b.click('float', 'Clear')
  await b.click('float', 'Clear everything')
  await until('cleared', async () => (await b.parts('float', '.row')).some((x) => x.text.includes('Cleared.')), 20000)
  b.keys('Escape')
  await shows(b, 'Films')
  assert.deepEqual(await b.run(() => ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.hidden), [])
})

using('private windows show nothing of what was visited', async (b) => {
  await visited(b, [['Post', 9]])
  await shows(b, 'Post')
  b.keys('ctrl+shift+n')
  await until('the private homepage', async () => (await b.parts('float', '.home .note'))[0]?.text === 'Pages you open here are not kept in your history.')
  assert.equal(await b.title(), 'New tab')
  assert.deepEqual(await names(b), [])
  await typedIn(b, '')
})

using('an empty window that a website opened and filled itself is not covered', async (b, at) => {
  await b.go(`${at}/two`)
  await b.titled('Second page')
  await b.inPage(() => { document.getElementById('pop').onclick = () => { const w = window.open('', 'x'); w.document.write('<h1>Your ticket</h1>') } })
  await b.clickInPage('#pop')
  await b.tabs(2)
  await wait(500)
  assert.equal((await b.parts('float', '.home')).length, 0)
  assert.equal(await b.inPage(() => document.body.textContent), 'Your ticket')
})

test('the homepage comes back when it was in front the last time', { timeout: 90000 }, async () => {
  const { server, at } = await site()
  let b
  try {
    b = await open()
    const { folder } = b
    await b.go(at)
    await b.titled('Harbour walks')
    b.keys('ctrl+t')
    await homepage(b)
    await b.click('bar', 'Close the window')
    await Promise.race([b.ended, wait(15000).then(() => { throw new Error('The browser did not end') })])
    await b.close()
    b = await open({ folder })
    await b.tabs(2)
    await homepage(b)
    await typedIn(b, '')
    b.nth(1)
    await b.titled('Harbour walks')
    await website(b)
  } finally { await b?.close(); server.closeAllConnections(); server.close() }
})

/** A small extension with a homepage of its own. It is not signed by Mozilla, so this test turns the check for that off. */
const EXTENSION = writeZip(new Map(Object.entries({
  'manifest.json': JSON.stringify({ manifest_version: 2, name: 'Quiet lake', version: '1.0', browser_specific_settings: { gecko: { id: 'lake@example.org' } }, chrome_url_overrides: { newtab: 'lake.html' } }),
  'lake.html': '<!doctype html><title>Quiet lake</title><h1>Quiet lake</h1>'
}).map(([name, text]) => [name, pack(text)])))

test('an extension can bring its own homepage', { timeout: 60000 }, async () => {
  const b = await open({ settings: { 'xpinstall.signatures.required': false } })
  try {
    await b.run(async (w, base64) => {
      const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs')
      const file = PathUtils.join(PathUtils.tempDir, `lake-${Date.now()}.xpi`)
      await IOUtils.write(file, Uint8Array.fromBase64(base64))
      await (await AddonManager.getInstallForFile(await IOUtils.getFile(file))).install()
    }, EXTENSION.toString('base64'))
    b.keys('ctrl+t')
    await b.tabs(2)
    await until('its page', () => b.run((w) => w.gBrowser.selectedBrowser.currentURI.schemeIs('moz-extension')))
    await wait(300)
    assert.equal((await b.parts('float', '.home')).length, 0)
  } finally { await b.close() }
})
