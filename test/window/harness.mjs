// Starts the real browser on a virtual screen, with a small website of its own, and drives it from outside with a real mouse and keyboard.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from '../../scripts/build.mjs'

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function until (what, test, limit = 8000) {
  const end = Date.now() + limit
  let last
  for (;;) {
    try { last = await test(); if (last) return last } catch (error) { last = error.message }
    if (Date.now() > end) throw new Error(`Waited too long for: ${what} (last: ${JSON.stringify(last)})`)
    await wait(50)
  }
}

const PAGES = {
  '/': () => '<title>Harbour walks</title><link rel="icon" href="/icon.svg"><h1>Harbour walks</h1><p>Walk one, walk two, walk three.</p><a id="next" href="/two">Next</a> <a id="tab" target="_blank" href="/two">New tab</a> <a id="file" href="/file.txt" download>File</a><p style="margin-top:2000px">End</p>',
  '/two': () => '<title>Second page</title><h1>Second page</h1><input id="field"><button id="pop">Pop</button><script>pop.onclick=()=>{window.child=window.open("/pop","x","width=300,height=300")}; onmessage=(e)=>{document.title="Got "+e.data}</script>',
  '/pop': () => '<title>Pop</title><script>opener&&opener.postMessage("hello","*")</script>Pop',
  '/ask': () => '<title>Ask</title><button id="b">Where</button><script>b.onclick=()=>navigator.geolocation.getCurrentPosition(()=>{document.title="yes"},(e)=>{document.title="no "+e.code});</script>',
  '/selfpop': () => '<title>Self pop</title><script>setTimeout(()=>{window.open("/pop")},50)</script>',
  '/fake': () => '<title>bank.example</title>I am not a bank',
  // the names of a real advertising company; the test makes them lead to this small website
  '/news': (url) => `<title>News</title><h1>News</h1><img src="http://ad.doubleclick.net:${url.port}/adj/banner.png" id="ad"><img src="http://pictures.example:${url.port}/icon.svg" id="picture">`
}

export function site (more = {}) {
  const asked = []
  const server = http.createServer((request, answer) => {
    const url = new URL(request.url, `http://${request.headers.host}`)
    asked.push(url.hostname + url.pathname)
    if (url.pathname === '/icon.svg') { answer.writeHead(200, { 'content-type': 'image/svg+xml' }); answer.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 14L6 3l4 7 2-3 4 7z" fill="#1d7f74"/></svg>'); return }
    if (url.pathname === '/file.txt') { answer.writeHead(200, { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="walks.txt"' }); answer.end('three walks\n'); return }
    if (url.pathname === '/agent') { answer.writeHead(200, { 'content-type': 'text/html' }); answer.end(`<title>${request.headers['user-agent']}</title>`); return }
    if (more[url.pathname]) { answer.writeHead(200, { 'content-type': more[url.pathname].type }); answer.end(more[url.pathname].body); return }
    const page = PAGES[url.pathname]
    answer.writeHead(page ? 200 : 404, { 'content-type': 'text/html' })
    answer.end(page ? page(url) : '<title>Missing</title>')
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asked, at: `127.0.0.1:${server.address().port}` })))
}

/** A virtual screen. It picks its own free number, so tests can run next to each other. */
async function startScreen (size) {
  const screen = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', `${size}x24`, '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] })
  let number = ''
  screen.stdio[3].on('data', (d) => { number += d })
  await until('the screen', () => number.endsWith('\n'))
  return { screen, display: `:${number.trim()}` }
}

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })

