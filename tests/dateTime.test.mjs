import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { dateTimeInputValue, dateTimeLocalMinimum } from '../src/lib/dateTime.ts'

process.env.TZ = 'America/New_York'

test('formats local time correctly after daylight-saving transitions', () => {
  assert.equal(dateTimeInputValue('2027-03-14T07:30:00Z'), '2027-03-14T03:30')
  assert.equal(dateTimeInputValue('2027-11-07T06:30:00Z'), '2027-11-07T01:30')
})

test('minimum advances by an actual minute across daylight-saving transitions', () => {
  assert.equal(dateTimeLocalMinimum(new Date('2027-03-14T06:59:30Z')), '2027-03-14T03:00')
  assert.equal(dateTimeLocalMinimum(new Date('2027-11-07T05:59:30Z')), '2027-11-07T01:00')
  assert.equal(dateTimeLocalMinimum(new Date('2027-02-01T12:15:00Z')), '2027-02-01T07:16')
})
