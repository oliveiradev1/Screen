import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PresenceGrace, FrozenDetector } from '../.test-build/stability.js'

test('presença: oscilação curta não remove, ausência longa remove', () => {
  const g = new PresenceGrace(12000, 60000)
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(), 0), [])
  assert.deepEqual(g.sync(new Set(['a']), ['a'], new Set(), 5000), [])
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(), 6000), [])
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(), 17000), [])
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(), 19000), ['a'])
})

test('presença: conexão saudável ganha graça maior', () => {
  const g = new PresenceGrace(12000, 60000)
  g.sync(new Set(), ['a'], new Set(['a']), 0)
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(['a']), 30000), [])
  assert.deepEqual(g.sync(new Set(), ['a'], new Set(['a']), 61000), ['a'])
})

test('congelamento: quadros parados disparam uma vez', () => {
  const f = new FrozenDetector(3)
  assert.equal(f.observe(100, true), false)
  assert.equal(f.observe(100, true), false)
  assert.equal(f.observe(100, true), false)
  assert.equal(f.observe(100, true), true)
  assert.equal(f.observe(200, true), false)
  assert.equal(f.observe(200, false), false)
})
