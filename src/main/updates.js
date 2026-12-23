'use strict'
// Looks for a newer version of the browser, gets it and puts it in place. Nothing happens until someone asks for it.

class Updates {
  /** `updater` is null when the browser was started from its source: there is no installed program to replace then. */
  constructor ({ version, updater, changed }) {
    this.version = version
    this.updater = updater
    this.changed = changed
    this.now = { step: updater ? 'idle' : 'off' }
    if (!updater) return
    updater.logger = null
    updater.on('update-not-available', () => this.to('newest'))
    updater.on('update-available', ({ version }) => this.to('getting', { next: version, percent: 0 }))
    updater.on('download-progress', ({ percent }) => this.to('getting', { next: this.now.next, percent: Math.floor(percent) }))
    updater.on('update-downloaded', ({ version }) => this.to('ready', { next: version }))
    updater.on('error', () => this.to('failed'))
  }

  to (step, about = {}) {
    this.now = { step, ...about }
    this.changed()
  }

  state () { return { version: this.version, ...this.now } }

  /** A newer version is downloaded as soon as it is found. */
  look () {
    if (!['idle', 'newest', 'failed'].includes(this.now.step)) return
    this.to('looking')
    // what goes wrong also arrives as an 'error' event
    this.updater.checkForUpdates().then((found) => found?.downloadPromise).catch(() => {})
  }

  /** Closes the browser, installs the version that is ready, and opens the browser again. */
  install () { if (this.now.step === 'ready') this.updater.quitAndInstall() }
}

module.exports = { Updates }
