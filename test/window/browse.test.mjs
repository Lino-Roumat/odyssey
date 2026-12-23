import assert from 'node:assert/strict'
import test from 'node:test'
import { open, site, until, wait } from './harness.mjs'

const using = (name, run, options) => test(name, { timeout: 90000 }, async () => {
  const web = await site()
  let b
  try { b = await open(options); await run(b, web.at, web) } finally { await b?.close(); web.server.closeAllConnections(); web.server.close() }
})

using('open a page, follow a link, go back and forward', async (b, at) => {
  assert.equal(await b.title(), 'New tab')
  await b.go(at)
  await b.titled('Harbour walks')
  assert.equal(await b.site(), at)
  await until('the small picture', async () => (await b.parts('bar', '.name img')).length)
  await b.clickInPage('#next')
  await b.titled('Second page')
  await b.click('bar', 'Back')
  await b.titled('Harbour walks')
  await b.click('bar', 'Forward')
  await b.titled('Second page')
  // the page starts under the 32 px line and fills the rest
  const whole = await b.run((w) => [w.innerWidth, w.innerHeight])
  assert.deepEqual(await b.inPage(() => [innerWidth, innerHeight]), [whole[0], whole[1] - 32])
})

using('links and pop-ups become tabs, but only after a click', async (b, at) => {
  await b.go(at)
  await b.titled('Harbour walks')
  await b.clickInPage('#tab')
  await b.titled('Second page')
  await b.tabs(2)
  await b.clickInPage('#pop')
  await b.tabs(3)
  await b.titled('Pop')
  b.nth(2)
  await b.titled('Got hello')
  await b.go(`${at}/selfpop`)
  await b.titled('Self pop')
  await wait(500)
  await b.tabs(3)
  assert.equal(await b.run(() => [...Services.wm.getEnumerator('navigator:browser')].length), 1)
})

using('the menu lists tabs, switches, closes and opens them again', async (b, at) => {
  await b.go(at)
  await b.titled('Harbour walks')
  b.keys('ctrl+t')
  await b.tabs(2)
  await b.go(`${at}/two`)
  await b.titled('Second page')
  await b.click('bar', 'Second page')
  await b.click('float', 'Harbour walks', '.pair .open')
  await b.titled('Harbour walks')
  assert.equal((await b.parts('float', '.panel')).length, 0)
  await b.click('bar', 'Harbour walks')
  await b.click('float', 'Close Second page')
  await b.tabs(1)
  b.keys('Escape')
  await until('the closed menu', async () => (await b.parts('float', '.panel')).length === 0)
  b.keys('ctrl+shift+t')
  await b.titled('Second page')
  await b.tabs(2)
  b.nth(1)
  await b.titled('Harbour walks')
  b.keys('ctrl+Tab')
  await b.titled('Second page')
  b.keys('ctrl+w')
  await b.tabs(1)
})

using('typing offers open tabs, and Enter does what was typed', async (b, at) => {
  await b.go(at)
  await b.titled('Harbour walks')
  b.keys('ctrl+t')
  await b.tabs(2)
  await until('the homepage', async () => (await b.parts('float', '.home')).length)
  b.type('harbour')
  await until('rows', async () => (await b.parts('float', '.item small')).map((x) => x.text).join() === 'Search with Google,Open tab')
  b.keys('Down', 'Return')
  await b.titled('Harbour walks')
})

using('a page that cannot be opened says why, and the menu still works', async (b) => {
  await b.go('127.0.0.1:1')
  await until('the problem', () => b.inPage(() => document.documentURI.startsWith('about:neterror')))
  b.keys('ctrl+l')
  await until('the menu, opened with the keyboard', async () => (await b.parts('bar', '#name'))[0].on === 'true')
})
