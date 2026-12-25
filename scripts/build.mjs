// Makes Odyssey: takes the files of Mozilla's own Firefox (long-term version), puts Odyssey's window and names in them, and adds the ad blocker.
// node scripts/build.mjs [win|linux]   ->   dist/win/Odyssey or dist/linux/Odyssey
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'
import { dress, swapText } from './exe.mjs'
import { pack, readZip, unpack, writeZip } from './zip.mjs'

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (...parts) => path.join(ROOT, ...parts)
const engine = JSON.parse(fs.readFileSync(at('engine', 'engine.json')))
/** The update test makes one more build, with a high number and in a folder of its own. */
export const version = process.env.ODYSSEY_VERSION ?? JSON.parse(fs.readFileSync(at('package.json'))).version
export const DIST = process.env.ODYSSEY_VERSION ? at('dist', version) : at('dist')

/** What Firefox brings that Odyssey does not use: its own updater, its installer and uninstaller, its reports to Mozilla. */
const LEFT_OUT = [
  'updater', 'updater.exe', 'updater.ini', 'update-settings.ini', 'maintenanceservice.exe', 'maintenanceservice_installer.exe', 'precomplete', 'removed-files',
  'default-browser-agent.exe', 'pingsender', 'pingsender.exe', 'crashreporter', 'crashreporter.exe', 'desktop-launcher', 'private_browsing.exe',
  'private_browsing.VisualElementsManifest.xml', 'firefox.VisualElementsManifest.xml', 'browser/VisualElements', 'browser/confused_fox.pdf', 'uninstall', 'install.log', 'installation_telemetry.json', 'icons', 'application.ini', 'distribution'
]

async function download ({ url, sha256 }) {
  const file = at('.cache', `${sha256.slice(0, 16)}-${path.basename(new URL(url).pathname)}`)
  const right = (bytes) => createHash('sha256').update(bytes).digest('hex') === sha256
  if (fs.existsSync(file) && right(fs.readFileSync(file))) return file
  console.log(`Downloading ${url}`)
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`)
  const bytes = Buffer.from(await answer.arrayBuffer())
  if (!right(bytes)) throw new Error(`${url} is not the file that was expected. Its sha256 is ${createHash('sha256').update(bytes).digest('hex')}`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, bytes)
  return file
}

/** The program's files, straight from Mozilla's own build. */
async function engineFiles (platform) {
  const file = await download(engine[platform])
  const folder = at('.cache', `engine-${platform}-${engine[platform].sha256.slice(0, 16)}`)
  if (!fs.existsSync(folder)) {
    const inner = [...readZip(fs.readFileSync(file))].find(([name]) => /^pkg-.*\.tar\.zst$/.test(name))
    const tar = `${folder}.tar`
    fs.writeFileSync(tar, zstdDecompressSync(unpack(inner[1])))
    fs.mkdirSync(`${folder}.part`, { recursive: true })
    execFileSync('tar', ['-xf', path.basename(tar), '-C', path.basename(`${folder}.part`)], { cwd: path.dirname(folder) })
    fs.rmSync(tar)
    fs.renameSync(`${folder}.part`, folder)
  }
  return path.join(folder, ...engine[platform].folder.split('/'))
}

function edit (files, name, change) {
  const file = files.get(name)
  if (!file) throw new Error(`Firefox no longer has ${name}`)
  const before = unpack(file).toString('utf8')
  const after = change(before)
  if (after === before) throw new Error(`Nothing changed in ${name}`)
  files.set(name, pack(after))
}

function before (text, mark, added) {
  if (text.split(mark).length !== 2) throw new Error(`"${mark}" must be there exactly once`)
  return text.replace(mark, () => added + mark)
}

function* walk (folder, inside = '') {
  for (const entry of fs.readdirSync(path.join(folder, inside), { withFileTypes: true })) {
    const name = inside ? `${inside}/${entry.name}` : entry.name
    if (entry.isDirectory()) yield * walk(folder, name)
    else yield name
  }
}

/** Puts Odyssey's own window and names in Firefox's archive. */
function dressArchive (bytes) {
  const files = readZip(bytes)
  for (const name of walk(at('src', 'browser'))) files.set(`chrome/odyssey/content/${name}`, pack(fs.readFileSync(at('src', 'browser', name))))
  files.set('chrome/odyssey/content/version.json', pack(JSON.stringify({ version, engine: engine.version, source: engine.source })))
  edit(files, 'chrome/chrome.manifest', (text) => `${text.trimEnd()}\ncontent odyssey odyssey/content/\n`)
  edit(files, 'components/components.manifest', (text) => `${text.trimEnd()}\ncategory browser-before-ui-startup chrome://odyssey/content/Odyssey.sys.mjs Odyssey.start\n`)
  edit(files, 'chrome/browser/content/browser/browser.xhtml', (text) => {
    text = before(text, '</head>\n<html:body', '  <link rel="stylesheet" href="chrome://odyssey/content/window.css" />\n  <script type="module" src="chrome://odyssey/content/window.mjs"></script>\n')
    text = before(text, '<toolbox id="navigator-toolbox"', '<html:div id="odyssey-bar"></html:div>\n')
    text = before(text, '</tabbox>', '  <html:div id="odyssey-page"></html:div>\n  ')
    return before(text, '<html:div id="fullscreen-warning"', '<html:div id="odyssey-float"></html:div>\n')
  })
  // settings for parts of Firefox that Odyssey does not have
  const without = ['defaultBrowser', 'defaultBrowserHome', 'defaultBrowserSync', 'account', 'accountDisabled', 'sync', 'browserLayout', 'browserTheme', 'relatedSettings', 'home', 'updates']
  edit(files, 'chrome/browser/skin/classic/browser/preferences/preferences.css', (text) => `${text.trimEnd()}\n\n${without.map((id) => `setting-group[groupid="${id}"]`).join(', ')} { display: none !important; }\n`)
  edit(files, 'defaults/preferences/firefox.js', (text) => `${text.trimEnd()}\n\n${fs.readFileSync(at('src', 'prefs.js'), 'utf8')}`)
  // drawings of Mozilla's fox and its other marks
  for (const name of files.keys()) if (/(^|[/_-])(firefox|foxy?|kit)([_-][^/]*)?\.svg$/.test(name)) files.set(name, pack('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'))
  for (const name of walk(at('src', 'brand'))) {
    if (!files.has(name)) throw new Error(`Firefox no longer has ${name}`)
    files.set(name, pack(fs.readFileSync(at('src', 'brand', name))))
  }
  return writeZip(files)
}

