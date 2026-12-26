// Installs the real program on Windows, and lets it update itself from a small website on this computer.
// It leaves a test version behind, so it only runs on GitHub's machine.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { ROOT, version } from '../../scripts/build.mjs'
import { pack, writeZip } from '../../scripts/zip.mjs'
import { site, talk, until, wait } from '../window/harness.mjs'

const NEXT = '99.0.0'
const { APPDATA = '', LOCALAPPDATA = '' } = process.env
const PROGRAM = path.join(LOCALAPPDATA, 'Programs', 'odyssey', 'Odyssey.exe')
const PICTURES = path.join(ROOT, 'dist', 'pictures')
const DATA = path.join(APPDATA, 'Odyssey', 'data')
const HERE = { skip: !process.env.CI || process.platform !== 'win32', timeout: 600000 }
const powershell = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim()
const running = () => powershell('@(Get-Process Odyssey -ErrorAction SilentlyContinue).Count') !== '0'
/** Its window is on the screen. */
const shown = () => powershell('@(Get-Process Odyssey -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0).Count') !== '0'
const installed = () => powershell(`(Get-Item '${PROGRAM}').VersionInfo.ProductVersion`)
const listed = (name = 'DisplayVersion') => powershell(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\5aa052ba-f6e2-5f56-9f28-dbcb9d600b59').${name}`)
const stop = async () => {
  powershell('Get-Process Odyssey -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0') // some are gone before it is their turn
  await until('the end of the program', () => !running(), 20000)
}
const shortcut = (file) => powershell(`(New-Object -ComObject WScript.Shell).CreateShortcut('${file}').TargetPath`)
/** The id that Windows uses to put a shortcut and an open window under one icon. */
const taskbarId = (file) => powershell(`$f = Get-Item '${file}'; (New-Object -ComObject Shell.Application).Namespace($f.DirectoryName).ParseName($f.Name).ExtendedProperty('System.AppUserModel.ID')`)

function picture (name) {
  fs.mkdirSync(PICTURES, { recursive: true })
  powershell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $s = [System.Windows.Forms.SystemInformation]::VirtualScreen; $b = New-Object System.Drawing.Bitmap $s.Width, $s.Height; [System.Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save('${path.join(PICTURES, `${name}.png`)}')`)
}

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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asked, at: `http://127.0.0.1:${server.address().port}/` })))
}

/** Starts the installed program the way a shortcut does, with the door for tests open. */
async function start (...args) {
  spawn(PROGRAM, ['-marionette', '-remote-allow-system-access', ...args], { detached: true, stdio: 'ignore' }).unref()
  const door = await talk(2828)
  await until('the window', () => door.run((w) => w.document.documentElement.getAttribute('odyssey-ready') === 'true'), 60000)
  const inMenu = (run, ...all) => door.run(`(w, ...all) => (${run})(w.document.getElementById('odyssey-float').shadowRoot, ...all)`, ...all)
  return {
    ...door,
    menu: async (mode) => { await door.run((w, mode) => { w.odyssey.open(mode) }, mode); await until('the menu', () => inMenu((r) => !!r.querySelector('.menu'))) },
    text: () => inMenu((r) => [...r.querySelectorAll('.row')].find((x) => x.querySelector('b').textContent.startsWith('Odyssey '))?.innerText ?? ''),
    press: (name) => inMenu((r, name) => { const b = [...r.querySelectorAll('button')].find((x) => x.innerText.trim() === name); if (!b) throw new Error(`There is no button "${name}"`); b.click() }, name),
    pressed: (name) => inMenu((r, name) => [...r.querySelectorAll('button')].find((x) => x.innerText.trim() === name)?.getAttribute('aria-pressed'), name)
  }
}

const uninstall = async () => {
  execFileSync(path.join(path.dirname(PROGRAM), 'Uninstall Odyssey.exe'), ['/S'])
  await until('the end of the installed program', () => !fs.existsSync(PROGRAM), 60000)
}

/** The last Odyssey that ran on Chromium. Its parts are web pages, reached over Chromium's own door for tests. */
const BEFORE = 'https://github.com/Lino-Roumat/odyssey/releases/download/v0.2.0/Odyssey-Setup-0.2.0.exe'
async function startBefore () {
  spawn(PROGRAM, ['--remote-debugging-port=29229'], { detached: true, stdio: 'ignore' }).unref()
  const inPage = async (name, run, ...all) => {
    const about = await until(name, async () => (await (await fetch('http://127.0.0.1:29229/json')).json()).find((p) => p.url.includes(name)), 60000)
    const socket = new WebSocket(about.webSocketDebuggerUrl)
    try {
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error(`${name} does not answer`)) })
      const answer = new Promise((resolve) => { socket.onmessage = (e) => resolve(JSON.parse(e.data)) })
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${run})(...${JSON.stringify(all)})`, returnByValue: true } }))
      return (await Promise.race([answer, wait(5000)]))?.result?.result?.value
    } finally { socket.close() }
  }
  const press = (name) => inPage('ui/panel.html', (name) => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === name); b?.click(); return !!b }, name)
  await until('the settings', async () => {
    if (await press('Settings')) return true
    await inPage('ui/frame.html', () => document.querySelector('.bar [aria-expanded="false"]')?.click())
    await wait(500)
    return false
  }, 60000)
  return { press, text: () => inPage('ui/panel.html', () => [...document.querySelectorAll('.settings .row')].at(-1)?.innerText ?? '') }
}

test('the button in Odyssey 0.2 brings this version, and everything that was saved comes along', HERE, async () => {
  const news = await serve(path.join(ROOT, 'dist'))
  const web = await site()
  try {
    const setup = path.join(ROOT, 'dist', 'before.exe')
    fs.writeFileSync(setup, Buffer.from(await (await fetch(BEFORE)).arrayBuffer()))
    fs.mkdirSync(DATA, { recursive: true })
    fs.writeFileSync(path.join(DATA, 'bookmarks.json'), JSON.stringify([{ url: 'https://old.example/', title: 'From before' }]))
    fs.writeFileSync(path.join(DATA, 'windows.json'), JSON.stringify([{ current: 0, tabs: [{ url: `http://${web.at}/`, title: 'Harbour walks' }, { url: `http://${web.at}/two`, title: 'Second page' }] }]))
    execFileSync(setup, ['/S'])
    assert.equal(listed(), '0.2.0')
    // it asks this computer instead of GitHub
    fs.writeFileSync(path.join(path.dirname(PROGRAM), 'resources', 'app-update.yml'), `provider: generic\nurl: ${news.at}\nupdaterCacheDirName: odyssey-updater\n`)

    const a = await startBefore()
    await until('the choice for dark', () => a.press('Dark'))
    await wait(1500)
    picture('before')
    await until('the button', () => a.press('Check for updates'))
    await until('the new version', async () => (await a.text()).includes(`Version ${version} is ready`), 120000)
    await a.press('Restart and update').catch(() => {}) // the program may be gone before the click is answered
    await until('this version in place', () => fs.existsSync(PROGRAM) && installed() === version, 180000)
    await until('the program, open again by itself', shown, 90000)
    await wait(4000)
    picture('after')
    assert.equal(listed(), version)
    assert.ok(!fs.existsSync(path.join(path.dirname(PROGRAM), 'resources')), 'nothing of the earlier program is left')
    await stop()

    const b = await start()
    await until('the tabs', () => b.run((w) => w.gBrowser.tabs.map((t) => t.label).join() === 'Harbour walks,Second page'), 30000)
    const [saved, settings] = await b.run(async () => {
      const { Odyssey } = ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs')
      return [await Odyssey.bookmarks(), Odyssey.settings()]
    })
    assert.deepEqual(saved.map((x) => x.title), ['From before'])
    assert.equal(settings.theme, 'dark')
    b.end()
    await stop()
    await uninstall()
  } catch (error) {
    try { picture('problem-before') } catch {}
    throw error
  } finally {
    for (const { server } of [news, web]) { server.closeAllConnections(); server.close() }
    await stop()
    fs.rmSync(path.join(APPDATA, 'Odyssey'), { recursive: true, force: true })
  }
})

