import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateSignal, SignalRateLimiter } from '../.test-build/signal.js'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

test('aceita hello válido e corta nick', () => {
  const s = validateSignal({ type: 'hello', from: A, nick: 'x'.repeat(40), live: true })
  assert.equal(s.type, 'hello')
  assert.equal(s.nick.length, 24)
  assert.equal(s.live, true)
})

test('rejeita payloads malformados', () => {
  for (const raw of [null, 42, 'oi', [], {}, { type: 'chat', from: A },
    { type: 'hello', from: 'não-é-uuid' },
    { type: 'offer', from: A, to: A, description: { type: 'offer', sdp: 'v=0' } },
    { type: 'offer', from: A, to: B, description: { type: 'answer', sdp: 'v=0' } },
    { type: 'offer', from: A, to: B, description: { type: 'offer', sdp: 'lixo' } },
    { type: 'offer', from: A, to: B, description: { type: 'offer', sdp: 'v=0' + 'x'.repeat(70000) } },
    { type: 'ice', from: A, to: B, candidate: { candidate: 'não-candidato' } },
    { type: 'ice', from: A, to: B, candidate: { candidate: 'candidate:' + 'x'.repeat(2000) } },
  ]) assert.equal(validateSignal(raw), null, JSON.stringify(raw)?.slice(0, 60))
})

test('aceita offer e ice válidos, saneia campos do candidato', () => {
  const offer = validateSignal({ type: 'offer', from: A, to: B, description: { type: 'offer', sdp: 'v=0\r\n' } })
  assert.equal(offer.description.sdp, 'v=0\r\n')
  const ice = validateSignal({ type: 'ice', from: A, to: B, candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 9 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'abc', extra: 'drop' } })
  assert.equal(ice.candidate.sdpMid, '0')
  assert.equal('extra' in ice.candidate, false)
})

test('rate limiter corta rajada e libera depois da janela', () => {
  const rl = new SignalRateLimiter(3, 1000)
  assert.equal(rl.allow(A, 0), true)
  assert.equal(rl.allow(A, 100), true)
  assert.equal(rl.allow(A, 200), true)
  assert.equal(rl.allow(A, 300), false)
  assert.equal(rl.allow(B, 300), true)
  assert.equal(rl.allow(A, 2000), true)
})