export async function build (platform) {
  const from = await engineFiles(platform)
  const to = path.join(DIST, platform, 'Odyssey')
  fs.rmSync(to, { recursive: true, force: true })
  fs.cpSync(from, to, { recursive: true })
  for (const name of LEFT_OUT) fs.rmSync(path.join(to, name), { recursive: true, force: true })

  const archive = path.join(to, 'browser', 'omni.ja')
  const dressed = dressArchive(fs.readFileSync(archive))
  fs.writeFileSync(archive, dressed)
  // Firefox keeps a prepared copy of its window, and makes a new one when this number changes
  const buildId = `20${createHash('sha256').update(dressed).digest().readBigUInt64BE().toString().padStart(12, '0').slice(0, 12)}`

  // The person's data goes in a folder of Odyssey's own. The engine keeps its name, because websites and extensions ask for it.
  if (platform === 'win') {
    const program = fs.readFileSync(path.join(to, 'firefox.exe'))
    swapText(program, 'Mozilla', 'Odyssey')
    swapText(program, 'firefox-esr', 'odyssey-app')
    const id = program.indexOf(engine.buildId, 0, 'latin1')
    if (id < 0 || program.indexOf(engine.buildId, id + 1, 'latin1') >= 0) throw new Error('The build number must be in the program exactly once')
    program.write(buildId, id, 'latin1')
    const icon = fs.readFileSync(at('src', 'icon.ico'))
    const words = (what, file) => ({ CompanyName: 'Odyssey', ProductName: 'Odyssey', FileDescription: what, InternalName: 'odyssey', OriginalFilename: file })
    fs.writeFileSync(path.join(to, 'Odyssey.exe'), dress(program, { icon, version, words: words('Odyssey', 'Odyssey.exe') }))
    fs.rmSync(path.join(to, 'firefox.exe'))
    fs.rmSync(path.join(to, 'firefox.exe.sig'))
  } else {
    const icons = path.join(to, 'browser', 'chrome', 'icons', 'default')
    for (const name of fs.readdirSync(icons)) fs.copyFileSync(at('src', 'brand', 'chrome', 'browser', 'content', 'branding', name.replace('default', 'icon')), path.join(icons, name))
    const about = fs.readFileSync(path.join(from, 'application.ini'), 'utf8')
      .replace(/^Vendor=.*/m, 'Vendor=Odyssey').replace(/^RemotingName=.*/m, 'RemotingName=odyssey')
      .replace(/^BuildID=.*/m, `BuildID=${buildId}`).replace(/^Enabled=1/m, 'Enabled=0')
    fs.writeFileSync(path.join(to, 'browser', 'application.ini'), about)
    fs.writeFileSync(path.join(to, 'odyssey'), '#!/bin/sh\nhere="$(dirname "$(readlink -f "$0")")"\nexec "$here/firefox" -app "$here/browser/application.ini" "$@"\n', { mode: 0o755 })
  }

  if (engine.adblocker) {
    const extension = path.join(to, 'distribution', 'extensions', `${engine.adblocker.id}.xpi`)
    fs.mkdirSync(path.dirname(extension), { recursive: true })
    fs.copyFileSync(await download(engine.adblocker), extension)
  }
  fs.copyFileSync(at('NOTICE.md'), path.join(to, 'NOTICE.md'))
  console.log(`Odyssey ${version} (${platform}) is in ${path.relative(ROOT, to)}`)
  return to
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build(process.argv[2] ?? (process.platform === 'win32' ? 'win' : 'linux'))
