'use strict'
// The only door between the browser's own two pages and the program. Websites never get it.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('odyssey', {
  do: (name, value) => ipcRenderer.invoke('ui', name, value),
  onState: (draw) => { ipcRenderer.on('state', (event, state) => draw(state)) }
})
