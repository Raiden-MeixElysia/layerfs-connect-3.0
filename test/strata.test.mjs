import assert from 'node:assert/strict'
import test from 'node:test'

import { carryIndex, columnOf, indexAt, NAME_ROW, placeAt, platesFor, strataOf, timelineOf } from '../src/renderer/src/data/strata.ts'

const commit = (id, branch, at, files = 1) => ({ id, branch, message: `m-${id}`, at, changes: Array.from({ length: files }, (_, i) => ({ path: `f${i}`, kind: 'modified' })) })
const layer = (id, at) => ({ id, message: `m-${id}`, at, changes: [] })

/** main: L1(10) L2(30) L3(60); login forks at L2: a(40) b(50); device forks at login's a: c(55). */
function tree() {
  const commits = { login: [commit('b', 'login', 50, 3), commit('a', 'login', 40)], device: [commit('c', 'device', 55)] }
  return {
    layers: [layer('L3', 60), layer('L2', 30), layer('L1', 10)],
    branches: new Map([
      ['main', { name: 'main', commits: [] }],
      ['login', { name: 'login', parent: 'main', forkedFrom: { kind: 'layer', id: 'L2' }, commits: commits.login }],
      ['device', { name: 'device', parent: 'login', forkedFrom: { kind: 'commit', id: 'a' }, commits: commits.device }],
    ]),
    commits: new Map(Object.values(commits).flat().map((c) => [c.id, c])),
  }
}
const ids = (items) => items.map((s) => s.id)

test('a stack holds the Branch, then only what lies under each fork point', () => {
  assert.deepEqual(ids(strataOf(tree(), 'main').items), ['L3', 'L2', 'L1'])
  assert.deepEqual(ids(strataOf(tree(), 'login').items), ['b', 'a', 'L2', 'L1'])
  assert.deepEqual(ids(strataOf(tree(), 'device').items), ['c', 'a', 'L2', 'L1'])
  assert.deepEqual(strataOf(tree(), 'login').items.map((s) => [s.kind, s.branch, s.changes]), [['commit', 'login', 3], ['commit', 'login', 1], ['layer', 'main', 0], ['layer', 'main', 0]])
})

test('a fork point outside the loaded history ends the stack and is reported', () => {
  const t = tree()
  t.branches.get('login').forkedFrom.id = 'gone'
  assert.deepEqual(strataOf(t, 'login'), { items: strataOf(tree(), 'login').items.slice(0, 2), missingFork: 'gone' })
  assert.deepEqual(ids(strataOf(t, 'device').items), ['c', 'a'])
  assert.equal(strataOf(t, 'device').missingFork, 'gone')
  assert.throws(() => strataOf(t, 'nope'), /nope/)
})

test('the timeline and the stack are one continuous place', () => {
  const t = tree()
  const events = timelineOf(t)
  assert.deepEqual(ids(events), ['L1', 'L2', 'a', 'b', 'c', 'L3'])
  const order = new Map(events.map((e, i) => [e.id, i]))
  const device = strataOf(t, 'device').items // c, a, L2, L1 at 4, 2, 1, 0
  assert.deepEqual([0, 0.5, 1, 1.5, 3, -2, 9].map((i) => placeAt(device, order, i)), [4, 3, 2, 1.5, 0, 4, 0])
  assert.deepEqual([5, 4, 3, 2, 1.5, 0, -1].map((p) => indexAt(device, order, p)), [0, 0, 0.5, 1, 1.5, 3, 3])
  for (let i = 0; i <= 3; i += 0.1) assert.ok(Math.abs(indexAt(device, order, placeAt(device, order, i)) - i) < 1e-9)
})

test('changing stacks keeps the shared versions where they are', () => {
  const t = tree()
  const [main, login] = ['main', 'login'].map((n) => strataOf(t, n).items) // L3 L2 L1 / b a L2 L1
  assert.equal(carryIndex(main, login, 1), 2)
  assert.equal(carryIndex(main, login, 0), 1)
  assert.equal(carryIndex(main, login, 1.5), 2.5)
  assert.equal(carryIndex(login, main, 0), 0)
  assert.equal(carryIndex(login, login.slice(1), 2), 1)
  assert.equal(carryIndex([], main, 0), null)
})

test('stack heights follow how many versions there are without inventing any', () => {
  assert.deepEqual([63, 42, 28, 17, 9, 3, 1, 0].map((n) => platesFor(n, 63)), [16, 13, 11, 8, 6, 3, 1, 0])
  assert.equal(platesFor(1, 5000), 1)
  assert.equal(platesFor(4, 4), 4)
  assert.equal(platesFor(0, 0), 0)
})

test('a column of plates leaves room for every name, however thin or thick the plates are', () => {
  for (const depths of [[64, 22, 6, 6], [6, 6, 6], [64, 64], [12]]) {
    const { tops, height } = columnOf(depths, 200)
    const names = tops.map((top, i) => top + depths[i] / 2)
    for (let i = 1; i < names.length; i++) {
      assert.ok(names[i] - names[i - 1] >= NAME_ROW, `names ${i - 1} and ${i} of ${depths} overlap`)
      assert.ok(tops[i] >= tops[i - 1] + depths[i - 1] + 20, `plates ${i - 1} and ${i} of ${depths} touch`)
    }
    assert.equal(tops[0], 108, 'the first face fits under the top')
    assert.equal(height, tops.at(-1) + depths.at(-1) + 108, 'the last plate fits above the bottom')
  }
  assert.deepEqual(columnOf([], 200), { tops: [], height: 216 })
})
