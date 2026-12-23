'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Store, HISTORY_LIMIT } = require('../../src/main/store')
const { freePath } = require('../../src/main/downloads')
const { permission, problem } = require('../../src/main/words')

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'store-'))

test('bookmarks, history and settings are there the next time', () => {
  const at = folder()
  const a = new Store(at)
  a.toggleBookmark('https://a.example/', 'A')
  a.visit('https://a.example/', '')
  a.rename('https://a.example/', 'A')
  a.visit('https://a.example/', '')
  a.set('theme', 'dark')
  a.flush()
  const b = new Store(at)
  assert.deepEqual(b.bookmarks, [{ url: 'https://a.example/', title: 'A' }])
  assert.equal(b.recent()[0].visits, 2)
  assert.equal(b.recent()[0].title, 'A')
  assert.equal(b.settings.theme, 'dark')
  b.toggleBookmark('https://a.example/')
  assert.equal(b.bookmarks.length, 0)
})

test('a broken file is put aside and the browser still starts', () => {
  const at = folder()
  fs.writeFileSync(path.join(at, 'history.json'), '{"half')
  fs.writeFileSync(path.join(at, 'settings.json'), '{"theme":"pink","restore":"yes"}')
  const s = new Store(at)
  assert.equal(s.recent().length, 0)
  assert.equal(s.settings.theme, 'system')
  assert.equal(s.settings.restore, true)
  assert.ok(fs.existsSync(path.join(at, 'history.json.broken')))
  assert.equal(s.set('engine', 'https://evil.example/?q='), false)
})

test('history has an end, and the newest pages stay', () => {
  const s = new Store(folder())
  for (let i = 0; i <= HISTORY_LIMIT; i++) s.visit(`https://a.example/${i}`, '')
  assert.equal(s.history.size, HISTORY_LIMIT)
  assert.equal(s.recent(1)[0].url, `https://a.example/${HISTORY_LIMIT}`)
  clearTimeout(s.timer)
})

test('a download never writes over a file or leaves its folder', () => {
  const taken = new Set([path.join('/d', 'a.pdf'), path.join('/d', 'a (1).pdf')])
  assert.equal(freePath('/d', 'a.pdf', (f) => taken.has(f)), path.join('/d', 'a (2).pdf'))
  assert.equal(freePath('/d', '../../x.txt', () => false), path.join('/d', 'x.txt'))
})

test('websites must ask, and only for things the browser knows', () => {
  assert.equal(permission('fullscreen', {}, 'a'), 'yes')
  assert.equal(permission('usb', {}, 'a'), 'no')
  assert.match(permission('media', { mediaTypes: ['audio', 'video'] }, 'a.example').title, /a\.example use your camera and microphone/)
  assert.equal(permission('openExternal', { externalURL: 'ms-msdt:/id' }, 'a'), 'no')
  assert.equal(permission('openExternal', { externalURL: 'file:///c:/x.exe' }, 'a'), 'no')
  assert.match(permission('openExternal', { externalURL: 'mailto:a@b.example' }, 'a').title, /another app/)
})

test('every problem has a title and a next step', () => {
  for (const code of ['gone', -106, -105, -202, -118, -310, -102]) { const p = problem(code); assert.ok(p.title && p.text) }
  assert.match(problem(-202).title, /prove/)
})
