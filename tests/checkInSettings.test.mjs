import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkInValues, defaultCheckInSettings } from '../src/lib/checkInSettings.ts'

test('default settings preserve open check-in without capacity or deadline', () => {
  assert.deepEqual(checkInValues(defaultCheckInSettings), {
    invite_only: false,
    capacity: null,
    check_in_ends_at: null,
    check_in_enabled: true,
  })
})

test('restriction settings preserve capacity, invite-only, deadline and manual closure', () => {
  const result = checkInValues({ inviteOnly: true, capacity: '5', endsAt: '2030-07-12T10:15', enabled: false })
  assert.equal(result.invite_only, true)
  assert.equal(result.capacity, 5)
  assert.equal(result.check_in_ends_at, new Date('2030-07-12T10:15').toISOString())
  assert.equal(result.check_in_enabled, false)
})

test('invalid capacities and deadlines are rejected', () => {
  for (const capacity of ['0', '-1', '1.5', '2147483648', 'invalid']) {
    assert.equal(checkInValues({ ...defaultCheckInSettings, capacity }), null)
  }
  assert.equal(checkInValues({ ...defaultCheckInSettings, endsAt: 'not-a-date' }), null)
})
