import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPeerIdentity, verifySignalSignature } from '../.test-build/identity.js'

test('assinatura válida passa, falsificação não', async () => {
  const alice = await createPeerIdentity()
  const mallory = await createPeerIdentity()
  const signal = { type: 'bye', from: '11111111-1111-4111-8111-111111111111' }
  const signed = { ...signal, sig: await alice.sign(signal) }
  assert.equal(await verifySignalSignature(signed, alice.publicKeyJwk), true)
  // outro membro assinando em nome da Alice: chave não confere
  const forged = { ...signal, sig: await mallory.sign(signal) }
  assert.equal(await verifySignalSignature(forged, alice.publicKeyJwk), false)
  // payload adulterado depois de assinado
  const tampered = { ...signed, type: 'hello' }
  assert.equal(await verifySignalSignature(tampered, alice.publicKeyJwk), false)
  assert.equal(await verifySignalSignature(signal, alice.publicKeyJwk), false)
})

import { ReplayGuard } from '../.test-build/identity.js'

test('replay: nonce repetido e evento velho são recusados', () => {
  const g = new ReplayGuard(300000)
  const now = 1_000_000
  assert.equal(g.accept('a', now, 'nonce123', now), true)
  assert.equal(g.accept('a', now, 'nonce123', now), false)
  assert.equal(g.accept('a', now - 400000, 'outro456', now), false)
  assert.equal(g.accept('a', undefined, 'x1234567', now), false)
  assert.equal(g.accept('b', now, 'nonce123', now), true)
})
