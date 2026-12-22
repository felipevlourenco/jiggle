import { expect, test } from 'vitest'
import { initialOf } from '../initial'

test('skips invisible marks and keeps whole characters', () => {
  expect(initialOf('\u200eWhatsApp')).toBe('W')
  expect(initialOf(' maps')).toBe('M')
  expect(initialOf('\u{1F3A7} Radio')).toBe('\u{1F3A7}')
  expect(initialOf('')).toBe('')
})
