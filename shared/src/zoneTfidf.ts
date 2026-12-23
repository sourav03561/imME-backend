import { fold, stem, activityClauses } from './activityText.js';
import type { DZId } from './types.js';

// Each phrase is one labeled document. Only synthetic examples are indexed.
type Zone = Extract<DZId, 1 | 2 | 3 | 4 | 8>;
const examples: Record<Zone, string[]> = {
  1: [
    'gym workout',
    'entrenamiento gimnasio',
    'seance musculation',
    'run trail',
    'go jogging',
    'brisk walk',
    'take shower',
    'wash hair',
    'brush teeth',
    'cook meal',
    'make breakfast',
    'prepare lunch',
    'eat dinner',
    'swim pool',
    'strength training',
    'gym exercise',
    'ride bicycle',
    'stretch muscles',
    'faire du sport',
    'faire du velo',
    'prendre une douche',
    'faire une promenade',
    'preparer dejeuner',
    'salir a correr',
    'hacer ejercicio',
    'lavarse dientes',
    'tomar desayuno',
    'caminar parque',
    'nadar piscina',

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
    'software deployment',
    'reunion de trabajo',
    'corriger bugs',
    'arreglar errores',
    'fix software bug',
    'fix production issue',
    'debug service',
    'troubleshoot network',
    'repair computer',
    'deploy application',
    'review code',
    'write report',
    'resolve outage',
    'handle incidents',
    'monitor queues',
    'respond alerts',
    'software development',
    'office duties',
    'work shift',
    'prepare presentation',
    'attend class',
    'study mathematics',
    'pay invoice',
    'clean apartment',
    'wash dishes',
    'do laundry',
    'apply job',
    'manage expenses',
    'work reunion',
    'travail bureau',
    'corriger erreur',
    'reparer serveur',
    'etudier cours',
    'preparer examen',
    'ranger maison',
    'faire menage',
    'trabajo oficina',
    'reparar servidor',
    'resolver incidencias',
    'estudiar curso',
    'limpiar casa',
    'preparar examen',
    'pagar alquiler',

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
    'eat dinner friend',
    'meet friends',
    'lunch friend',
    'dinner company',
    'social visit',
    'attend event',
    'watch concert',
    'attend festival',
    'chat family',
    'date night',
    'talk sister',
    'see parents',
    'play children',
    'celebrate birthday',
    'family reunion',
    'videocall parents',
    'repas amis',
    'rencontre amis',
    'visite famille',
    'sortir famille',
    'appeler parents',
    'assister concert',
    'reunion familiar',
    'reunion amigos',
    'comer amigos',
    'salir amigos',
    'visitar familia',
    'asistir concierto',
    'hablar padres',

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
    'write journal',
    'keep diary',
    'read fiction',
    'listen music',
    'watch documentary',
    'watch television',
    'watch film',
    'watch video',
    'listen podcast',
    'paint portrait',
    'play piano',
    'play guitar',
    'practice photography',
    'personal reflection',
    'solo hobby',
    'practice meditation',
    'knitting scarf',
    'read book',
    'lire livre',
    'ecouter musique',
    'regarder film',
    'ecrire journal',
    'jouer piano',
    'leer libro',
    'escuchar musica',
    'ver pelicula',
    'escribir diario',
    'tocar piano',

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
    'donner sang',
    'donner aliments',
    'volunteer food drive',
    'volunteer shelter',
    'volunteer charity',
    'community service',
    'tutor kids',
    'tutor students',
    'teach literacy',
    'distribute blankets',
    'distribute supplies',
    'provide meals',
    'organize donation drive',
    'organize charity',
    'organize event',
    'assist seniors',
    'help neighbor',
    'help strangers',
    'donate clothes',
    'donate food',
    'raise funds',
    'relief efforts',
    'deliver groceries elderly',
    'faire benevolat',
    'benevole association',
    'aider personnes agees',
    'enseigner enfants',
    'collecter dons',
    'distribuer repas',
    'donner vetements',
    'voluntaria refugio',
    'hacer voluntariado',
    'ayudar mayores',
    'ensenar estudiantes',
    'donar ropa',
    'distribuir alimentos',
    'repartir comida',
    'organizar colecta',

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
  const words = (fold(text).match(/\p{L}+/gu) ?? []).filter((word) => !ignore.has(word)).map(stem);
  return words.concat(words.slice(1).map((word, i) => words[i] + ' ' + word));
}

// Retain these for phrase matching, but don't classify based on them alone.
const contextOnly = new Set(
  'go make take pool meet company do get night drive service software event class office video watch children ride community elderly give supplies see call day write personal time talk prepare morning outdoors play online production monthly serve hours shift team visit attend customer job support blood food house new faire une aller salir hacer fui'
    .split(' ')
    .map(stem)
);

export interface Match {
  zone: Zone;
  similarity: number;
  margin: number;
  confident: boolean;
}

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

  // Only score documents that share at least one feature with the description.
  const index = new Map<string, [number, number][]>();
  documents.forEach(({ tokens }, id) => {
    for (const [term, weight] of vector(tokens)) {
      const entries = index.get(term) ?? [];
      entries.push([id, weight]);
      index.set(term, entries);
    }
  });
  return (text: string): Match | undefined => {
    const similarities = new Map<number, number>();
    const informative = new Set<number>();
    for (const [term, weight] of vector(terms(text))) {
      for (const [id, value] of index.get(term) ?? []) {
        if (!contextOnly.has(term)) informative.add(id);
        similarities.set(id, (similarities.get(id) ?? 0) + weight * value);
      }
    }
    const scores = new Map<Zone, number>();
    for (const id of informative) {
      const zone = documents[id].zone;
      scores.set(zone, Math.max(scores.get(zone) ?? 0, similarities.get(id)!));
    }
    const [best, runnerUp] = [...scores].sort((a, b) => b[1] - a[1]);
    // Heuristic thresholds, not calibrated probabilities.
    if (!best) return undefined;
    const similarity = Math.min(1, best[1]);
    const margin = similarity - (runnerUp?.[1] ?? 0);
    return { zone: best[0], similarity, margin, confident: similarity >= 0.32 && margin >= 0.08 };
  };
}

export const rankZone = buildClassifier();

export function classifyZone(text: string): Zone | undefined {
  const match = rankZone(activityClauses(text).join(' '));
  return match?.confident ? match.zone : undefined;
}
