// The line at the top, and what stands in for a website when there is none.
import { h, icon, iconButton, picture } from './parts.mjs'

// The end of a long name says whose website it is, so the start is what goes.
const short = (site) => (site.length > 42 ? `…${site.slice(-41)}` : site)

export function makeBar (root, nothing, send) {
  const bar = h('header', { class: 'bar' })
  root.append(bar)
  let last = ''

  return (s) => {
    // the window is told often; only a real change is drawn, so a button is never replaced under the mouse
    const now = JSON.stringify(s)
    if (now === last) return
    last = now
    const held = root.activeElement?.getAttribute('aria-label')
    const tabs = s.count === 1 ? '1 tab' : `${s.count} tabs`
    const title = s.title || 'New tab'
    bar.replaceChildren(
      h('div', { class: 'side-of-bar' },
        iconButton('left', 'Back', () => send('back'), { size: 18, disabled: !s.canBack }),
        iconButton('right', 'Forward', () => send('forward'), { size: 18, disabled: !s.canForward }),
        s.loading ? iconButton('close', 'Stop loading', () => send('stop')) : iconButton('redo', 'Reload', () => send('reload'), { disabled: s.empty })),
      h('button', { class: 'name', id: 'name', 'aria-label': `${title}, ${s.site || 'no website'}. Address and tabs`, 'aria-expanded': String(s.panelOpen), onclick: () => send('togglePanel') },
        s.empty && !s.loading ? null : picture(s.icon, s.loading),
        h('span', { class: 'cut title' }, title),
        s.site && s.site !== title ? h('span', { class: 'site' }, short(s.site)) : null,
        s.secure ? null : h('span', { class: 'site' }, 'Not secure'),
        icon('down')),
      h('div', { class: 'side-of-bar end' },
        s.using ? h('button', { class: 'name count', onclick: () => send('sitePermissions') }, h('span', { class: 'busy' }), s.using) : null,
        s.private ? h('span', { class: 'word' }, icon('private'), 'Private') : null,
        s.downloads.active || s.downloads.unseen
          ? h('button', { class: 'name count', 'aria-label': 'Downloads', onclick: () => send('togglePanel', 'downloads') }, s.downloads.active ? h('span', { class: 'busy' }) : icon('save'), s.downloads.active ? 'Downloading' : 'Downloaded')
          : null,
        h('button', { class: 'name count', id: 'tabs', 'aria-label': `${tabs}. Address and tabs`, onclick: () => send('togglePanel') }, s.othersLoading ? h('span', { class: 'busy', title: 'A tab is loading' }) : null, tabs),
        h('div', { class: 'window' },
          iconButton('minimize', 'Minimize', () => send('minimize')),
          s.maximized ? iconButton('restore', 'Make smaller', () => send('maximize')) : iconButton('maximize', 'Maximize', () => send('maximize')),
          iconButton('close', 'Close the window', () => send('close')))))
    if (held) bar.querySelector(`[aria-label="${CSS.escape(held)}"]`)?.focus()

    nothing.hidden = !s.empty
    nothing.replaceChildren(h('p', {}, s.private ? 'Pages you open here are not kept in your history.' : 'The website you open will appear here.'))
  }
}