test('the installed program opens websites, and updates itself with the button in the settings', HERE, async () => {
  const news = await serve(path.join(ROOT, 'dist', NEXT))
  const web = await site()
  const next = path.join(ROOT, 'dist', NEXT, `Odyssey-Setup-${NEXT}.exe`)
  assert.ok(fs.existsSync(next))
  try {
    // what an earlier Odyssey left behind
    fs.mkdirSync(DATA, { recursive: true })
    fs.writeFileSync(path.join(DATA, 'bookmarks.json'), JSON.stringify([{ url: 'https://old.example/', title: 'From before' }]))
    fs.writeFileSync(path.join(DATA, 'windows.json'), JSON.stringify([{ current: 0, tabs: [{ url: `http://${web.at}/`, title: 'Harbour walks' }] }]))
    fs.mkdirSync(path.join(path.dirname(PROGRAM), 'resources'), { recursive: true })
    fs.writeFileSync(path.join(path.dirname(PROGRAM), 'resources', 'app.asar'), 'a file of the earlier program')

    execFileSync(path.join(ROOT, 'dist', `Odyssey-Setup-${version}.exe`), ['/S'])
    assert.equal(installed(), version)
    assert.equal(listed(), version)
    assert.ok(!running(), 'an installer without a window does not open the program')
    assert.ok(!fs.existsSync(path.join(path.dirname(PROGRAM), 'resources')))
    for (const folder of [path.join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), powershell("[Environment]::GetFolderPath('Desktop')")]) {
      const file = path.join(folder, 'Odyssey.lnk')
      assert.equal(shortcut(file).toLowerCase(), PROGRAM.toLowerCase())
      assert.equal(taskbarId(file), 'odyssey.browser')
    }

    let b = await start()
    await until('the page from before', () => b.run((w) => w.gBrowser.selectedTab.label === 'Harbour walks'), 30000)
    assert.deepEqual(await b.inPage(() => [innerWidth, innerHeight]), await b.run((w) => [w.innerWidth, w.innerHeight - 32]))
    await until('the bookmark from before', () => b.run(async () => (await ChromeUtils.importESModule('chrome://odyssey/content/Odyssey.sys.mjs').Odyssey.bookmarks()).some((x) => x.title === 'From before')))
    assert.ok(fs.existsSync(path.join(APPDATA, 'Odyssey', 'Firefox', 'Profiles')))
    await wait(1500)
    picture('page')
    await b.menu('home')
    await wait(500)
    picture('menu')

    await b.run(() => Services.prefs.setStringPref('odyssey.update.url', 'http://127.0.0.1:1/'))
    await b.menu('settings')
    await until('the row about updates', async () => (await b.text()).includes('See if'))
    await b.press('Check for updates')
    await until('the problem without a connection', async () => (await b.text()).includes('did not work'), 30000)
    await b.run((w, at) => Services.prefs.setStringPref('odyssey.update.url', at), news.at)
    await b.press('Dark')
    await wait(500)
    picture('settings')
    const metadata = path.join(ROOT, 'dist', NEXT, 'latest.yml')
    const goodMetadata = fs.readFileSync(metadata, 'utf8')
    fs.writeFileSync(metadata, goodMetadata.replace(/^sha512: .*$/m, 'sha512: invalid'))
    await b.press('Try again')
    await until('the checksum problem', async () => (await b.text()).includes('did not work'), 30000)
    assert.equal(installed(), version, 'a bad download leaves the previous version in place')
    assert.ok(running(), 'a bad download does not close Odyssey')
    fs.writeFileSync(metadata, goodMetadata)
    await b.press('Try again')
    await until('the new version', async () => (await b.text()).includes(`Version ${NEXT} is ready`), 120000)
    assert.ok(news.asked.includes('latest.yml'))
    await b.press('Restart and update').catch(() => {}) // the program may be gone before the click is answered
    await until('the new version in place', () => fs.existsSync(PROGRAM) && installed() === NEXT, 180000)
    await until('the program, open again by itself', shown, 90000)
    b.end()

    await wait(4000)
    picture('updated')
    await stop()
    b = await start()
    await b.menu('settings')
    await until('the new number', async () => (await b.text()).includes(`Odyssey ${NEXT}`))
    assert.equal(listed(), NEXT)
    assert.equal(await b.pressed('Dark'), 'true')
    assert.ok(!fs.existsSync(`${path.dirname(PROGRAM)}.old`))
    b.end()
    await stop()

    await uninstall()
    assert.ok(fs.existsSync(path.join(APPDATA, 'Odyssey', 'Firefox', 'Profiles')), 'bookmarks and settings stay')
  } catch (error) {
    try { picture('problem') } catch {}
    throw error
  } finally {
    for (const { server } of [news, web]) { server.closeAllConnections(); server.close() }
    await stop()
  }
})


