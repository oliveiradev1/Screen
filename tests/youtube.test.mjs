import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseYouTubeId } from '../.test-build/youtube.js'

test('links do YouTube viram id, resto é recusado', () => {
  assert.equal(parseYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ')
  assert.equal(parseYouTubeId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(parseYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(parseYouTubeId('https://twitch.tv/alguem'), null)
  assert.equal(parseYouTubeId('não é link'), null)
})
