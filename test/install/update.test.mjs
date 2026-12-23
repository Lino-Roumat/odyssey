// Installs the real program on Windows, and lets it update itself from a small website on this computer.
// It leaves a test version behind, so it only runs on GitHub's machine.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { ROOT, version } from '../../scripts/build.mjs'
import { site, talk, until, wait } from '../window/harness.mjs'

const NEXT = '99.0.0'
const { APPDATA = '', LOCALAPPDATA = '' } = process.env
const PROGRAM = path.join(LOCALAPPDATA, 'Programs', 'odyssey', 'Odyssey.exe')
const PICTURES = path.join(ROOT, 'dist', 'pictures')
const powershell = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim()
const running = () => powershell('@(Get-Process Odyssey -ErrorAction SilentlyContinue).Count') !== '0'
const installed = () => powershell(`(Get-Item '${PROGRAM}').VersionInfo.ProductVersion`)
const listed = (name = 'DisplayVersion') => powershell(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\5aa052ba-f6e2-5f56-9f28-dbcb9d600b59').${name}`)
const stop = async () => {
  powershell('Get-Process Odyssey -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue')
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

test('the installed program opens websites, and updates itself with the button in the settings', { skip: !process.env.CI || process.platform !== 'win32', timeout: 900000 }, async () => {
  const data = path.join(APPDATA, 'Odyssey', 'data')
  const news = await serve(path.join(ROOT, 'dist', NEXT))
  const web = await site()
  const next = path.join(ROOT, 'dist', NEXT, `Odyssey-Setup-${NEXT}.exe`)
  assert.ok(fs.existsSync(next))
  try {
    // what an earlier Odyssey left behind
    fs.mkdirSync(data, { recursive: true })
    fs.writeFileSync(path.join(data, 'bookmarks.json'), JSON.stringify([{ url: 'https://old.example/', title: 'From before' }]))
    fs.writeFileSync(path.join(data, 'windows.json'), JSON.stringify([{ current: 0, tabs: [{ url: `http://${web.at}/`, title: 'Harbour walks' }] }]))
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
    await b.press('Try again')
    await until('the new version', async () => (await b.text()).includes(`Version ${NEXT} is ready`), 120000)
    assert.ok(news.asked.includes('latest.yml'))
    await b.press('Restart and update').catch(() => {}) // the program may be gone before the click is answered
    await until('the new version in place', () => fs.existsSync(PROGRAM) && installed() === NEXT, 180000)
    await until('the program, open again by itself', running, 60000)
    b.end()

    await wait(5000)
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

    execFileSync(path.join(path.dirname(PROGRAM), 'Uninstall Odyssey.exe'), ['/S'])
    await until('the end of the installed program', () => !fs.existsSync(PROGRAM), 60000)
    assert.ok(fs.existsSync(path.join(APPDATA, 'Odyssey', 'Firefox', 'Profiles')), 'bookmarks and settings stay')
  } catch (error) {
    try { picture('problem') } catch {}
    throw error
  } finally {
    for (const { server } of [news, web]) { server.closeAllConnections(); server.close() }
    await stop()
  }
})
