'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { Updates } = require('../../src/main/updates')

/** Stands in for the updater: `find` says what each look brings. */
function start (find) {
  const updater = new EventEmitter()
  updater.looks = 0
  updater.installs = 0
  updater.checkForUpdates = async () => { updater.looks++; return find(updater) }
  updater.quitAndInstall = () => { updater.installs++ }
  const seen = []
  const updates = new Updates({ version: '1.0.0', updater, changed: () => seen.push(updates.now.step) })
  return { updater, updates, seen }
}
const settled = () => new Promise((resolve) => setImmediate(resolve))

test('a newer version is found, downloaded, and installed only when asked', async () => {
  const { updater, updates, seen } = start((u) => { u.emit('update-available', { version: '1.1.0' }) })
  updates.install()
  updates.look()
  updates.look() // a second press changes nothing
  await settled()
  updater.emit('download-progress', { percent: 41.7 })
  assert.deepEqual(updates.state(), { version: '1.0.0', step: 'getting', next: '1.1.0', percent: 41 })
  updates.install()
  assert.equal(updater.installs, 0)
  updater.emit('update-downloaded', { version: '1.1.0' })
  updates.install()
  assert.deepEqual([updater.looks, updater.installs], [1, 1])
  assert.deepEqual(seen, ['looking', 'getting', 'getting', 'ready'])
})

test('it says so when this is the newest version, and can look again', async () => {
  const { updater, updates } = start((u) => { u.emit('update-not-available', { version: '1.0.0' }) })
  updates.look()
  await settled()
  assert.equal(updates.now.step, 'newest')
  updates.look()
  assert.equal(updater.looks, 2)
})

test('without internet, or when a download breaks off, it can be tried again', async () => {
  const fail = (u) => { const error = new Error('offline'); u.emit('error', error); return error }
  const looking = start((u) => { throw fail(u) })
  looking.updates.look()
  await settled()
  assert.equal(looking.updates.now.step, 'failed')
  const getting = start((u) => { u.emit('update-available', { version: '1.1.0' }); return { downloadPromise: Promise.reject(fail(u)) } })
  getting.updates.look()
  await settled()
  assert.equal(getting.updates.now.step, 'failed')
  getting.updates.look()
  assert.equal(getting.updater.looks, 2)
})

test('started from the source, there is nothing to update', () => {
  const updates = new Updates({ version: '1.0.0', updater: null, changed: assert.fail })
  updates.look()
  updates.install()
  assert.deepEqual(updates.state(), { version: '1.0.0', step: 'off' })
})
