'use strict'
// Installs the real program on Windows and lets it update itself from a small website on this computer.
// It leaves a test version behind, so it only runs on the build machine.
const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { chromium } = require('playwright-core')
const { until, wait } = require('../window/harness')
const { version } = require('../../package.json')

const ROOT = path.join(__dirname, '..', '..')
const NEXT = '99.0.0'
const PORT = 29229
const setup = (folder, v) => path.join(ROOT, 'dist', folder, `Odyssey-Setup-${v}.exe`)
const powershell = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim()
const running = () => powershell('@(Get-Process Odyssey -ErrorAction SilentlyContinue).Count') !== '0'
const stop = async () => {
  powershell('Get-Process Odyssey -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue')
  await until('the end of the program', () => !running(), 20000)
}
// Windows writes 0.2.0 as 0.2.0.0
const installed = (file) => powershell(`(Get-Item '${file}').VersionInfo.ProductVersion`).replace(/^(\d+\.\d+\.\d+)\.0$/, '$1')
// a later installer has to find these two again, so they must not change
const LISTED = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\5aa052ba-f6e2-5f56-9f28-dbcb9d600b59'
const listed = () => powershell(`(Get-ItemProperty '${LISTED}').DisplayVersion`)
const DATA = path.join(process.env.APPDATA ?? '', 'Odyssey', 'data')

function serve (folder) {
  const asked = []
  const server = http.createServer((request, answer) => {
    const name = path.basename(new URL(request.url, 'http://x').pathname)
    asked.push(name)
    const file = path.join(folder, name)
    if (!fs.existsSync(file)) { answer.writeHead(404); answer.end(); return }
    answer.writeHead(200, { 'content-length': fs.statSync(file).size })
    fs.createReadStream(file).pipe(answer)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asked, at: `http://127.0.0.1:${server.address().port}` })))
}

/** Starts the installed program and opens its settings. */
async function settings (file) {
  spawn(file, [`--remote-debugging-port=${PORT}`], { detached: true, stdio: 'ignore' }).unref()
  const cdp = await until('the browser', () => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), 60000)
  const page = (name) => until(name, () => cdp.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes(name)), 20000)
  const frame = await page('ui/frame.html')
  const panel = await page('ui/panel.html')
  for (const p of [frame, panel]) p.setDefaultTimeout(5000)
  await until('the menu', async () => {
    if (!await panel.locator('.panel').count()) await frame.locator('.bar [aria-expanded]').first().click()
    return panel.getByText('Settings', { exact: true }).count()
  }, 20000)
  await panel.getByText('Settings', { exact: true }).click()
  const row = panel.locator('.settings .row').last()
  await until('the row about updates', () => row.count())
  return { cdp, panel, text: () => row.locator('.words').innerText(), button: row.locator('button') }
}

test('the installed program updates itself with the button in the settings', { skip: !process.env.CI || process.platform !== 'win32', timeout: 600000 }, async () => {
  const file = path.join(process.env.LOCALAPPDATA, 'Programs', 'odyssey', 'Odyssey.exe')
  const { server, asked, at } = await serve(path.join(ROOT, 'dist', 'next'))
  try {
    execFileSync(setup('', version), ['/S'])
    assert.equal(installed(file), version)
    assert.equal(listed(), version)
    // the same program, but it asks this computer instead of GitHub
    const source = path.join(path.dirname(file), 'resources', 'app-update.yml')
    assert.match(fs.readFileSync(source, 'utf8'), /provider: github/)
    fs.writeFileSync(source, 'provider: generic\nurl: http://127.0.0.1:1\nupdaterCacheDirName: odyssey-updater\n')

    let b = await settings(file)
    assert.match(await b.text(), new RegExp(`Odyssey ${version.replaceAll('.', '\\.')}\\s+See if`))
    await b.button.click()
    await until('the problem without a connection', async () => (await b.text()).includes('did not work'), 30000)
    await b.cdp.close()
    await stop()

    fs.writeFileSync(source, `provider: generic\nurl: ${at}\nupdaterCacheDirName: odyssey-updater\n`)
    b = await settings(file)
    await b.panel.getByText('Dark', { exact: true }).click()
    await b.button.click()
    await until('the new version', async () => (await b.text()).includes(`Version ${NEXT} is ready`), 180000)
    assert.ok(asked.includes('latest.yml'))
    assert.equal(await b.button.innerText(), 'Restart and update')
    await b.button.click().catch(() => {}) // the program may be gone before the click is answered
    await until('the new version in place', () => fs.existsSync(file) && installed(file) === NEXT, 180000)
    await until('the program, open again by itself', running, 60000)

    await wait(3000)
    await stop()
    b = await settings(file)
    assert.match(await b.text(), new RegExp(`Odyssey ${NEXT}`))
    assert.equal(listed(), NEXT)
    assert.equal(await b.panel.getByText('Dark', { exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8')).theme, 'dark')
    await b.cdp.close()
  } finally {
    server.closeAllConnections()
    server.close()
    await stop()
  }
})
