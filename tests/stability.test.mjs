import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PresenceGrace, FrozenDetector, skipVotesNeeded, gameCaptureCap, codecRank, senderDegradation } from '../.test-build/stability.js'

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

test('Modo Jogo: 720p60 padrão, 1080p60 ao escolher maior, 540p depois de crash', () => {
  const base = { qualityHeight: 1080, qualityTouched: false, safeEncode: false, gameCrashed: false }
  assert.deepEqual(gameCaptureCap(base), { width: 1280, height: 720, maxBitrate: 8_000_000 })
  assert.equal(gameCaptureCap({ ...base, qualityHeight: 720, qualityTouched: true }).height, 720)
  assert.deepEqual(
    gameCaptureCap({ ...base, qualityHeight: 2160, qualityTouched: true }),
    { width: 1920, height: 1080, maxBitrate: 12_000_000 },
  )
  assert.equal(gameCaptureCap({ ...base, safeEncode: true }).height, 720)
  assert.deepEqual(
    gameCaptureCap({ ...base, gameCrashed: true }),
    { width: 960, height: 540, maxBitrate: 4_000_000 },
  )
})

test('codec: VP9 no Texto, H.264 no Jogo, caminho seguro troca o suspeito', () => {
  const texto = { gameMode: false, safeEncode: false, gameCrashed: false }
  assert.ok(codecRank('video/VP9', texto) < codecRank('video/H264', texto))
  const jogo = { gameMode: true, safeEncode: false, gameCrashed: false }
  assert.ok(codecRank('video/H264', jogo) < codecRank('video/VP8', jogo))
  const jogoCrash = { gameMode: true, safeEncode: false, gameCrashed: true }
  assert.ok(codecRank('video/VP8', jogoCrash) < codecRank('video/H264', jogoCrash))
  const textoSeguro = { gameMode: false, safeEncode: true, gameCrashed: false }
  assert.ok(codecRank('video/VP9', textoSeguro) < codecRank('video/H264', textoSeguro))
})

test('degradação: rede boa mantém resolução, perda encolhe junto', () => {
  assert.deepEqual(senderDegradation(1, false), {
    scaleResolutionDownBy: 1,
    degradationPreference: 'maintain-resolution',
  })
  assert.deepEqual(senderDegradation(1, true), {
    scaleResolutionDownBy: 1,
    degradationPreference: 'maintain-framerate',
  })
  assert.equal(senderDegradation(0.7, false).scaleResolutionDownBy, 1.5)
  assert.equal(senderDegradation(0.35, false).scaleResolutionDownBy, 2)
})
