'use strict'
// Sentences the browser says when something needs an answer or went wrong.

/** Chromium's error number, as a title and one line on what to do. */
function problem (code) {
  if (code === 'gone') return { title: 'This page stopped working', text: 'Load it again to go on.' }
  if (code === -106 || code === -21) return { title: 'You are not connected', text: 'Check your internet connection, then try again.' }
  if (code === -105 || code === -137) return { title: 'This website was not found', text: 'Check the address for a typing mistake.' }
  if (code <= -200 && code > -300) return { title: 'This website could not prove who it is', text: 'Someone may be pretending to be this website, so the page was not opened.' }
  if (code === -7 || code === -118) return { title: 'This website took too long', text: 'It may be busy. Try again in a moment.' }
  if (code === -310) return { title: 'This page keeps sending you in circles', text: 'Clearing website data in Settings may help.' }
  return { title: 'This page could not be opened', text: 'The website did not answer. Try again in a moment.' }
}

const APPS = new Set(['mailto', 'tel', 'sms', 'webcal', 'zoommtg', 'msteams', 'slack', 'spotify', 'discord', 'steam', 'tg', 'whatsapp', 'vscode'])
const FREE = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'mediaKeySystem', 'screen-wake-lock', 'persistent-storage', 'background-sync'])

/** What a website asks for: 'yes' without asking, 'no' without asking, or the question. */
function permission (name, details, from) {
  if (FREE.has(name)) return 'yes'
  if (name === 'geolocation' || name === 'geolocation-approximate') return { title: `Let ${from} see where you are?`, text: 'It learns where this computer is.' }
  if (name === 'notifications') return { title: `Let ${from} send you notifications?`, text: 'They appear in the corner of your screen.' }
  if (name === 'clipboard-read') return { title: `Let ${from} read what you copied?`, text: 'It sees the text or picture that you copied last.' }
  if (name === 'local-network' || name === 'local-network-access') return { title: `Let ${from} reach devices near you?`, text: 'It can find printers and other devices on your network.' }
  if (name === 'media') {
    const kinds = details.mediaTypes ?? []
    const what = kinds.includes('video') ? (kinds.includes('audio') ? 'camera and microphone' : 'camera') : kinds.includes('audio') ? 'microphone' : null
    return what ? { title: `Let ${from} use your ${what}?`, text: 'It can use it for as long as the page is open.' } : 'no'
  }
  if (name === 'openExternal') {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(details.externalURL ?? '')?.[1].toLowerCase()
    return APPS.has(scheme) ? { title: `Let ${from} open another app?`, text: `The link starts with “${scheme}:”, and your computer picks the app.` } : 'no'
  }
  return 'no'
}

module.exports = { problem, permission }
