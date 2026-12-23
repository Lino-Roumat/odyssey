// Makes the Windows installer from dist/win/Odyssey, and the small file that tells installed browsers about it. Needs NSIS (makensis).
// node scripts/installer.mjs   ->   dist/Odyssey-Setup-<version>.exe and dist/latest.yml
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DIST, ROOT, version } from './build.mjs'

const files = path.join(DIST, 'win', 'Odyssey')
const name = `Odyssey-Setup-${version}.exe`
const out = path.join(DIST, name)
const size = fs.readdirSync(files, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).reduce((sum, f) => sum + fs.statSync(path.join(f.parentPath, f.name)).size, 0)

const about = { VERSION: version, FILES: files, OUT: out, ICON: path.join(ROOT, 'src', 'icon.ico'), SIZE: Math.round(size / 1024), ...(process.env.ODYSSEY_VERSION && { QUICK: 1 }) }
execFileSync('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', ...Object.entries(about).map(([key, value]) => `-D${key}=${value}`), path.join(ROOT, 'installer', 'odyssey.nsi')], { stdio: 'inherit' })

const bytes = fs.readFileSync(out)
const sha512 = createHash('sha512').update(bytes).digest('base64')
fs.writeFileSync(path.join(DIST, 'latest.yml'), `version: ${version}
files:
  - url: ${name}
    sha512: ${sha512}
    size: ${bytes.length}
path: ${name}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`)
console.log(`${name} is in ${path.relative(ROOT, DIST)} (${Math.round(bytes.length / 1e6)} MB)`)
