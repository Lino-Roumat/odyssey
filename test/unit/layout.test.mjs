import assert from 'node:assert/strict'
import test from 'node:test'
import { cornerStyle, lines, nearest, places, pull, readCorner, share } from '../../src/browser/layout.mjs'

/** Works out "calc(100% - 40%)" and "calc(40% + 5px)" for an area of this size. */
const pixels = (text, size) => [...text.matchAll(/(^|[-+] |\()([\d.]+)(px|%)/g)].reduce((sum, [, sign, n, unit]) => sum + (sign === '- ' ? -1 : 1) * (unit === '%' ? n / 100 * size : +n), 0)
const boxes = (count, cut, [width, height]) => places(count, cut).map((p) => {
  const [left, top] = [pixels(p.left, width), pixels(p.top, height)]
  return [left, top, width - pixels(p.right, width) - left, height - pixels(p.bottom, height) - top].map(Math.round)
})

test('two tabs are next to each other, three are one large and two small, four are a square', () => {
  const size = [1005, 605]
  assert.deepEqual(boxes(1, {}, size), [[0, 0, 1005, 605]])
  assert.deepEqual(boxes(2, { x: 0.4 }, size), [[0, 0, 402, 605], [407, 0, 598, 605]])
  assert.deepEqual(boxes(3, { x: 0.4, y: 0.2 }, size), [[0, 0, 402, 605], [407, 0, 598, 121], [407, 126, 598, 479]])
  assert.deepEqual(boxes(4, { x: 0.4, y: 0.2 }, size), [[0, 0, 402, 121], [407, 0, 598, 121], [0, 126, 402, 479], [407, 126, 598, 479]])
})

test('there is a line between tabs, and it starts where they do', () => {
  assert.deepEqual(lines(1).map((l) => l.way), [])
  assert.deepEqual(lines(2).map((l) => l.way), ['x'])
  assert.deepEqual(lines(3, { x: 0.4 }).map((l) => [l.way, l.left]), [['x', '40%'], ['y', 'calc(40% + 5px)']])
  assert.deepEqual(lines(4).map((l) => [l.way, l.left]), [['x', '50%'], ['y', '0px']])
})

test('no tab can be made too small to find again', () => {
  assert.deepEqual([0, 0.3, 1, NaN, undefined].map(share), [0.15, 0.3, 0.85, 0.5, 0.5])
})

test('what was kept about the corner is read, and nonsense is not', () => {
  assert.deepEqual(readCorner('{"corner":"tl","w":500,"h":320}'), { corner: 'tl', w: 500, h: 320 })
  for (const text of ['', 'x', 'null', '[]', '{"corner":"up","w":"9"}']) assert.deepEqual(readCorner(text), { corner: 'br', w: 400, h: 300 })
  assert.deepEqual(readCorner('{"w":1,"h":1}'), { corner: 'br', w: 240, h: 170 })
})

test('it goes to the nearest corner, and grows from its inner side', () => {
  assert.deepEqual([[10, 10], [900, 10], [10, 700], [900, 700]].map(([x, y]) => nearest(x, y, 1000, 800)), ['tl', 'tr', 'bl', 'br'])
  assert.deepEqual(pull({ corner: 'br', w: 400, h: 300 }, -50, -20, 1000, 800), { corner: 'br', w: 450, h: 320 })
  assert.deepEqual(pull({ corner: 'tl', w: 400, h: 300 }, -50, 20, 1000, 800), { corner: 'tl', w: 350, h: 320 })
  assert.deepEqual(pull({ corner: 'tl', w: 400, h: 300 }, 5000, -5000, 1000, 800), { corner: 'tl', w: 968, h: 170 })
  assert.deepEqual(cornerStyle({ corner: 'tl', w: 400, h: 300 }).right, 'auto')
})
