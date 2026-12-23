import assert from 'node:assert/strict'
import test from 'node:test'
import { homeSites } from '../../src/browser/sites.mjs'

const page = (url, about = {}) => ({ url, title: '', visits: 5, rank: 100, added: 0, ...about })
const urls = (sites) => sites.map((x) => x.url)

test('pages with a star come first and keep their places, then the websites visited most', () => {
  const sites = homeSites({
    bookmarks: [page('https://used.example/', { added: 2, title: 'Used' }), page('https://old.example/', { added: 1, title: 'Old' })],
    history: [page('https://some.example/', { rank: 10 }), page('https://often.example/', { rank: 90 }), page('https://used.example/', { rank: 80 })]
  })
  assert.deepEqual(urls(sites), ['https://old.example/', 'https://used.example/', 'https://often.example/', 'https://some.example/'])
  assert.deepEqual(sites[0], { url: 'https://old.example/', title: 'Old', site: 'old.example', starred: true })
  assert.deepEqual(sites[2], { url: 'https://often.example/', title: 'often.example', site: 'often.example', starred: false })
})

test('a website is there once, and opens at its front page', () => {
  const many = [page('https://www.films.example/watch?v=1', { rank: 60 }), page('https://films.example/new', { rank: 50 }), page('https://films.example/', { rank: 5, title: 'Films' })]
  assert.deepEqual(homeSites({ history: [page('https://post.example/in', { rank: 70 }), ...many] }).map((x) => [x.title, x.url]), [['Films', 'https://films.example/'], ['post.example/in', 'https://post.example/in']])
  assert.deepEqual(urls(homeSites({ history: many.slice(0, 2) })), ['https://films.example/new'])
  assert.deepEqual(urls(homeSites({ history: many.slice(0, 1) })), ['https://www.films.example/watch?v=1'])
})

test('searches, hidden websites, single visits and other addresses stay away', () => {
  const history = [page('https://www.google.com/search?q=boats'), page('https://hidden.example/'), page('https://once.example/', { visits: 1 }), page('about:config'), page('https://stays.example/')]
  assert.deepEqual(urls(homeSites({ history, hidden: ['hidden.example'], bookmarks: [page('javascript:alert(1)')] })), ['https://stays.example/'])
  // someone who puts a star on a hidden website wants it back
  assert.deepEqual(urls(homeSites({ history, hidden: ['hidden.example', 'stays.example'], bookmarks: [page('https://hidden.example/')] })), ['https://hidden.example/'])
})

test('there are never more than fit', () => {
  const some = (name, n) => Array.from({ length: n }, (_, i) => page(`https://${name}${i}.example/`, { added: i }))
  assert.equal(homeSites({ bookmarks: some('a', 3), history: some('b', 20) }).length, 8)
  assert.deepEqual(urls(homeSites({ bookmarks: some('a', 20).reverse(), history: some('b', 20) })), some('a', 20).slice(12).map((x) => x.url))
})
