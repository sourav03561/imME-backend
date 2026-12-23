import type { DZId } from './types.js';

// Each phrase is one labeled document. Only synthetic examples are indexed.
type Zone = Extract<DZId, 1 | 2 | 3 | 4 | 8>;
const examples: Record<Zone, string[]> = {
  1: [
    'running outdoors',
    'jog jogging',
    'walking hiking',
    'cycling biking',
    'swimming laps',
    'yoga stretching',
    'physical exercise workout',
    'brushing teeth',
    'shower bathing',
    'cooking breakfast',
    'prepared dinner',
    'eating meals',
    'courir footing',
    'natation vélo',
    'douche hygiène',
    'préparer repas',
    'correr corriendo',
    'natación bicicleta',
    'ducha higiene',
    'preparar comida',
  ],
  2: [
    'monitored production servers',
    'monitoring production alerts',
    'resolved customer incidents',
    'resolving support tickets',
    'deployed software',
    'debugging code',
    'coding programming',
    'work worked working',
    'study studied',
    'project work',
    'office shift',
    'client call',
    'team meeting',
    'job interview',
    'applying jobs',
    'paying rent',
    'paid bills',
    'monthly budget',
    'studying exam',
    'exam preparation',
    'online course',
    'learning skills',
    'cleaning house',
    'laundry chores',
    'surveillance serveurs',
    'alertes production',
    'réviser examen',
    'payer factures',
    'monitoreo servidores',
    'alertas producción',
    'estudiando examen',
    'pagar facturas',
  ],
  3: [
    'playing children',
    'friend family partner',
    'dinner friends',
    'lunch family',
    'called parents',
    'visited relatives',
    'chatting classmates',
    'dating partner',
    'socializing networking',
    'birthday party',
    'coffee colleagues',
    'attended concert',
    'catching friends',
    'sortie amis',
    'dîner famille',
    'appel parents',
    'fête anniversaire',
    'salida amigos',
    'cena familia',
    'llamé padres',
    'fiesta cumpleaños',
  ],
  4: [
    'painting sketching',
    'drawing cartoons',
    'playing guitar',
    'practicing piano',
    'reading novel',
    'watching movie',
    'video games gaming',
    'meditation meditating',
    'journaling reflection',
    'personal goals',
    'gardening hobby',
    'personal grooming',
    'lecture roman',
    'peinture dessin',
    'jouer guitare',
    'méditation loisirs',
    'leer novela',
    'pintura dibujo',
    'tocar guitarra',
    'meditación pasatiempos',
  ],
  8: [
    'mentoring students',
    'tutoring children',
    'teaching children',
    'donating blood',
    'donation charity',
    'distributing food',
    'served meals shelter',
    'community cleanup',
    'assisting neighbors',
    'supporting elderly',
    'organizing fundraiser',
    'collecte fonds',
    'don sang',
    'aider voisins',
    'mentorat étudiants',
    'recaudar fondos',
    'donar sangre',
    'ayudar vecinos',
    'enseñar niños',
  ],
};

const ignore = new Set(
  'i a an my the and to for of at in with on was went from today yesterday je de des du le la les un une avec et mon ma en el los las una con mi y'.split(
    ' '
  )
);

function terms(text: string) {
  const words = (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/\p{L}+/gu) ?? []
  ).filter((word) => !ignore.has(word));
  return words.concat(words.slice(1).map((word, i) => words[i] + ' ' + word));
}

// Retain these for phrase matching, but don't classify based on them alone.
const contextOnly = new Set(
  'morning outdoors playing personal online production monthly video preparing served hours shift team called visited attended class customer children job time support prepared blood food house new'.split(
    ' '
  )
);

type Vector = Map<string, number>;

function buildClassifier() {
  const documents = Object.entries(examples).flatMap(([zone, phrases]) =>
    phrases.map((phrase) => ({ zone: Number(zone) as Zone, tokens: terms(phrase) }))
  );
  const idf = new Map<string, number>();
  for (const { tokens } of documents) {
    for (const term of new Set(tokens)) idf.set(term, (idf.get(term) ?? 0) + 1);
  }
  for (const [term, count] of idf) {
    idf.set(term, 1 + Math.log((1 + documents.length) / (1 + count)));
  }

  function vector(tokens: string[]): Vector {
    const v: Vector = new Map();
    for (const token of tokens) {
      if (idf.has(token)) v.set(token, (v.get(token) ?? 0) + 1);
    }
    let norm = 0;
    for (const [term, freq] of v) {
      const weight = (1 + Math.log(freq)) * idf.get(term)!;
      v.set(term, weight);
      norm += weight * weight;
    }
    const length = Math.sqrt(norm);
    for (const [term, weight] of v) v.set(term, weight / length);
    return v;
  }

  const index = documents.map(({ zone, tokens }) => ({ zone, features: vector(tokens) }));
  return (text: string): Zone | undefined => {
    const query = vector(terms(text));
    if (![...query.keys()].some((term) => !contextOnly.has(term))) return undefined;
    // Cosine similarity of unit vectors. Compare different zones, not two examples of the same one.
    const scores = new Map<Zone, number>();
    for (const { zone, features } of index) {
      let score = 0;
      for (const [term, weight] of features) score += weight * (query.get(term) ?? 0);
      if (score > (scores.get(zone) ?? 0)) scores.set(zone, score);
    }
    const [best, runnerUp] = [...scores].sort((a, b) => b[1] - a[1]);
    // Heuristic thresholds, not calibrated probabilities.
    if (!best || best[1] < 0.32 || best[1] - (runnerUp?.[1] ?? 0) < 0.08) return undefined;
    return best[0];
  };
}

export const classifyZone = buildClassifier();