test('Windows covers the homepage, split screen, corner tabs and extensions', HERE, async () => {
  const web = await site()
  const setup = path.join(ROOT, 'dist', `Odyssey-Setup-${version}.exe`)
  const data = path.join(APPDATA, 'Odyssey')
  const extension = writeZip(new Map(Object.entries({
    'manifest.json': JSON.stringify({ manifest_version: 2, name: 'Windows walks', version: '1.0', browser_specific_settings: { gecko: { id: 'windows-walks@example.org' } }, browser_action: { default_popup: 'walks.html' } }),
    'walks.html': '<!doctype html><title>Windows walks</title><body>3 walks'
  }).map(([name, text]) => [name, pack(text)])))
  let b
  let installedNow = false
  try {
    if (fs.existsSync(PROGRAM)) await uninstall()
    fs.rmSync(data, { recursive: true, force: true })
    execFileSync(setup, ['/S'])
    installedNow = true
    b = await start()
    await b.run((w, at) => {
      const empty = w.gBrowser.selectedTab
      w.gBrowser.addTrustedTab(`http://${at}/`, { skipAnimation: true })
      w.gBrowser.addTrustedTab(`http://${at}/two`, { skipAnimation: true })
      w.gBrowser.removeTab(empty)
      w.gBrowser.selectedTab = w.gBrowser.tabs.find((tab) => tab.label === 'Second page')
    }, web.at)
    await until('the two local pages', () => b.run((w) => w.gBrowser.tabs.map((tab) => tab.label).sort().join() === 'Harbour walks,Second page'), 30000)
    await b.menu('home')
    assert.ok(await b.run((w) => !!w.document.getElementById('odyssey-page').shadowRoot.querySelector('.home')), 'the Windows homepage is present')

    await b.press('Show Harbour walks beside this tab')
    await until('the Windows split screen', () => b.run((w) => [...w.document.querySelectorAll('[odyssey-place="beside"]')].length === 2), 30000)
    picture('windows-split')
    await b.press('Keep Harbour walks in the corner')
    await until('the Windows corner tab', () => b.run((w) => [...w.document.querySelectorAll('[odyssey-place="corner"]')].length === 1), 30000)
    picture('windows-corner')

    // This test extension is unsigned, as in the Linux extension test.
    await b.run(() => Services.prefs.setBoolPref('xpinstall.signatures.required', false))
    await b.run(async (w, base64) => {
      const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs')
      const file = PathUtils.join(PathUtils.tempDir, `windows-ui-${Date.now()}.xpi`)
      await IOUtils.write(file, Uint8Array.fromBase64(base64))
      await (await AddonManager.getInstallForFile(await IOUtils.getFile(file))).install()
    }, extension.toString('base64'))
    await until('the Windows extension', () => b.run(() => WebExtensionPolicy.getByID('windows-walks@example.org')?.active), 30000)
    await b.menu('extensions')
    await b.press('Windows walks')
    await until('the extension popup', () => b.run((w) => [...w.document.querySelectorAll('panel')].some((panel) => panel.querySelector('.webextension-popup-browser')?.currentURI.spec.endsWith('/walks.html'))), 30000)
    await b.menu('home')
    assert.ok(await b.run((w) => !!w.document.getElementById('odyssey-page').shadowRoot.querySelector('.home')), 'the homepage still works with an extension')
  } catch (error) {
    try { picture('problem-windows-ui') } catch {}
    throw error
  } finally {
    b?.end()
    await stop()
    if (installedNow) await uninstall().catch(() => {})
    fs.rmSync(data, { recursive: true, force: true })
    web.server.closeAllConnections()
    web.server.close()
  }
})


