import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PresenceGrace, FrozenDetector, skipVotesNeeded, gameCaptureCap } from '../.test-build/stability.js'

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
  assert.equal(f.observe(100, 1000, true), false)
  assert.equal(f.observe(100, 1000, true), false)
  assert.equal(f.observe(100, 1000, true), false)
  assert.equal(f.observe(100, 1000, true), true)
  assert.equal(f.observe(200, 2000, true), false)
  assert.equal(f.observe(200, 2000, false), false)
})

test('tela estática com bytes pingando não é congelamento', () => {
  const f = new FrozenDetector(5)
  let bytes = 1000
  for (let i = 0; i < 20; i++) {
    bytes += 120 // quadros de manutenção
    assert.equal(f.observe(500, bytes, true), false)
  }
})

test('frames parados com bytes subindo não congela; tudo parado congela e recupera', () => {
  const f = new FrozenDetector(5)
  let bytes = 0
  for (let i = 0; i < 10; i++) { bytes += 500; assert.equal(f.observe(100, bytes, true), false) }
  let frozen = false
  for (let i = 0; i < 6; i++) frozen = f.observe(100, bytes, true) || frozen
  assert.equal(frozen, true)
  assert.equal(f.observe(300, bytes + 9000, true), false)
})

test('ausência temporária de estatísticas não congela', () => {
  const f = new FrozenDetector(3)
  assert.equal(f.observe(null, null, true), false)
  assert.equal(f.observe(10, 100, true), false)
  assert.equal(f.observe(null, null, true), false)
  assert.equal(f.observe(10, 100, true), false)
})

test('votos para tirar vídeo: maioria de quem não colocou', () => {
  assert.equal(skipVotesNeeded(1), 1)
  assert.equal(skipVotesNeeded(2), 1)
  assert.equal(skipVotesNeeded(3), 2)
  assert.equal(skipVotesNeeded(4), 2)
})

test('Modo Jogo: 540p60 padrão, teto 720p, 480p depois de crash', () => {
  const base = { qualityHeight: 1080, qualityTouched: false, safeEncode: false, gameCrashed: false }
  assert.equal(gameCaptureCap(base).height, 540)
  assert.equal(gameCaptureCap({ ...base, qualityHeight: 720, qualityTouched: true }).height, 720)
  assert.equal(gameCaptureCap({ ...base, qualityHeight: 2160, qualityTouched: true }).height, 720)
  assert.equal(gameCaptureCap({ ...base, safeEncode: true }).height, 540)
  assert.equal(gameCaptureCap({ ...base, gameCrashed: true }).height, 480)
})
