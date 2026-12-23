// Starts the Odyssey that build.mjs made, with a set of saved data of its own.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { ROOT } from './build.mjs'

const windows = process.platform === 'win32'
const program = path.join(ROOT, 'dist', windows ? 'win' : 'linux', 'Odyssey', windows ? 'Odyssey.exe' : 'odyssey')
spawn(program, ['-no-remote', '-profile', path.join(ROOT, '.cache', 'profile'), ...process.argv.slice(2)], { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 0))
