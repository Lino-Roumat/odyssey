'use strict'
// Starts the real browser on a virtual screen, with a small website of its own, and drives it from outside.
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright-core')

const ROOT = path.join(__dirname, '..', '..')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function until (what, test, limit = 5000) {
  const end = Date.now() + limit
  let last
  for (;;) {
    try { last = await test(); if (last) return last } catch (error) { last = error.message }
    if (Date.now() > end) throw new Error(`Waited too long for: ${what} (last: ${JSON.stringify(last)})`)
    await wait(40)
  }
}

const PAGES = {
  '/': (n) => `<title>Harbour walks</title><link rel="icon" href="/icon.svg"><h1>Harbour walks</h1><p>Walk one, walk two, walk three.</p><a id="next" href="/two">Next</a> <a id="tab" target="_blank" href="/two">New tab</a> <a id="mail" href="mailto:a@b.example">Mail</a> <a id="file" href="/file.txt" download>File</a><p style="margin-top:2000px">End</p>`,
  '/two': () => '<title>Second page</title><h1>Second page</h1><input id="field"><button id="pop">Pop</button><script>pop.onclick=()=>{window.child=window.open("/pop","x","width=300,height=300")}; onmessage=(e)=>{document.title="Got "+e.data}</script>',
  '/pop': () => '<title>Pop</title><script>opener&&opener.postMessage("hello","*")</script>Pop',
  '/ask': () => '<title>Ask</title><button id="b">Where</button><script>b.onclick=()=>navigator.geolocation.getCurrentPosition(()=>{document.title="yes"},(e)=>{document.title="no "+e.code});</script>',
  '/selfpop': () => '<title>Self pop</title><script>setTimeout(()=>{window.open("/pop")},50)</script>',
  '/fake': () => '<title>bank.example</title>I am not a bank',
  '/slow': () => null
}

function site () {
  const server = http.createServer((request, answer) => {
    const url = new URL(request.url, 'http://x')
    if (url.pathname === '/icon.svg') { answer.writeHead(200, { 'content-type': 'image/svg+xml' }); answer.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 14L6 3l4 7 2-3 4 7z" fill="#1d7f74"/></svg>'); return }
    if (url.pathname === '/file.txt') { answer.writeHead(200, { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="walks.txt"' }); answer.end('three walks\n'); return }
    if (url.pathname === '/agent') { answer.writeHead(200, { 'content-type': 'text/html' }); answer.end(`<title>Agent</title><pre>${request.headers['user-agent']}</pre>`); return }
    if (url.pathname === '/slow') { answer.writeHead(200, { 'content-type': 'text/html' }); answer.write('<title>Ferry times</title>Loading'); return }
    const page = PAGES[url.pathname]
    answer.writeHead(page ? 200 : 404, { 'content-type': 'text/html' })
    answer.end(page ? page(url) : '<title>Missing</title>')
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, at: `127.0.0.1:${server.address().port}` })))
}

/** A virtual screen. It picks its own free number, so tests can run next to each other. */
async function startScreen (size) {
  const screen = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', `${size}x24`, '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] })
  let number = ''
  screen.stdio[3].on('data', (d) => { number += d })
  await until('the screen', () => number.endsWith('\n'))
  return { screen, display: `:${number.trim()}` }
}

async function open ({ folder, args = [], size = '1280x800' } = {}) {
  const first = !folder
  folder ??= fs.mkdtempSync(path.join(os.tmpdir(), 'odyssey-'))
  const { screen, display } = await startScreen(size)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const log = []
  // the sandbox needs a normal account; the tests may run as root
  const root = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${folder}`, '--disable-gpu', ...root, ...args], { cwd: ROOT, env: { ...process.env, DISPLAY: display, XDG_DOWNLOAD_DIR: folder, HOME: process.env.HOME } })
  for (const s of [app.stdout, app.stderr]) s.on('data', (d) => log.push(String(d)))
  const ended = new Promise((resolve) => app.once('exit', resolve))
  let cdp
  const close = async () => {
    await Promise.race([cdp?.close().catch(() => {}), wait(2000)])
    app.kill()
    await Promise.race([ended, wait(4000).then(() => app.kill('SIGKILL'))])
    screen.kill()
  }
  try {
    cdp = await until('the browser', () => chromium.connectOverCDP(`http://127.0.0.1:${port}`), 15000)
    const x = (...a) => execFileSync('xdotool', a, { env: { ...process.env, DISPLAY: display }, encoding: 'utf8', timeout: 4000 })
    const window = await until('the window', () => x('search', '--onlyvisible', '--name', 'Odyssey').trim().split('\n')[0])
    x('windowfocus', '--sync', window)
    const pages = () => cdp.contexts().flatMap((c) => c.pages())
    const named = (text) => until(text, () => pages().find((p) => p.url().includes(text)))
    const frame = await named('ui/frame.html')
    const panel = await named('ui/panel.html')
    for (const p of [frame, panel]) {
      p.setDefaultTimeout(5000)
      await p.emulateMedia({ colorScheme: null }) // else the test tool makes every page light
    }
    await until('the line at the top', () => frame.locator('.window').count())
    if (first) await until('the menu of the first tab', () => panel.locator('.panel').count())
    return {
      folder, log, frame, panel, pages, named, app,
      /** Real key presses, sent by the screen and not by the test, so the browser gets them as it would from a person. */
      keys (...all) { x('key', '--delay', '30', ...all) },
      picture: (file) => execFileSync('import', ['-display', display, '-window', 'root', file]),
      async go (text) {
        if (await frame.locator('.bar [aria-expanded]').getAttribute('aria-expanded') !== 'true') await frame.locator('.bar [aria-expanded]').click()
        const field = panel.getByLabel('Address or search')
        await until('the address field', () => field.count())
        await field.fill(text)
        await field.press('Enter')
      },
      title: () => frame.locator('.name .title').textContent(),
      close,
      ended
    }
  } catch (error) { await close(); error.message += `\n${log.join('').slice(-1500)}`; throw error }
}

module.exports = { open, site, until, wait }
