import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { open, site, until, wait } from './harness.mjs'

const using = (name, run, options) => test(name, { timeout: 90000 }, async () => {
  const web = await site()
  let b
  try { b = await open(options); await run(b, web.at, web) } finally { await b?.close(); web.server.closeAllConnections(); web.server.close() }
})

using('a website cannot reach the browser, or pass for another website', async (b, at) => {
  await b.go(`${at}/fake`)
  await b.titled('bank.example')
  assert.equal(await b.site(), at)
  assert.equal(await b.inPage(() => typeof window.wrappedJSObject.odyssey), 'undefined')
  assert.equal(await b.inPage(() => fetch('chrome://odyssey/content/version.json').then(() => 'reached', () => 'refused')), 'refused')
  await b.go(`${at}/agent`)
  // websites choose what to send by this line, so it names only the engine
  await until('the name', async () => /^Mozilla\/5\.0 \(.*rv:153\.0\) Gecko\/20100101 Firefox\/153\.0$/.test(await b.title()))
})

using('a website asks before it learns where you are, right under its own name', async (b, at) => {
  await b.go(`${at}/ask`)
  await b.titled('Ask')
  await b.clickInPage('#b')
  const place = await until('the question', () => b.run((w) => {
    const panel = w.document.getElementById('notification-popup')
    if (panel.state !== 'open') return null
    const r = panel.getBoundingClientRect()
    return { text: panel.textContent + panel.firstElementChild.getAttribute('name'), middle: r.x + r.width / 2, top: r.y, window: w.innerWidth / 2 }
  }))
  assert.ok(Math.abs(place.middle - place.window) < 40 && place.top < 60, JSON.stringify(place))
  await wait(900) // the answers wait a moment, so that a click meant for the page does not land there
  b.press(...await b.run((w) => { const r = w.document.querySelector('#notification-popup popupnotification').secondaryButton.getBoundingClientRect(); return [w.mozInnerScreenX + r.x + r.width / 2, w.mozInnerScreenY + r.y + r.height / 2] }))
  await b.titled('no 1')
})

using('a file is saved and listed', async (b, at) => {
  await b.go(at)
  await b.titled('Harbour walks')
  await b.clickInPage('#file')
  await b.click('bar', 'Downloads')
  await until('the finished file', async () => /walks.*\.txt.*12 bytes/.test((await b.parts('float', '.pair .open'))[0]?.text))
  assert.equal(fs.readFileSync(path.join(b.folder, 'walks.txt'), 'utf8'), 'three walks\n')
})

using('bookmarks, history, find, zoom and clearing', async (b, at) => {
  await b.go(at)
  await b.titled('Harbour walks')
  b.keys('ctrl+d')
  const first = async () => (await b.parts('float', '.pair .cut'))[0]?.text
  await until('the star', async () => { b.keys('ctrl+shift+o'); await wait(300); return (await first()) === 'Harbour walks' })
  b.keys('ctrl+h')
  await until('the history', async () => (await b.parts('float', '.head'))[0]?.text === 'History' && (await b.parts('float', '.pair')).length === 1 && (await first()) === 'Harbour walks')
  b.keys('Escape')
  b.keys('ctrl+f')
  await until('the finder', async () => (await b.parts('float', '.finder')).length)
  b.type('walk')
  await until('the count', async () => /^1 of 4$/.test((await b.parts('float', '.finder small'))[0]?.text))
  b.keys('Return')
  await until('the next one', async () => /^2 of 4$/.test((await b.parts('float', '.finder small'))[0]?.text))
  b.keys('Escape')
  const wide = await b.inPage(() => innerWidth)
  b.keys('ctrl+equal')
  await until('a larger page', async () => (await b.inPage(() => innerWidth)) < wide)
  b.keys('ctrl+comma')
  await b.click('float', 'Clear')
  await b.click('float', 'Clear everything')
  await until('cleared', async () => (await b.parts('float', '.row')).some((x) => x.text.includes('Cleared.')), 20000)
  b.keys('ctrl+h')
  await until('no history', async () => (await b.parts('float', '.empty'))[0]?.text === 'Pages you visit will appear here.')
  b.keys('ctrl+shift+o')
  await until('the bookmark is still there', async () => (await first()) === 'Harbour walks')
})

test('tabs come back the next time, and private pages leave nothing', { timeout: 120000 }, async () => {
  const { server, at } = await site()
  let b
  try {
    b = await open()
    const { folder } = b
    await b.go(at)
    await b.titled('Harbour walks')
    b.keys('ctrl+t')
    await b.tabs(2)
    await b.go(`${at}/two`)
    await b.titled('Second page')
    b.keys('ctrl+shift+n')
    await until('the private window', async () => (await b.parts('bar', '.word'))[0]?.text === 'Private')
    await until('its homepage', async () => (await b.parts('page', '.home .note'))[0]?.text === 'Pages you open here are not kept in your history.')
    await b.go(`${at}/fake`)
    await b.titled('bank.example')
    await b.click('bar', 'Close the window')
    await b.titled('Second page')
    assert.deepEqual(await b.run(async () => (await ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.history()).map((x) => x.title)), ['Second page', 'Harbour walks'])
    await b.click('bar', 'Close the window')
    await Promise.race([b.ended, wait(15000).then(() => { throw new Error('The browser did not end') })])
    await b.close()
    b = await open({ folder })
    await b.titled('Second page')
    await b.tabs(2)
    await wait(500)
    assert.equal((await b.parts('float', '.panel')).length + (await b.parts('page', '.home')).length, 0, 'nothing covers a page that came back')
    b.nth(1)
    await b.titled('Harbour walks')
  } finally { await b?.close(); server.closeAllConnections(); server.close() }
})

test('the first start brings over what an earlier Odyssey kept', { timeout: 90000 }, async () => {
  const { server, at } = await site()
  const old = { // as Odyssey 0.2 wrote them
    settings: { theme: 'dark', engine: 'duckduckgo', restore: true },
    bookmarks: [{ url: 'https://new.example/', title: 'Newer' }, { url: 'https://old.example/', title: 'Older' }],
    history: [{ url: 'https://seen.example/a', title: 'Seen', visits: 3, last: Date.now() - 864e5 }],
    windows: [{ current: 0, tabs: [{ url: `http://${at}/`, title: 'Harbour walks' }, { url: `http://${at}/two`, title: 'Second page' }] }]
  }
  const before = (folder) => {
    const data = path.join(folder, 'config', 'Odyssey', 'data')
    fs.mkdirSync(data, { recursive: true })
    for (const name in old) fs.writeFileSync(path.join(data, `${name}.json`), JSON.stringify(old[name]))
  }
  let b
  try {
    b = await open({ before })
    await b.titled('Harbour walks')
    await b.tabs(2)
    const [settings, bookmarks, history] = await b.run(async () => {
      const { Odyssey } = ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs')
      await Odyssey.ready
      return [Odyssey.settings(), await Odyssey.bookmarks(), await Odyssey.history()]
    })
    assert.equal(settings.theme, 'dark')
    assert.equal(settings.engine, 'duckduckgo')
    assert.deepEqual(bookmarks.map((x) => x.title), ['Newer', 'Older'])
    assert.ok(history.some((x) => x.title === 'Seen'))
    // they are safe at once, even when the computer stops now
    const { folder } = b
    b.app.kill('SIGKILL')
    await b.ended
    await b.close()
    b = await open({ folder })
    await b.titled('Harbour walks')
    await b.tabs(2)
    b.nth(2)
    await b.titled('Second page')
  } finally { await b?.close(); server.closeAllConnections(); server.close() }
})
