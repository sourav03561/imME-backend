import { classifyZone } from './zoneTfidf.js';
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
    fallback: string;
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
    zone8: 'Assisting, organizing, or sharing skills to benefit others maps to Zones 8 — May I Help You Euphoria.',
    zone2: 'Work, finances, skill development, and household upkeep correspond to Zones 2 — Green Nests.',
    zone3: 'Shared time with friends, family, or a partner maps to Zones 3 — Me & You Rendezvous.',
    zone1: 'Movement, meals, nourishment, and essential hygiene belong to Zones 1 — Cave, Hunt & Grub.',
    zone4: 'Independent interests, hobbies, or self-directed reflection fit Zones 4 — All About Me.',
    fallback: 'This appears to be a self-directed personal activity under Zones 4 — All About Me.',
  },
  french: {
    sleep: 'Le sommeil relève de Zone 1 — Caverne, Chasse & Repas, suivi exclusivement comme Sommeil.',
    roleOrganizer: 'L’organisation ou le bénévolat pour autrui correspond à Zone 8 — Euphorie Puis-je Vous Aider.',
    roleParticipant: 'Participer à un événement relève de Zone 3 — Rendez-vous Moi & Toi.',
    clarifyEventExplain: 'Participer ou organiser un événement couvre des zones distinctes (Zone 3 ou Zone 8).',
    clarifyEventQuestion: 'Quel était votre rôle ?',
    clarifyFallbackQuestion: 'Quel contexte décrit le mieux cette activité ?',
    options: ['Participant', 'Organisateur ou bénévole', 'Les deux', 'Autre'],
    zone8: 'L’entraide et le partage de compétences relèvent de Zone 8 — Euphorie Puis-je Vous Aider.',
    zone2: 'Le travail, les finances et le foyer correspondent à Zone 2 — Nids Verts.',
    zone3: 'Le temps partagé avec proches ou amis correspond à Zone 3 — Rendez-vous Moi & Toi.',
    zone1: 'Le mouvement physique, les repas et l’hygiène relèvent de Zone 1 — Caverne, Chasse & Repas.',
    zone4: 'Les loisirs personnels et la réflexion autonome correspondent à Zone 4 — Tout Pour Moi.',
    fallback: 'Activité personnelle autonome suggérée sous Zone 4 — Tout Pour Moi.',
  },
  spanish: {
    sleep: 'Dormir pertenece a Zona 1 — Cueva, Caza y Sustento, y se registra solo como Sueño.',
    roleOrganizer: 'Organizar o colaborar como voluntario corresponde a Zona 8 — Euforia de ¿Puedo Ayudarte?',
    roleParticipant: 'Asistir como participante conecta con Zona 3 — Encuentro Tú y Yo.',
    clarifyEventExplain: 'Asistir frente a organizar abarca distintas zonas (Zona 3 vs. Zona 8).',
    clarifyEventQuestion: '¿Cuál fue tu rol?',
    clarifyFallbackQuestion: '¿Qué contexto describe mejor esta actividad?',
    options: ['Participante', 'Organizador o voluntario', 'Ambos', 'Otro'],
    zone8: 'Ayudar u organizar para otros se asigna a Zona 8 — Euforia de ¿Puedo Ayudarte?',
    zone2: 'El trabajo, las finanzas y el hogar corresponden a Zona 2 — Nidos Verdes.',
    zone3: 'El tiempo compartido con familia, amigos o pareja corresponde a Zona 3 — Encuentro Tú y Yo.',
    zone1: 'El movimiento físico, las comidas y el cuidado básico pertenecen a Zona 1 — Cueva, Caza y Sustento.',
    zone4: 'Los pasatiempos e intereses personales encajan en Zona 4 — Todo Sobre Mí.',
    fallback: 'Actividad personal autónoma sugerida bajo Zona 4 — Todo Sobre Mí.',
  },
};

