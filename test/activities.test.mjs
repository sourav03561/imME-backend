// Run after npm run build with node --test test/activities.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import { getTableColumns } from 'drizzle-orm';
import { activitiesRoutes } from '../dist/routes/activities.js';
import { pool } from '../dist/db/index.js';
import { activities, activityPeople } from '../dist/db/schema.js';

const timestamp = '2026-12-20T12:00:00.000Z';
const activity = {
  id: 'a1', status: 'saved', userId: 'owner', description: 'Walk',
  developmentalZone: 2, date: '2026-12-20', endDate: '2026-12-20',
  startTime: '11:00', endTime: '12:00', durationMinutes: 60, followingDay: false,
  isSleep: false, peopleMode: 'with-others', notes: '', createdAt: timestamp, updatedAt: timestamp,
  environment: { placeName: '', type: null, surroundings: '' }, cms1: [],
  cms2: { childlike: 34, teenlike: 33, adultlike: 33, touched: false },
  cms4: { selected: [], unanswered: true },
  cms5: { happy: null, sad: null, scared: null, angry: null }, cms6: [],
  weighingI: 0, weighingM: 5,
};

function row(record, personId) {
  const person = personId && {
    id: personId, activityId: record.id, nameOrIdentifier: personId, relationship: 'Friend', notes: '',
  };
  return [
    ...Object.keys(getTableColumns(activities)).map(key => record[key] ?? null),
    ...Object.keys(getTableColumns(activityPeople)).map(key => person?.[key] ?? null),
  ];
}

test('GET /activities scopes the query to the JWT and returns grouped client records', async t => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(jwt, { secret: 'test-only-activities' });
  app.decorate('authenticate', async req => { await req.jwtVerify(); });
  await app.register(activitiesRoutes);
  const query = t.mock.method(pool, 'query', async ({ text }, params) => {
    assert.match(text, /where \("activities"\."user_id" = \$1 and "activities"\."deleted_at" is null\)/i);
    assert.match(text, /"activity_people"\."activity_id" = "activities"\."id"/);
    assert.deepEqual(params, ['owner']);
    return { rows: [
      row(activity, 'Sam'), row(activity, 'Pat'),
      row({ ...activity, id: 'a2', status: 'draft', peopleMode: null }),
    ] };
  });
  const url = '/activities?userId=someone-else';
  assert.equal((await app.inject({ url })).statusCode, 401);
  assert.equal(query.mock.callCount(), 0);
  const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: 'owner' }) };
  const response = await app.inject({ url, headers });
  assert.equal(response.statusCode, 200, response.body);
  const records = response.json().activities;
  assert.deepEqual(records.map(r => r.status), ['saved', 'draft']);
  assert.deepEqual(records[0].people.map(p => p.name), ['Sam', 'Pat']);
  assert.deepEqual(records[0].contributions, { i: 0, m: 5 });
  assert.equal(records[0].createdAt, timestamp);
  assert.equal('userId' in records[0], false);
  assert.deepEqual(records[1].people, []);
  query.mock.mockImplementation(async () => ({ rows: [] }));
  assert.deepEqual((await app.inject({ url, headers })).json(), { activities: [] });
});
