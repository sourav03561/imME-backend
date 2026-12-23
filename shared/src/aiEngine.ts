import { activityClauses, fold, actionWords, isObserver } from './activityText.js';
import { rankZone } from './zoneTfidf.js';
import { DZId, LanguageOption } from './types.js';

export interface AiInterpretationResult {
  suggestedZone: DZId;
  explanation: string;
  isSleep: boolean;
  needsClarification: boolean;
  clarificationQuestion?: string;
  clarificationOptions?: string[];
  extractedStartTime?: string;
  extractedEndTime?: string;
  extractedFollowingDay?: boolean;
  suggestedTimeCategory?: 'Play' | 'Work' | 'Rest' | 'Sleep';
}

function parseTimeToken(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|h)?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const min = parseInt(m[2] ?? '0', 10);
  const period = m[3]?.toLowerCase();
  if (period === 'pm' && hour < 12) hour += 12;
  if (period === 'am' && hour === 12) hour = 0;
  if (hour > 23 || min > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function hasKeyword(text: string, terms: string): boolean {
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${terms})(?=$|[^\\p{L}\\p{N}])`, 'u').test(text);
}

const AI_COPY: Record<
  LanguageOption,
  {
    sleep: string;
    roleOrganizer: string;
    roleParticipant: string;
    clarifyEventExplain: string;
    clarifyEventQuestion: string;
    clarifyFallbackQuestion: string;
    options: [string, string, string, string];
    zone8: string;
    zone2: string;
    zone3: string;
    zone1: string;
    zone4: string;
  }
> = {
  english: {
    sleep:
      'Sleeping is categorized under Zones 1 — Cave, Hunt & Grub, and tracked exclusively as Sleep in time analysis.',
    roleOrganizer:
      'Organizing, preparing, or volunteering to support others aligns with Zones 8 — May I Help You Euphoria.',
    roleParticipant:
      'Participating in a community event as an attendee aligns with Zones 3 — Me & You Rendezvous.',
    clarifyEventExplain:
      'Attending vs. organizing a community event spans different developmental zones (Zones 3 vs. Zones 8).',
    clarifyEventQuestion: 'What was your role?',
    clarifyFallbackQuestion: 'Which context best describes this activity?',
    options: ['Participant', 'Organizer or volunteer', 'Both', 'Other'],
    zone8:
      'Assisting, organizing, or sharing skills to benefit others maps to Zones 8 — May I Help You Euphoria.',
    zone2:
      'Work, finances, skill development, and household upkeep correspond to Zones 2 — Green Nests.',
    zone3: 'Shared time with friends, family, or a partner maps to Zones 3 — Me & You Rendezvous.',
    zone1:
      'Movement, meals, nourishment, and essential hygiene belong to Zones 1 — Cave, Hunt & Grub.',
    zone4:
      'Independent interests, hobbies, or self-directed reflection fit Zones 4 — All About Me.',
  },
  french: {
    sleep:
      'Le sommeil relève de Zone 1 — Caverne, Chasse & Repas, suivi exclusivement comme Sommeil.',
    roleOrganizer:
      'L’organisation ou le bénévolat pour autrui correspond à Zone 8 — Euphorie Puis-je Vous Aider.',
    roleParticipant: 'Participer à un événement relève de Zone 3 — Rendez-vous Moi & Toi.',
    clarifyEventExplain:
      'Participer ou organiser un événement couvre des zones distinctes (Zone 3 ou Zone 8).',
    clarifyEventQuestion: 'Quel était votre rôle ?',
    clarifyFallbackQuestion: 'Quel contexte décrit le mieux cette activité ?',
    options: ['Participant', 'Organisateur ou bénévole', 'Les deux', 'Autre'],
    zone8:
      'L’entraide et le partage de compétences relèvent de Zone 8 — Euphorie Puis-je Vous Aider.',
    zone2: 'Le travail, les finances et le foyer correspondent à Zone 2 — Nids Verts.',
    zone3: 'Le temps partagé avec proches ou amis correspond à Zone 3 — Rendez-vous Moi & Toi.',
    zone1:
      'Le mouvement physique, les repas et l’hygiène relèvent de Zone 1 — Caverne, Chasse & Repas.',
    zone4:
      'Les loisirs personnels et la réflexion autonome correspondent à Zone 4 — Tout Pour Moi.',
  },
  spanish: {
    sleep: 'Dormir pertenece a Zona 1 — Cueva, Caza y Sustento, y se registra solo como Sueño.',
    roleOrganizer:
      'Organizar o colaborar como voluntario corresponde a Zona 8 — Euforia de ¿Puedo Ayudarte?',
    roleParticipant: 'Asistir como participante conecta con Zona 3 — Encuentro Tú y Yo.',
    clarifyEventExplain: 'Asistir frente a organizar abarca distintas zonas (Zona 3 vs. Zona 8).',
    clarifyEventQuestion: '¿Cuál fue tu rol?',
    clarifyFallbackQuestion: '¿Qué contexto describe mejor esta actividad?',
    options: ['Participante', 'Organizador o voluntario', 'Ambos', 'Otro'],
    zone8: 'Ayudar u organizar para otros se asigna a Zona 8 — Euforia de ¿Puedo Ayudarte?',
    zone2: 'El trabajo, las finanzas y el hogar corresponden a Zona 2 — Nidos Verdes.',
    zone3:
      'El tiempo compartido con familia, amigos o pareja corresponde a Zona 3 — Encuentro Tú y Yo.',
    zone1:
      'El movimiento físico, las comidas y el cuidado básico pertenecen a Zona 1 — Cueva, Caza y Sustento.',
    zone4: 'Los pasatiempos e intereses personales encajan en Zona 4 — Todo Sobre Mí.',
  },
};

const activeZones = [1, 2, 3, 4, 8] as const;
type ActiveZone = (typeof activeZones)[number];
const zoneLabels: Record<LanguageOption, Record<ActiveZone, string>> = {
  english: {
    1: 'Exercise, meals or hygiene',
    2: 'Work, study or household tasks',
    3: 'Social time or attending an event',
    4: 'Personal time or hobbies',
    8: 'Helping or volunteering',
  },
  french: {
    1: 'Exercice, repas ou hygiène',
    2: 'Travail, études ou tâches ménagères',
    3: 'Vie sociale ou participation',
    4: 'Temps personnel ou loisirs',
    8: 'Entraide ou bénévolat',
  },
  spanish: {
    1: 'Ejercicio, comidas o higiene',
    2: 'Trabajo, estudios o tareas domésticas',
    3: 'Vida social o participación',
    4: 'Tiempo personal o pasatiempos',
    8: 'Ayuda o voluntariado',
  },
};

export function interpretActivityDescription(
  rawDescription: string,
  clarificationRole?: string,
  language: LanguageOption = 'english'
): AiInterpretationResult {
  const clauses = activityClauses(rawDescription);
  const text = clauses.join(' ');
  const actions = actionWords(text);
  const performed = actionWords(clauses.filter((clause) => !isObserver(clause)).join(' '));
  const copy = AI_COPY[language];

  const rangeMatch = rawDescription.match(
    /(?:from|de)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm|h)?)\s+(?:to|à|a|-)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm|h)?)/i
  );
  let extractedStartTime: string | undefined;
  let extractedEndTime: string | undefined;
  let extractedFollowingDay: boolean | undefined;

  if (rangeMatch) {
    const s = parseTimeToken(rangeMatch[1]);
    const e = parseTimeToken(rangeMatch[2]);
    if (s && e) {
      extractedStartTime = s;
      extractedEndTime = e;
      if (extractedEndTime <= extractedStartTime) extractedFollowingDay = true;
    }
  }

  const observer = clauses.some(isObserver);
  if (hasKeyword(performed, 'sleep|nap')) {
    return {
      suggestedZone: 1,
      explanation: copy.sleep,
      isSleep: true,
      needsClarification: false,
      extractedStartTime: extractedStartTime ?? '22:00',
      extractedEndTime: extractedEndTime ?? '06:00',
      extractedFollowingDay: extractedStartTime && extractedEndTime ? extractedFollowingDay : true,
      suggestedTimeCategory: 'Sleep',
    };
  }

  function suggest(zone: ActiveZone, explanation = copy[`zone${zone}`]): AiInterpretationResult {
    return {
      suggestedZone: zone,
      explanation,
      isSleep: false,
      needsClarification: false,
      suggestedTimeCategory: zone === 1 ? 'Rest' : zone === 2 || zone === 8 ? 'Work' : 'Play',
    };
  }

  const role = fold(clarificationRole ?? '').trim();
  const labels = zoneLabels[language];
  const chosen = activeZones.find((zone) => fold(labels[zone]) === role);
  if (chosen) return suggest(chosen);
  if (
    hasKeyword(
      role,
      'organizer|organisateur|organisatrice|organizador[a]?|volunteer|benevole|voluntari[oa]|both|les deux|ambos'
    )
  ) {
    return suggest(8, copy.roleOrganizer);
  }
  if (hasKeyword(role, 'participante?|attendee')) return suggest(3, copy.roleParticipant);

  const event = hasKeyword(
    text,
    'event|gathering|workshop|evenement|rassemblement|atelier|evento|taller|reunion comunitaria'
  );
  const participant = hasKeyword(
    text,
    'as a participant|just attended|only attended|spectator|en tant que participant|participe a|como participante|solo asisti|participe en'
  );
  const serviceActions = 'volunteer|mentor|donate|help|assist|tutor';
  const volunteer = hasKeyword(actions, serviceActions);
  const organizer = hasKeyword(actions, 'organize|organizer|organisateur|organizador[a]?');
  const social = hasKeyword(
    actions,
    'friend|family|partner|pareja|dinner with|lunch with|coffee with|met|concert|festival|chat|spoke|talked|dine|cena con|repas avec'
  );
  const report = hasKeyword(
    text,
    'report|research|project|article|rapport|projet|informe|proyecto|essay|study|studied'
  );

  // A volunteer may be the person being observed or a companion.
  const companion = hasKeyword(
    text,
    '(?:with|met|avec|con) (?:(?:a|the|some|my|un|une|des|los|una) )?(?:volunteers?|benevoles?|voluntari[oa]s?|mentor)'
  );
  if (report && (volunteer || observer)) return suggest(2);
  if (companion && hasKeyword(actions, 'meeting|work|study')) return suggest(2);
  if (companion && social) return suggest(3);
  if (participant && !volunteer && !organizer) return suggest(3, copy.roleParticipant);
  if (observer) {
    if (
      hasKeyword(
        text,
        'video|film|movie|documentary|online|television|youtube|pelicula|documentaire'
      )
    )
      return suggest(4);
    if (event || social || participant) return suggest(3, copy.roleParticipant);
  }
  if (!companion && (hasKeyword(performed, serviceActions) || (!observer && event && organizer))) {
    return suggest(8, event ? copy.roleOrganizer : copy.zone8);
  }

  if (event && !role) {
    return {
      suggestedZone: 3,
      explanation: copy.clarifyEventExplain,
      isSleep: false,
      needsClarification: true,
      clarificationQuestion: copy.clarifyEventQuestion,
      clarificationOptions: copy.options,
    };
  }

  if (hasKeyword(text, 'dinner with|lunch with|repas avec|cena con')) return suggest(3);
  const match = rankZone(text);
  const observingOthers =
    observer && (volunteer || hasKeyword(actions, 'sleep|nap|run|cook|teach|organize'));
  if (!observingOthers && !companion && match?.confident) return suggest(match.zone);

  // Use one unambiguous domain cue when the examples don't cover a phrase.
  const cues: ActiveZone[] = [];
  if (
    hasKeyword(
      actions,
      'work|project|meeting|study|bills|finance|projet|reunion|proyecto|report|bug|serveurs?|servers?'
    )
  )
    cues.push(2);
  if (social) cues.push(3);
  if (
    hasKeyword(
      actions,
      'walk|run|gym|exercise|breakfast|lunch|dinner|meal|cook|repas|desayuno|almuerzo|cena'
    )
  )
    cues.push(1);
  if (!observingOthers && !companion && !match && cues.length === 1) return suggest(cues[0]);

  const tentative = observingOthers || companion ? 4 : (match?.zone ?? cues[0] ?? 4);
  if (role) return suggest(tentative);
  return {
    suggestedZone: tentative,
    explanation: copy.clarifyFallbackQuestion,
    isSleep: false,
    needsClarification: true,
    clarificationQuestion: copy.clarifyFallbackQuestion,
    clarificationOptions: activeZones.map((zone) => labels[zone]),
  };
}