/** Firefox's own door for tests. It is only open when the browser is started with -marionette. */
export async function talk (port) {
  const socket = await until('the browser', () => new Promise((resolve, reject) => { const s = net.connect(port, '127.0.0.1', () => resolve(s)); s.once('error', reject) }), 60000)
  const waiting = new Map()
  let got = Buffer.alloc(0)
  let last = 0
  socket.on('error', () => {})
  socket.on('close', () => { for (const [, reject] of waiting.values()) reject(new Error('The browser is gone')) })
  socket.on('data', (d) => {
    got = Buffer.concat([got, d])
    for (;;) {
      const colon = got.indexOf(':')
      const size = Number(got.subarray(0, colon))
      if (colon < 0 || got.length < colon + 1 + size) return
      const message = JSON.parse(got.subarray(colon + 1, colon + 1 + size))
      got = got.subarray(colon + 1 + size)
      if (!Array.isArray(message)) continue
      const [resolve, reject] = waiting.get(message[1]) ?? []
      waiting.delete(message[1])
      if (message[2]) reject?.(new Error(`${message[2].error}: ${message[2].message}`))
      else resolve?.(message[3])
    }
  })
  const say = (name, about = {}) => new Promise((resolve, reject) => {
    waiting.set(++last, [resolve, reject])
    const text = JSON.stringify([0, last, name, about])
    socket.write(`${Buffer.byteLength(text)}:${text}`)
  })
  await say('WebDriver:NewSession', { capabilities: {} })
  const inside = async (context, run, all) => {
    await say('Marionette:SetContext', { value: context })
    const { value } = await say('WebDriver:ExecuteAsyncScript', {
      script: `const done = arguments[arguments.length - 1]; (async () => (${run})(${context === 'chrome' ? 'Services.wm.getMostRecentWindow("navigator:browser"), ' : ''}...[...arguments].slice(0, -1)))().then((is) => done({ is }), (error) => done({ error: String(error) }))`,
      args: all,
      sandbox: context === 'chrome' ? 'system' : 'default',
      newSandbox: true
    })
    if (value.error) throw new Error(value.error)
    return value.is
  }
  return {
    /** Runs in the browser's own window, which is the first thing the function gets. */
    run: (run, ...all) => inside('chrome', run, all),
    /** Runs in the page of the tab that is in front. */
    async inPage (run, ...all) {
      const handle = await inside('chrome', (w) => ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs').NavigableManager.getIdForBrowser(w.gBrowser.selectedBrowser), [])
      await say('Marionette:SetContext', { value: 'content' })
      await say('WebDriver:SwitchToWindow', { handle, focus: false })
      return inside('content', run, all)
    },
    end: () => socket.destroy()
  }
}

const PROGRAM = path.join(ROOT, 'dist', 'linux', 'Odyssey', 'odyssey')

export async function open ({ folder, args = [], size = '1280x800', settings = {}, before } = {}) {
  folder ??= fs.mkdtempSync(path.join(os.tmpdir(), 'odyssey-'))
  const profile = path.join(folder, 'profile')
  const port = await freePort()
  fs.mkdirSync(profile, { recursive: true })
  const all = {
    'marionette.port': port,
    // without this, Firefox changes many settings for tests, and lets every pop-up through
    'remote.prefs.recommended': false,
    'browser.download.dir': folder,
    'browser.download.folderList': 2,
    'network.dns.localDomains': 'ad.doubleclick.net,pictures.example',
    // the test website has no https
    'dom.security.https_first': false,
    'app.update.disabledForTesting': true,
    ...(process.env.UNSIGNED && { 'xpinstall.signatures.required': false }),
    ...settings
  }
  fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(all).map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`).join(''))
  before?.(folder)
  const { screen, display } = await startScreen(size)
  const env = { ...process.env, DISPLAY: display, HOME: folder, XDG_CONFIG_HOME: path.join(folder, 'config') }
  const manager = spawn('openbox', { env, stdio: 'ignore' })
  const log = []
  const app = spawn(PROGRAM, ['-no-remote', '-marionette', '-remote-allow-system-access', '-profile', profile, ...args], { env })
  for (const s of [app.stdout, app.stderr]) s.on('data', (d) => log.push(String(d)))
  const ended = new Promise((resolve) => app.once('exit', resolve))
  let door
  const close = async () => {
    door?.end()
    app.kill()
    const slow = setTimeout(() => app.kill('SIGKILL'), 8000)
    await ended
    clearTimeout(slow)
    manager.kill()
    screen.kill()
  }
  try {
    door = await talk(port)
    const { run } = door
    await until('the window', () => run((w) => w.document.documentElement.getAttribute('odyssey-ready') === 'true'), 30000)
    const x = (...a) => execFileSync('xdotool', a, { env, encoding: 'utf8', timeout: 10000 })
    /** Text, place and state of the parts that match, in the line ("bar"), in the menu ("float"), on the homepage ("page"), or around a tab that shares the screen ("tab" and its name). */
    const parts = (where, selector) => run((w, where, selector) => [...(where.startsWith('tab ')
      ? w.document.getElementById(w.gBrowser.tabs.find((t) => t.label === where.slice(4)).linkedPanel).querySelector('.odyssey-frame')
      : w.document.getElementById(`odyssey-${where}`))?.shadowRoot.querySelectorAll(selector) ?? []].filter((e) => e.checkVisibility()).map((e) => {
      const r = e.getBoundingClientRect()
      return { text: e.innerText.replace(/\s+/g, ' ').trim(), label: e.getAttribute('aria-label'), x: w.mozInnerScreenX + r.x + r.width / 2, y: w.mozInnerScreenY + r.y + r.height / 2, on: e.getAttribute('aria-pressed') ?? e.getAttribute('aria-expanded'), off: !!e.disabled }
    }), where, selector)
    const press = (x1, y1, button = 1) => x('mousemove', Math.round(x1) - 1, Math.round(y1), 'mousemove', Math.round(x1), Math.round(y1), 'sleep', '0.05', 'click', button)
    const b = {
      ...door, folder, log, app, ended, close, parts, press,
      /** Holds the button down on the way, in small steps, as a hand does. */
      drag ([x1, y1], [x2, y2]) {
        const steps = Array.from({ length: 8 }, (_, i) => [x1 + (x2 - x1) * (i + 1) / 8, y1 + (y2 - y1) * (i + 1) / 8].map((n) => String(Math.round(n))))
        x('mousemove', Math.round(x1), Math.round(y1), 'sleep', '0.05', 'mousedown', 1, ...steps.flatMap((to) => ['sleep', '0.03', 'mousemove', ...to]), 'sleep', '0.05', 'mouseup', 1)
      },
      /** Real key presses, sent by the screen and not by the test, so the browser gets them as it would from a person. */
      keys: (...all) => x('key', '--delay', '30', ...all),
      /** Goes to a tab by its number: Ctrl and the number on Windows, Alt and the number on Linux. */
      nth: (n) => b.keys(`alt+${n}`),
      type: (text) => x('type', '--delay', '12', text),
      picture: (file) => execFileSync('import', ['-display', display, '-window', 'root', file]),
      /** Clicks a part of the line or the menu, named by its text, its label or a selector. */
      async click (where, name, selector = 'button') {
        const part = await until(`"${name}" in the ${where}`, async () => (await parts(where, selector)).find((p) => p.text === name || p.label === name || p.text.startsWith(`${name} `)))
        press(part.x, part.y)
      },
      async clickInPage (selector) {
        const place = await door.inPage((selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, selector)
        const [left, top] = await run((w) => { const r = w.gBrowser.selectedBrowser.getBoundingClientRect(); return [w.mozInnerScreenX + r.x, w.mozInnerScreenY + r.y] })
        press(left + place[0], top + place[1])
      },
      async go (text) {
        if (!(await parts('float', '.panel .find input')).length) b.keys('ctrl+l')
        await until('the address field', async () => run((w) => ['float', 'page'].some((where) => w.document.getElementById(`odyssey-${where}`).shadowRoot.activeElement?.localName === 'input')))
        b.keys('ctrl+a')
        b.type(text)
        b.keys('Return')
      },
      title: async () => (await parts('bar', '.name .title'))[0]?.text,
      site: async () => (await parts('bar', '.name .site'))[0]?.text,
      titled: (text) => until(`the title "${text}"`, async () => (await b.title()) === text || Promise.reject(new Error(await b.title()))),
      tabs: (n) => until(`${n} tabs`, async () => (await parts('bar', '#tabs'))[0].text === (n === 1 ? '1 tab' : `${n} tabs`))
    }
    return b
  } catch (error) { await close(); error.message += `\n${log.join('').slice(-1500)}`; throw error }
}