export function interpretActivityDescription(
  rawDescription: string,
  clarificationRole?: string,
  language: LanguageOption = 'english'
): AiInterpretationResult {
  const text = rawDescription.toLowerCase().trim();
  const copy = AI_COPY[language];

  const rangeMatch = text.match(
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

  if (hasKeyword(text, 'sleep|slept|sleeping|nap|napped|dormir|dormi|dormí|sommeil|sieste|sueño|siesta')) {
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

  if (clarificationRole) {
    const normalized = clarificationRole.toLowerCase();
    if (
      normalized.includes('organizer') ||
      normalized.includes('organisateur') ||
      normalized.includes('organizador') ||
      normalized.includes('volunteer') ||
      normalized.includes('bénévole') ||
      normalized.includes('voluntario') ||
      normalized === 'both' ||
      normalized === 'les deux' ||
      normalized === 'ambos'
    ) {
      return { suggestedZone: 8, explanation: copy.roleOrganizer, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Work' };
    }
    if (normalized.includes('participant') || normalized.includes('participante')) {
      return { suggestedZone: 3, explanation: copy.roleParticipant, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Play' };
    }
  }

  const mentionsEvent = hasKeyword(text, 'community event|event|gathering|workshop|événement|rassemblement|atelier|evento|reunión|taller');
  const explicitVolunteer = hasKeyword(
    text,
    'volunteer(?:s|ed|ing)?|helped organize|mentor|bénévole|bénévolat|voluntario|voluntariado'
  );
  const explicitParticipant = hasKeyword(text, 'as a participant|just attended|spectator|en tant que participant|como participante');

  if (mentionsEvent && !explicitVolunteer && hasKeyword(text, 'organized|organised|organizing|organising|organizer|organisateur|organisé|organizador|organicé')) {
    return { suggestedZone: 8, explanation: copy.roleOrganizer, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Work' };
  }
  if (mentionsEvent && explicitParticipant && !explicitVolunteer) {
    return { suggestedZone: 3, explanation: copy.roleParticipant, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Play' };
  }

  if (mentionsEvent && !explicitVolunteer && !explicitParticipant && !clarificationRole) {
    return {
      suggestedZone: 3,
      explanation: copy.clarifyEventExplain,
      isSleep: false,
      needsClarification: true,
      clarificationQuestion: copy.clarifyEventQuestion,
      clarificationOptions: copy.options,
    };
  }

  if (explicitVolunteer || hasKeyword(text, 'helped|helping|donated|aidé|ayudé')) {
    return { suggestedZone: 8, explanation: copy.zone8, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Work' };
  }

  const zone = classifyZone(text);
  if (zone !== undefined) {
    return {
      suggestedZone: zone,
      explanation: copy[`zone${zone}`],
      isSleep: false,
      needsClarification: false,
      suggestedTimeCategory: zone === 1 ? 'Rest' : zone === 2 || zone === 8 ? 'Work' : 'Play',
    };
  }

  // Keep the previous keyword rules for weak or ambiguous matches.
  if (hasKeyword(text, 'work|worked|working|project|meeting|study|studied|bills|finance|travail|projet|réunion|étudier|trabajo|proyecto|reunión|estudiar')) {
    return { suggestedZone: 2, explanation: copy.zone2, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Work' };
  }

  if (hasKeyword(text, 'friend|friends|family|partner|dinner with|lunch with|ami|amis|famille|amigo|amigos|familia')) {
    return { suggestedZone: 3, explanation: copy.zone3, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Play' };
  }

  if (hasKeyword(text, 'walk|walked|run|gym|exercise|breakfast|lunch|dinner|meal|cook|marche|repas|caminar|desayuno|almuerzo|cena')) {
    return { suggestedZone: 1, explanation: copy.zone1, isSleep: false, needsClarification: false, suggestedTimeCategory: 'Rest' };
  }

  return {
    suggestedZone: 4,
    explanation: text.split(/\s+/).length <= 3 ? copy.fallback : copy.zone4,
    isSleep: false,
    needsClarification: text.split(/\s+/).length <= 3,
    clarificationQuestion: copy.clarifyFallbackQuestion,
    clarificationOptions: copy.options,
    suggestedTimeCategory: 'Play',
  };
}