test('a failed Windows install keeps the old program and a retry cleans up', HERE, async () => {
  const current = path.join(ROOT, 'dist', `Odyssey-Setup-${version}.exe`)
  const next = path.join(ROOT, 'dist', NEXT, `Odyssey-Setup-${NEXT}.exe`)
  const data = path.join(APPDATA, 'Odyssey')
  const installDir = path.dirname(PROGRAM)
  const blocked = path.join(installDir, 'odyssey.new')
  const old = `${installDir}.old`
  let installedNow = false
  try {
    if (fs.existsSync(PROGRAM)) await uninstall()
    fs.rmSync(data, { recursive: true, force: true })
    execFileSync(current, ['/S'])
    installedNow = true
    fs.writeFileSync(blocked, 'this file prevents the staging folder from being made')
    fs.mkdirSync(old, { recursive: true })
    fs.writeFileSync(path.join(old, 'stale'), 'stale update files')
    assert.throws(() => execFileSync(current, ['/S', '--updated'])), 'the blocked staging folder must fail'
    assert.equal(installed(), version)
    assert.ok(fs.existsSync(PROGRAM), 'the previous executable is still in place')
    assert.ok(!fs.existsSync(old), 'stale .old files are cleaned before staging')

    const b = await start()
    b.end()
    await stop() // the previous version really starts
    fs.rmSync(blocked, { recursive: true, force: true })
    execFileSync(next, ['/S', '--updated'])
    await until('the retry installs the new version', () => installed() === NEXT, 60000)
    assert.ok(!fs.existsSync(old), 'a successful retry leaves no .old folder')
  } catch (error) {
    try { picture('problem-install-rollback') } catch {}
    throw error
  } finally {
    await stop()
    if (installedNow) await uninstall().catch(() => {})
    fs.rmSync(data, { recursive: true, force: true })
    fs.rmSync(blocked, { recursive: true, force: true })
    fs.rmSync(old, { recursive: true, force: true })
  }
})
