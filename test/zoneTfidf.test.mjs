import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { interpretActivityDescription as interpret } from '@imme/shared';
import { classifyZone } from '../shared/dist/zoneTfidf.js';
import { activitiesRoutes } from '../dist/routes/activities.js';

test('TF-IDF classifies new descriptions without an API or user history', () => {
  for (const [text, zone] of [
    ['I monitored production alerts', 2],
    ['I went running', 1],
    ['I was debugging a deployment', 2],
    ['I called my parents yesterday', 3],
    ['I was sketching a portrait', 4],
    ['Tutoring local children in mathematics', 8],
    ['Je fais du vélo', 1],
    ['Estoy estudiando para el examen', 2],
    ['I went to work this morning', 2],
    ['I had dinner with my friends', 3],
    ['I was playing with my children', 3],
  ]) {
    assert.equal(classifyZone(text), zone, text);
    const result = interpret(text);
    assert.equal(result.suggestedZone, zone, text);
    assert.equal(result.needsClarification, false, text);
  }
});

test('weak evidence defers to existing rules and clarification', () => {
  for (const text of ['', '???', 'this morning', 'production', 'running sketching']) {
    assert.equal(classifyZone(text), undefined, text);
  }
  assert.equal(interpret('???').needsClarification, true);
  assert.equal(interpret('I went to the gym').suggestedZone, 1);
  assert.equal(interpret('I just attended a community event').suggestedZone, 3);
  assert.equal(interpret('I organized a workshop').suggestedZone, 8);
  assert.equal(interpret('I attended a community event').needsClarification, true);
  assert.equal(interpret('event', 'Participant').suggestedZone, 3);
  assert.equal(interpret('event', 'Organizer or volunteer').suggestedZone, 8);
  assert.equal(interpret('I helped a friend').suggestedZone, 8);
  const sleep = interpret('After monitoring production alerts I slept from 10 pm to 6 am');
  assert.equal(sleep.suggestedZone, 1);
  assert.equal(sleep.isSleep, true);
  assert.equal(sleep.extractedStartTime, '22:00');
  assert.equal(sleep.extractedEndTime, '06:00');
  assert.equal(sleep.extractedFollowingDay, true);
});

test('volunteering forms select Zone 8 before event clarification or TF-IDF', () => {
  for (const text of [
    'I volunteered at a food drive',
    'I VOLUNTEERED at a community event.',
    'I volunteer at a shelter',
    'She volunteers every week',
    'I am volunteering at a workshop',
  ]) {
    const result = interpret(text);
    assert.equal(result.suggestedZone, 8, text);
    assert.equal(result.needsClarification, false, text);
    assert.equal(result.suggestedTimeCategory, 'Work', text);
  }
  assert.equal(interpret('I studied volunteerism').suggestedZone, 2);
});

test('interpret endpoint uses the shared classifier and localized explanation', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  app.decorate('authenticate', async () => {});
  await app.register(activitiesRoutes);
  const res = await app.inject({
    method: 'POST',
    url: '/activities/interpret',
    payload: { text: 'Donar sangre', language: 'spanish' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().suggestedZone, 8);
  assert.match(res.json().explanation, /Zona 8/);
});
