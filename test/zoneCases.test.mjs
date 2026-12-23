import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretActivityDescription as predict } from '@imme/shared';
import { classifyZone } from '../shared/dist/zoneTfidf.js';

// Regression set from the original 48-example review. These are development
// cases, not an independent estimate of production accuracy.
const groups = {
  volunteer: [
    [8, 'I volunteered at a food drive'],
    [8, 'I volunteer on Sundays'],
    [8, 'She volunteers at the hospital'],
    [8, 'Volunteering at a workshop'],
    [8, 'VOLUNTEERED!'],
    [8, 'I volunteered with my family'],
    [8, 'I volunteered to teach students at a community event'],
    [8, 'I volunteered after work at a shelter'],
  ],
  contrast: [
    [3, 'I did not volunteer, I just attended the event'],
    [3, 'I had dinner with volunteers'],
    [2, 'I studied volunteerism'],
    [2, 'I wrote a report on volunteering for work'],
    [3, 'I met a volunteer for lunch with friends'],
    [2, 'I worked on a project about sleep'],
    [2, 'I was monitoring servers, not sleeping'],
    [3, 'I watched volunteers at a concert'],
  ],
  basic: [
    [1, 'I went running before sunrise'],
    [1, 'I made breakfast'],
    [1, 'I brushed my teeth'],
    [1, 'I slept from 10 pm to 6 am'],
    [2, 'I monitored production alerts'],
    [2, 'I fixed a bug in our payment service'],
    [2, 'I paid my electricity bills'],
    [2, 'I was studying for my exam'],
    [3, 'I had dinner with my friends'],
    [3, 'I called my parents'],
    [3, 'I just attended a community event'],
    [3, 'I spent time with my partner'],
    [4, 'I was painting alone'],
    [4, 'I practiced guitar at home'],
    [4, 'I was reading a novel'],
    [4, 'I wrote in my journal alone'],
    [8, 'I donated food to a shelter'],
    [8, 'I tutored kids for free'],
    [8, 'I was mentoring students'],
    [8, 'I distributed blankets to homeless people'],
  ],
  roles: [
    ['ask', 'I attended a community event'],
    [8, 'I attended a community event', 'english', 'Organizer or volunteer'],
    [3, 'I attended a community event', 'english', 'Participant'],
    [8, 'I organized a workshop'],
  ],
  languages: [
    [1, 'Je fais du vélo', 'french'],
    [8, 'Je suis bénévole dans une association', 'french'],
    [8, 'J’ai fait du bénévolat', 'french'],
    [2, 'Je dois payer les factures', 'french'],
    [8, 'Soy voluntaria en un refugio', 'spanish'],
    [8, 'Hice voluntariado en la escuela', 'spanish'],
    [3, 'Cené con mi familia', 'spanish'],
    [2, 'Estoy estudiando para el examen', 'spanish'],
  ],
};
for (const [name, rows] of Object.entries(groups)) {
  test('zone regression: ' + name, () => {
    const errors = [];
    for (const [want, text, lang, role] of rows) {
      const p = predict(text, role, lang),
        actual = p.needsClarification ? 'ask' : p.suggestedZone;
      if (actual !== want) errors.push({ text, want, actual });
    }
    assert.deepEqual(errors, []);
  });
}

test('unrecognized and conflicting descriptions get localized, actionable choices', () => {
  for (const language of ['english', 'french', 'spanish']) {
    for (const text of [
      'running sketching',
      'some completely unfamiliar thing happened',
      'I did not volunteer',
      'I watched others volunteering',
    ]) {
      const p = predict(text, undefined, language);
      assert.equal(p.needsClarification, true, text);
      assert.equal(p.isSleep, false);
      assert.deepEqual(
        p.clarificationOptions.map((label) => {
          const r = predict(text, label, language);
          assert.equal(r.needsClarification, false);
          return r.suggestedZone;
        }),
        [1, 2, 3, 4, 8]
      );
    }
  }
});

test('TF-IDF uses normalized variants and drops negated activities', () => {
  for (const [text, zone] of [
    ['volunteered at a food drive', 8],
    ['tutored students', 8],
    ['jogged', 1],
    ['fixed bugs', 2],
    ['donating blood', 8],
    ['I didn’t volunteer', undefined],
  ]) {
    assert.equal(classifyZone(text), zone, text);
  }
});

test('negated actions, observations, and separate clauses respect sleep and participant rules', () => {
  for (const [text, expected, sleep = false] of [
    ["I didn't sleep because I worked all night", 2],
    ['I skipped my nap and went cycling', 1],
    ['I studied sleep patterns', 2],
    ['I watched TV and then slept', 1, true],
    ['I watched a video about volunteering', 4],
    ['I went running instead of volunteering', 1],
    ['I attended a meeting with volunteers', 2],
    ['I ran a software deployment', 2],
    ['Je n’ai pas dormi, j’ai travaillé', 2],
    ['No hice voluntariado, fui al gimnasio', 1],
    ['J’ai participé à un atelier', 3],
    ['Organicé un evento', 8],
  ]) {
    const p = predict(text);
    assert.equal(p.isSleep, sleep, text);
    assert.equal(p.needsClarification, false, text);
    assert.equal(p.suggestedZone, expected, text);
  }
});

test('companions and relative clauses do not transfer their actions to the user', () => {
  for (const text of [
    'I met a friend who volunteers at the library',
    'Je suis sorti avec mes amis',
    'I spoke with volunteers',
    'I met a friend who slept late',
  ]) {
    const p = predict(text);
    assert.equal(p.suggestedZone, 3, text);
    assert.equal(p.isSleep, false, text);
    assert.equal(p.needsClarification, false, text);
  }
});
