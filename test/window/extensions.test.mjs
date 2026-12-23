import assert from 'node:assert/strict'
import test from 'node:test'
import { pack, writeZip } from '../../scripts/zip.mjs'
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

/** A small extension with a button. It is not signed by Mozilla, so this test turns the check for that off. */
const EXTENSION = writeZip(new Map(Object.entries({
  'manifest.json': JSON.stringify({ manifest_version: 2, name: 'Walk counter', version: '1.0', permissions: ['tabs'], browser_specific_settings: { gecko: { id: 'walks@example.org' } }, browser_action: { default_popup: 'walks.html' } }),
  'walks.html': '<!doctype html><title>Walks</title><body style="width:200px;height:120px">3 walks'
}).map(([name, text]) => [name, pack(text)])))

test('a Firefox extension can be added from a website and opened from the menu', { timeout: 60000 }, async () => {
  const { server, at } = await site({ '/walks.xpi': { type: 'application/x-xpinstall', body: EXTENSION }, '/shop': { type: 'text/html', body: '<title>Shop</title><a id="add" href="/walks.xpi">Add to Firefox</a>' } })
  const b = await open({ settings: { 'xpinstall.signatures.required': false } })
  /** The question that hangs under the line, and where its main button is. */
  const question = (id) => until(id, () => b.run((w, id) => {
    const asked = [...w.document.querySelectorAll('popupnotification')].find((x) => x.id === `${id}-notification` && x.checkVisibility())
    const button = asked?.button.getBoundingClientRect()
    return button?.width > 0 && asked.closest('panel').state === 'open' && [w.mozInnerScreenX + button.x + button.width / 2, w.mozInnerScreenY + button.y + button.height / 2]
  }, id))
  const agree = async (id) => {
    await question(id)
    await wait(800) // Firefox does not take a click right after a question appears
    b.press(...await question(id))
  }
  try {
    await b.go(`${at}/shop`)
    await b.titled('Shop')
    await b.clickInPage('#add')
    await agree('addon-install-blocked')
    await agree('addon-webext-permissions')
    await until('the extension', () => b.run(() => WebExtensionPolicy.getByID('walks@example.org')?.active))
    await agree('appMenu-addon-installed')
    b.keys('ctrl+l')
    await b.click('float', 'Extensions')
    await b.click('float', 'Walk counter')
    await until('its window', () => b.run((w) => [...w.document.querySelectorAll('panel')].some((p) => p.state === 'open' && p.querySelector('.webextension-popup-browser')?.currentURI.spec.endsWith('/walks.html'))))
  } finally { await b.close(); server.closeAllConnections(); server.close() }
})
