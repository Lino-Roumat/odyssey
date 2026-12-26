import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { open, site, until } from './harness.mjs'

test('a startup wait has a deadline', { timeout: 60000 }, async () => {
  const b = await open()
  try {
    const result = await b.run(async () => {
      const { within } = ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs')
      const start = Date.now()
      try { await within(new Promise(() => {}), 'test wait', 50) } catch (error) {
        return { message: error.message, elapsed: Date.now() - start }
      }
      return { message: 'The wait did not fail', elapsed: Date.now() - start }
    })
    assert.match(result.message, /did not finish within 0.05 seconds/)
    assert.ok(result.elapsed < 5000, `the deadline took ${result.elapsed} ms`)
  } finally { await b.close() }
})

test('a failed old import can be retried without duplicate tabs or bookmarks', { timeout: 90000 }, async () => {
  const web = await site()
  const old = {
    settings: { theme: 'dark', engine: 'google', restore: true },
    windows: [{ current: 0, tabs: [{ url: `http://${web.at}/`, title: 'Harbour walks' }] }],
    bookmarks: [{ url: 'https://old.example/', title: 'From before' }],
    history: []
  }
  const before = (folder) => {
    const data = path.join(folder, 'config', 'Odyssey', 'data')
    fs.mkdirSync(data, { recursive: true })
    for (const name of ['settings', 'windows', 'history']) fs.writeFileSync(path.join(data, `${name}.json`), JSON.stringify(old[name]))
    fs.writeFileSync(path.join(data, 'bookmarks.json'), '{broken')
  }
  let b
  try {
    b = await open({ before })
    await until('the recovery state', () => b.run((w) => w.document.documentElement.getAttribute('odyssey-recovery') === 'true'), 30000)
    const message = await b.run(() => ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.recovery?.message)
    assert.ok(message, 'the window explains why startup failed')
    const bookmarks = path.join(b.folder, 'config', 'Odyssey', 'data', 'bookmarks.json')
    assert.equal(fs.readFileSync(bookmarks, 'utf8'), '{broken', 'the old file was not changed')

    // Repair only the test fixture, then use the same action a person has in Settings.
    fs.writeFileSync(bookmarks, JSON.stringify(old.bookmarks))
    await b.run((w) => w.odyssey.open('settings'))
    await b.click('float', 'Retry startup')
    await until('the retry to finish', () => b.run(async () => {
      const { Odyssey } = ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs')
      await Odyssey.ready
      return Odyssey.recovery === null && Services.prefs.getBoolPref('odyssey.imported', false)
    }), 30000)
    await b.titled('Harbour walks')
    await b.tabs(1)
    const tabs = await b.run((w) => w.gBrowser.tabs.map((tab) => tab.label))
    assert.deepEqual(tabs, ['Harbour walks'], 'the retry does not open the old tab twice')
    const bookmarksAfter = await b.run(async () => (await ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.bookmarks()).map((x) => x.title))
    assert.deepEqual(bookmarksAfter, ['From before'], 'the retry does not duplicate the bookmark')
  } finally {
    await b?.close()
    web.server.closeAllConnections()
    web.server.close()
  }
})
