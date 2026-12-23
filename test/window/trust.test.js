'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { open, site, until, wait } = require('./harness')

const titled = (b, text) => until(`the title ${text}`, async () => (await b.title()) === text)
const using = (name, run) => test(name, { timeout: 60000 }, async () => {
  const { server, at } = await site()
  let b
  try { b = await open(); await run(b, at) } finally { await b?.close(); server.closeAllConnections(); server.close() }
})

using('a website cannot reach the browser, or pass for another website', async (b, at) => {
  await b.go(`${at}/fake`)
  await titled(b, 'bank.example')
  assert.equal(await b.frame.locator('.name .site').first().textContent(), at)
  const page = await b.named('/fake')
  assert.deepEqual(await page.evaluate(() => [typeof window.odyssey, typeof require, typeof process]), ['undefined', 'undefined', 'undefined'])
  assert.equal(await page.evaluate(() => fetch('odyssey://ui/panel.html').then(() => 'reached', () => 'refused')), 'refused')
  await page.evaluate(() => { location.href = 'odyssey://ui/panel.html' })
  await wait(400)
  assert.match(page.url(), /\/fake$/)
  await b.go(`${at}/agent`)
  await titled(b, 'Agent')
  assert.doesNotMatch(await (await b.named('/agent')).textContent('pre'), /electron|odyssey/i)
})

using('a website asks before it learns where you are', async (b, at) => {
  await b.go(`${at}/ask`)
  await titled(b, 'Ask')
  const page = await b.named('/ask')
  await page.click('#b')
  await until('the question', async () => (await b.panel.locator('.question h2').textContent()) === `Let ${at} see where you are?`)
  assert.equal(await b.panel.getByText('Allow', { exact: true }).isDisabled(), true)
  await b.panel.getByText('Do not allow').click()
  await titled(b, 'no 1')
  await page.reload()
  await page.click('#b')
  await titled(b, 'no 1') // the answer is remembered
  assert.equal(await b.panel.locator('.question').count(), 0)
})

using('a file is saved in Downloads and listed', async (b, at) => {
  await b.go(at)
  await titled(b, 'Harbour walks')
  await (await b.named(at)).click('#file')
  await b.frame.getByLabel('Downloads').click()
  await until('the finished file', async () => /walks.*\.txt12 bytes/.test(await b.panel.locator('.pair .open').first().textContent()))
})

using('bookmarks, history, find, zoom and clearing', async (b, at) => {
  await b.go(at)
  await titled(b, 'Harbour walks')
  b.keys('ctrl+d')
  b.keys('ctrl+shift+o')
  await until('the bookmark', async () => (await b.panel.locator('.pair .cut').first().textContent()) === 'Harbour walks')
  b.keys('ctrl+h')
  await until('the history', async () => (await b.panel.locator('.pair').count()) === 1 && /Harbour walks/.test(await b.panel.locator('.pair').textContent()))
  b.keys('Escape')
  b.keys('ctrl+f')
  await b.panel.getByRole('textbox', { name: 'Find on this page' }).fill('walk')
  await until('the count', async () => /^1 of [45]$/.test(await b.panel.locator('.finder small').textContent()))
  await b.panel.getByLabel('Close').click()
  const page = await b.named(at)
  const wide = await page.evaluate(() => innerWidth)
  b.keys('ctrl+equal')
  await until('a larger page', async () => (await page.evaluate(() => innerWidth)) < wide)
  b.keys('ctrl+comma')
  await b.panel.getByText('Clear', { exact: true }).click()
  await b.panel.getByText('Clear everything', { exact: true }).click()
  await until('cleared', () => b.panel.getByText('Cleared.').count())
  b.keys('ctrl+h')
  await until('no history', () => b.panel.getByText('Pages you visit will appear here.').count())
  b.keys('ctrl+shift+o')
  await until('the bookmark is still there', () => b.panel.locator('.pair').count())
})

using('the settings show the version, and that only the installed program updates', async (b) => {
  b.keys('ctrl+comma')
  const row = b.panel.locator('.settings .row').last()
  await until('the version', async () => (await row.locator('b').textContent()) === `Odyssey ${require('../../package.json').version}`)
  assert.equal(await row.getByRole('status').textContent(), 'Only the installed program can update itself.')
  assert.equal(await row.locator('button').isDisabled(), true)
})

test('tabs come back the next time, and private pages leave nothing', { timeout: 60000 }, async () => {
  const { server, at } = await site()
  let b
  try {
    b = await open()
    const { folder } = b
    await b.go(at)
    await titled(b, 'Harbour walks')
    b.keys('ctrl+t')
    await b.go(`${at}/two`)
    await titled(b, 'Second page')
    b.keys('ctrl+shift+n')
    const frame = await until('the private window', () => b.pages().filter((p) => p.url().includes('frame.html')).find((p) => p !== b.frame))
    const panel = await until('its menu', () => b.pages().filter((p) => p.url().includes('panel.html')).find((p) => p !== b.panel))
    await until('the word Private', () => frame.getByText('Private', { exact: true }).count())
    await panel.getByLabel('Address or search').fill(`${at}/fake`)
    await panel.getByLabel('Address or search').press('Enter')
    await until('the private page', async () => (await frame.locator('.name .title').textContent()) === 'bank.example')
    await frame.getByLabel('Close the window').click()
    await wait(300)
    await b.frame.getByLabel('Close the window').click()
    await b.ended
    const saved = fs.readdirSync(path.join(folder, 'data')).map((f) => fs.readFileSync(path.join(folder, 'data', f), 'utf8')).join('\n')
    assert.match(saved, /Second page/)
    assert.doesNotMatch(saved, /fake|bank\.example/)
    await b.close()
    b = await open({ folder })
    await titled(b, 'Second page')
    assert.equal(await b.frame.locator('.count').last().textContent(), '2 tabs')
    assert.equal(b.pages().filter((p) => p.url().startsWith('http')).length, 1) // the other one waits until it is looked at
    b.keys('ctrl+1')
    await titled(b, 'Harbour walks')
  } finally { await b?.close(); server.closeAllConnections(); server.close() }
})
