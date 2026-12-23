import assert from 'node:assert/strict'
import test from 'node:test'
import { open, site, until, wait } from './harness.mjs'

const count = async (b) => (await b.parts('float', '.item')).find((x) => x.text.startsWith('uBlock Origin'))?.text

test('uBlock Origin is there from the first start and stops adverts', { timeout: 90000 }, async () => {
  const { server, asked, at } = await site()
  const b = await open()
  try {
    await b.run(() => ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.blockerReady)
    await until('uBlock Origin', () => b.run(() => WebExtensionPolicy.getByID('uBlock0@raymondhill.net')?.active), 30000)
    // its lists are read a moment after the first start, so a page that was faster has to be loaded again
    let first = true
    await until('a page without the advert', async () => {
      asked.length = 0
      if (first) await b.go(`${at}/news`)
      else b.keys('F5')
      first = false
      await until('the picture', () => asked.includes('pictures.example/icon.svg'))
      await b.titled('News')
      await wait(300)
      return !asked.includes('ad.doubleclick.net/adj/banner.png')
    }, 40000)
    assert.ok(await b.inPage(() => document.getElementById('picture').naturalWidth > 0))

    // the menu says how much was stopped, and opens the ad blocker's own window under the line
    await b.click('bar', 'News')
    await until('the number of adverts', async () => { const text = await count(b); if (!/^uBlock Origin \d+ blocked here$/.test(text)) throw new Error(text); return true })
    await b.click('float', 'uBlock Origin')
    const popup = await until('its window', () => b.run((w) => {
      const panel = [...w.document.querySelectorAll('panel')].find((p) => p.state === 'open' && p.querySelector('browser[webextension-view-type="popup"], .webextension-popup-browser'))
      const box = panel?.getBoundingClientRect()
      return box && box.height > 100 && { top: Math.round(box.top), right: Math.round(w.innerWidth - box.right) }
    }))
    assert.ok(popup.top >= 28 && popup.top <= 44, `it opens under the line, not at ${popup.top}`)
    b.keys('Escape')

    // private windows too
    b.keys('ctrl+shift+n')
    await until('the private window', async () => (await b.parts('bar', '.word'))[0]?.text === 'Private')
    asked.length = 0
    await b.go(`${at}/news`)
    await b.titled('News')
    await until('the picture', () => asked.includes('pictures.example/icon.svg'))
    await wait(300)
    assert.ok(!asked.includes('ad.doubleclick.net/adj/banner.png'))
  } finally { await b.close(); server.closeAllConnections(); server.close() }
})
