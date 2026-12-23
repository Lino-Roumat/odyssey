'use strict'
const fs = require('node:fs')
const path = require('node:path')

/** A free name in the folder: "a.pdf", then "a (1).pdf". */
function freePath (folder, name, exists = fs.existsSync) {
  const { name: stem, ext } = path.parse(path.basename(name) || 'download')
  for (let n = 0; ; n++) {
    const full = path.join(folder, n ? `${stem} (${n})${ext}` : `${stem}${ext}`)
    if (!exists(full)) return full
  }
}

class Downloads {
  constructor (folder, changed) {
    this.folder = folder
    this.changed = changed
    this.items = []
    this.unseen = false
  }

  watch (session) {
    session.on('will-download', (event, item) => {
      const taken = new Set(this.items.filter((x) => x.state === 'progressing').map((x) => x.path))
      const file = freePath(this.folder(), item.getFilename(), (f) => taken.has(f) || fs.existsSync(f))
      item.setSavePath(file)
      const entry = { id: String(Date.now()) + this.items.length, name: path.basename(file), path: file, state: 'progressing', received: 0, total: item.getTotalBytes(), item }
      this.items.unshift(entry)
      this.unseen = true
      item.on('updated', (e, state) => {
        entry.received = item.getReceivedBytes()
        entry.total = item.getTotalBytes()
        entry.state = state // 'progressing' or 'interrupted'
        this.changed()
      })
      item.once('done', (e, state) => {
        entry.received = item.getReceivedBytes()
        entry.state = state
        entry.item = null
        this.changed()
      })
      this.changed()
    })
  }

  get active () { return this.items.some((x) => x.state === 'progressing') }
  find (id) { return this.items.find((x) => x.id === id) }
  cancel (id) { this.find(id)?.item?.cancel() }
  list () { return this.items.map(({ id, name, state, received, total }) => ({ id, name, state, received, total })) }
}

module.exports = { Downloads, freePath }
