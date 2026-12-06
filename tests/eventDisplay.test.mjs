import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { mapsSearchUrl, visibleEvents } from '../src/lib/eventDisplay.ts'

const events = [
  { id: 'public-owner', is_public: true, created_by: 'owner' },
  { id: 'private-owner', is_public: false, created_by: 'owner' },
  { id: 'public-other', is_public: true, created_by: 'other' },
  { id: 'private-other', is_public: false, created_by: 'other' },
]

test('public listing excludes all unlisted events, including the owner’s', () => {
  for (const userId of [undefined, 'owner']) {
    assert.deepEqual(visibleEvents(events, userId, false).map((event) => event.id), ['public-owner', 'public-other'])
  }
})

test('My events includes the owner’s public and unlisted events only', () => {
  assert.deepEqual(visibleEvents(events, 'owner', true).map((event) => event.id), ['public-owner', 'private-owner'])
  assert.deepEqual(visibleEvents(events, undefined, true), [])
})

test('changing visibility updates the public listing without removing the owner’s event', () => {
  const changed = events.map((event) => event.id === 'private-owner' ? { ...event, is_public: true } : event)
  assert.ok(visibleEvents(changed, 'owner', false).some((event) => event.id === 'private-owner'))
  assert.ok(visibleEvents(changed, 'owner', true).some((event) => event.id === 'private-owner'))
})

test('map links preserve addresses with spaces and URL punctuation', () => {
  const address = '123 Main St & 4th Ave, Bogotá #2'
  const url = new URL(mapsSearchUrl(address))
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/')
  assert.equal(url.searchParams.get('api'), '1')
  assert.equal(url.searchParams.get('query'), address)
})
