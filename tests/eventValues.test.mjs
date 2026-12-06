import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { eventValues } from '../src/lib/eventValues.ts'

test('event creation and editing accept empty or whitespace-only descriptions', () => {
  const date = '2099-01-01T12:00'
  for (const description of ['', '   ']) {
    assert.deepEqual(eventValues(' Event ', date, description), {
      title: 'Event',
      description: '',
      starts_at: new Date(date).toISOString(),
    })
  }
  assert.equal(eventValues('Event', '2000-01-01T12:00', '', true)?.description, '')
})

test('description length and required event fields are still validated', () => {
  const date = '2099-01-01T12:00'
  assert.equal(eventValues('Event', date, 'x'.repeat(2000))?.description.length, 2000)
  assert.equal(eventValues('Event', date, 'x'.repeat(2001)), null)
  assert.equal(eventValues(' ', date, ''), null)
  assert.equal(eventValues('Event', '', ''), null)
  assert.equal(eventValues('Event', '2000-01-01T12:00', ''), null)
})
