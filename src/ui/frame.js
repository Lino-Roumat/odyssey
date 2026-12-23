'use strict'
// The line at the top, and what stands in for a website when there is none.
const bar = document.getElementById('bar')
const nothing = document.getElementById('nothing')
let last = ''

// The end of a long name says whose website it is, so the start is what goes.
const short = (site) => (site.length > 42 ? `…${site.slice(-41)}` : site)

function draw (s) {
  // the window is told often; only a real change is drawn, so a button is never replaced under the mouse
  const now = JSON.stringify(s)
  if (now === last) return
  last = now
  const held = document.activeElement?.getAttribute('aria-label')
  const tabs = s.count === 1 ? '1 tab' : `${s.count} tabs`
  const title = s.error ? s.error.title : s.title || 'New tab'
  bar.replaceChildren(
    h('div', { class: 'side-of-bar' },
      iconButton('left', 'Back', () => send('back'), { size: 18, disabled: !s.canBack }),
      iconButton('right', 'Forward', () => send('forward'), { size: 18, disabled: !s.canForward }),
      s.loading ? iconButton('close', 'Stop loading', () => send('stop')) : iconButton('redo', 'Reload', () => send('reload'), { disabled: s.empty })),
    h('button', { class: 'name', 'aria-label': `${title}, ${s.site || 'no website'}. Address and tabs`, 'aria-expanded': String(s.panelOpen), onclick: () => send('togglePanel') },
      s.empty && !s.loading ? null : picture(s.icon, s.loading),
      h('span', { class: 'cut title' }, title),
      s.site && s.site !== title ? h('span', { class: 'site' }, short(s.site)) : null,
      s.secure ? null : h('span', { class: 'site' }, 'Not secure'),
      icon('down')),
    h('div', { class: 'side-of-bar end' },
      s.private ? h('span', { class: 'word' }, icon('private'), 'Private') : null,
      s.downloads.active || s.downloads.unseen
        ? h('button', { class: 'name count', 'aria-label': 'Downloads', onclick: () => send('togglePanel', 'downloads') }, s.downloads.active ? h('span', { class: 'busy' }) : icon('save'), s.downloads.active ? 'Downloading' : 'Downloaded')
        : null,
      h('button', { class: 'name count', 'aria-label': `${tabs}. Address and tabs`, onclick: () => send('togglePanel') }, s.othersLoading ? h('span', { class: 'busy', title: 'A tab is loading' }) : null, tabs),
      h('div', { class: 'window' },
        iconButton('minimize', 'Minimize', () => send('minimize')),
        s.maximized ? iconButton('restore', 'Make smaller', () => send('maximize')) : iconButton('maximize', 'Maximize', () => send('maximize')),
        iconButton('close', 'Close the window', () => send('close')))))
  if (held) bar.querySelector(`[aria-label="${CSS.escape(held)}"]`)?.focus()

  if (s.error) {
    nothing.replaceChildren(h('h1', {}, s.error.title), h('p', {}, s.error.text), h('button', { class: 'button main', onclick: () => send('reload') }, 'Try again'))
  } else if (s.empty) {
    nothing.replaceChildren(h('p', {}, s.private ? 'Pages you open here are not kept in your history.' : 'The website you open will appear here.'))
  } else nothing.replaceChildren()
}

window.odyssey.onState(draw)
// A press anywhere else in the window closes the menu, as menus do.
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.name')) send('closePanel') })
