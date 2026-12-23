// Fold accents for matching only. Keep the original description for display.
export function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'");
}

// Reduce regular verb forms only when the stem is known. This avoids treating
// "meeting" as "meet", or stripping arbitrary French and Spanish suffixes.
const stems = new Set(
  `work monitor resolve deploy fix debug code program repair clean cook
walk run jog cycle swim hike brush exercise watch sketch draw paint play visit call
volunteer help organize organise donate tutor mentor teach assist distribute study
participate attend observe join nap sleep practice read prepare train meditate`.split(/\s+/)
);

const forms = new Map<string, string>();
for (const [base, variants] of Object.entries({
  run: 'ran correr corri corria corriendo courir couru footing',
  walk: 'walked marche marcher caminando caminar camine paseo',
  swim: 'swam swum nager nage natation nadar nade natacion',
  gym: 'gimnasio musculation',
  cycle: 'cycling biking velo bicicleta ciclismo',
  cook: 'cooked cuisiner cuisine cocinar cocine cocinando',
  sleep: 'slept dormi dormir dormia durmiendo dormido dormida sommeil sueno',
  nap: 'sieste siesta',
  work: 'worked travail travaille travailler trabajo trabajando trabaje trabajar',
  study: 'studied etudier etudie revision reviser estudie estudiar estudiando',
  fix: 'fixed corrige corriger arregle solucionar solucione',
  write: 'wrote written writing ecrit ecrire escribi escribir',
  pay: 'paid paying payer paye pagar pague pagando',
  read: 'reading lire lu lecture leer lei leyendo',
  friend: 'friends ami amie amis amies amigo amiga amigos amigas',
  family: 'famille familia',
  children: 'kids child enfants ninos ninas',
  draw: 'drew drawn dessin dessiner dibujo dibujar',
  paint: 'peinture peindre peint pintura pintar pinte',
  volunteer:
    'benevole benevoles benevolat voluntario voluntaria voluntarios voluntarias voluntariado',
  help: 'aide aider ayude ayudar ayudando',
  donate: 'donacion donar donando',
  teach: 'taught enseigner enseigne ensenar ensene',
  organize: 'organise organised organising organiser organizado organizar organice organizando',
  attend: 'assiste asistir asisti',
  watch: 'watched regarde regarder mire',
})) {
  for (const variant of variants.split(' ')) forms.set(variant, base);
}

export function stem(word: string) {
  const known = forms.get(word);
  if (known) return known;
  const root = word.replace(/(?:ing|ed|es|s)$/, '');
  if (root === word) return word;
  for (const candidate of [
    root,
    root + 'e',
    root.replace(/(.)\1$/, '$1'),
    root.replace(/i$/, 'y'),
    word.slice(0, -1),
  ]) {
    if (stems.has(candidate)) return candidate === 'organise' ? 'organize' : candidate;
  }
  return word;
}

// Keep the scope of a negative or reported action within its own clause.
export function activityClauses(raw: string): string[] {
  return fold(raw)
    .replace(/\binstead of\b/g, 'not')
    .replace(/\b(?:not only|no solo|pas seulement)\b/g, ' ')
    .replace(/\b(?:n'|ne )([a-z]+) (?:pas|jamais)\b/g, 'not $1')
    .split(
      /[,;.!?\n]+|\b(?:but|instead|because|then|and|after|before|mais|puis|et|parce que|pero|sino|luego|porque|y)\b/
    )
    .map((clause) =>
      clause
        .split(
          /\b(?:rather than|not|no|never|without|pas|jamais|sans|nunca|sin|[a-z]+n't|cannot|couldnt|didnt|wasnt|dont|skipped|avoided)\b/
        )[0]
        // Actions in a relative clause describe another person.
        .replace(
          /\b(?:who|qui|que) (?:is |was |est |es )?(?:volunteer\w*|benevol\w*|voluntari\w*|help\w*|sleep\w*|slept|dorm\w*)\b.*$/,
          ''
        )
        .replace(/\b(?:about|regarding|sur le theme de|a propos de|sobre)\b.*$/, '')
        .replace(
          /\b(?:sleep|volunteer) (?:research|report|project|study|data|schedule|patterns?|disorders?)\b/g,
          'project'
        )
        .replace(
          /\b(?:report|essay|article|paper|research|project|class|course|lecture) (?:on|in) .*/,
          'report'
        )
        .replace(/\b(?:sleep|volunteer) (?:video|documentary|podcast)\b/g, 'documentary')
        .replace(/\b(?:worked|work|working) out\b/g, 'workout')
        .replace(
          /\b(?:ran|running|run) (?:a |the )?(?:software |production )?(?:deployment|tests|script|server)\b/g,
          'deploy software'
        )
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);
}

export function isObserver(text: string) {
  return /\b(?:watch(?:ed|ing)?|observ(?:e|ed|ing)|saw|regarde|observe|vu|vi|mire|spectator|spectateur|espectador)\b/.test(
    text
  );
}

export function actionWords(text: string) {
  return (text.match(/\p{L}+/gu) ?? []).map(stem).join(' ');
}
