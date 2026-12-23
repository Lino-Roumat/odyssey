import assert from 'node:assert/strict'
import test from 'node:test'
import { pretty, searchUrl, site, suggest, toAddress } from '../../src/browser/address.mjs'

test('text that names a website becomes an address', () => {
  const cases = {
    'clouds.example': 'https://clouds.example/',
    ' clouds.example/how-to ': 'https://clouds.example/how-to',
    'http://clouds.example/a': 'http://clouds.example/a',
    'HTTPS://Clouds.Example': 'https://clouds.example/',
    'localhost:3000/x': 'http://localhost:3000/x',
    '192.168.1.1': 'http://192.168.1.1/',
    '[::1]:8080': 'http://[::1]:8080/',
    'münchen.de': 'https://xn--mnchen-3ya.de/',
    'example.com:8443/a?b=c#d': 'https://example.com:8443/a?b=c#d'
  }
  for (const [typed, url] of Object.entries(cases)) assert.equal(toAddress(typed)?.url, url, typed)
})

test('everything else is a search', () => {
  for (const typed of ['', 'walks', 'what is 3.14', '3.14', 'who? me', 'name@mail.example', 'javascript:alert(1)', 'data:text/html,x', 'chrome://browser/content/browser.xhtml', 'about:', 'a..b', '.com', 'https://']) assert.equal(toAddress(typed), null, typed)
})

test('the browser\'s own pages and files on this computer can be typed', () => {
  for (const typed of ['about:config', 'file:///home/me/walks.html', 'view-source:https://clouds.example/']) assert.equal(toAddress(typed)?.url, typed)
})

test('http is only tried after https when https was a guess', () => {
  assert.equal(toAddress('clouds.example').guessed, true)
  assert.equal(toAddress('https://clouds.example').guessed, false)
  assert.equal(toAddress('localhost').guessed, false)
})

test('a search is safe inside an address', () => {
  assert.equal(searchUrl('a&b=c #d', 'duckduckgo'), 'https://duckduckgo.com/?q=a%26b%3Dc%20%23d')
  assert.match(searchUrl('x', 'unknown'), /google/)
})

test('the site name comes from the address, and look-alike letters show as they are', () => {
  assert.equal(site('https://www.clouds.example/a'), 'clouds.example')
  assert.equal(site('https://bank.example@evil.example/'), 'evil.example')
  assert.equal(site('https://аpple.com/'), 'xn--pple-43d.com')
  assert.equal(site('about:blank'), '')
})

test('an address is shown short, but http stays visible', () => {
  assert.equal(pretty('https://clouds.example/'), 'clouds.example')
  assert.equal(pretty('https://clouds.example/a/'), 'clouds.example/a/')
  assert.equal(pretty('http://clouds.example/'), 'http://clouds.example')
})

test('the first suggestion is what Enter does, then tabs, bookmarks and history', () => {
  const now = Date.now()
  const rows = suggest({
    text: 'walks',
    now,
    tabs: [{ id: 4, title: 'Walks along the coast', url: 'https://walks.example/' }],
    bookmarks: [{ title: 'Short walks', url: 'https://walks.example/short' }],
    history: [
      { title: 'Old walks', url: 'https://old.example/walks', visits: 1, last: now - 9e9 },
      { title: 'Walks with a view', url: 'https://walks.example/view', visits: 3, last: now },
      { title: 'Short walks', url: 'https://walks.example/short', visits: 9, last: now },
      { title: 'Bread', url: 'https://bread.example/', visits: 50, last: now }
    ]
  })
  assert.deepEqual(rows.map((r) => [r.kind, r.title]), [['search', 'walks'], ['tab', 'Walks along the coast'], ['bookmark', 'Short walks'], ['history', 'Walks with a view'], ['history', 'Old walks']])
  assert.equal(suggest({ text: 'walks.example' })[0].kind, 'go')
  assert.deepEqual(suggest({ text: '  ' }), [])
})
