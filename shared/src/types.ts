export type GenderIdentityOption =
  | 'male-man'
  | 'transgender-man'
  | 'masculine-nonbinary'
  | 'nonbinary'
  | 'bigender'
  | 'genderfluid'
  | 'feminine-nonbinary'
  | 'transgender-woman'
  | 'female-woman'
  | 'agender'
  | 'another-identity'
  | 'no-preference'
  | 'prefer-not-to-say';

export interface GenderProfile {
  sliderPosition: number | null;
  confirmedIdentity: GenderIdentityOption | null;
  selfDescription: string;
  confirmed: boolean;
}

export type DisabilityStatus = 'yes' | 'no' | 'prefer-not' | null;

export interface DisabilityCategoryState {
  status: DisabilityStatus;
  conditions: string[];
  otherText: string;
  personalDescription: string;
}

export interface DisabilityProfile {
  mind: DisabilityCategoryState;
  body: DisabilityCategoryState;
  brain: DisabilityCategoryState;
  skipped: boolean;
}

export type EmotionKey = 'happy' | 'sad' | 'scared' | 'angry';
export type FaceSourceType = 'emoji' | 'illustrated' | 'photo';

export interface FaceBankEntry {
  emotion: EmotionKey;
  faceType: FaceSourceType;
  faceValue: string; // emoji char, illustrated preset id, or Backblaze B2 object key
  initialRating: number | null;
  confirmed: boolean;
}

export type LanguageOption = 'english' | 'french' | 'spanish';

export type ThemeOption =
  | 'emerald'
  | 'midnight'
  | 'obsidian'
  | 'ocean'
  | 'daylight'
  | 'sand';

export interface UserProfile {
  id: string;
  isDemo: boolean;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  countryCode: string;
  dateOfBirth: string;
  photoObjectKey: string | null;
  photoDataUrl?: string | null;
  language?: LanguageOption | null;
  theme?: ThemeOption | null;
  gender: GenderProfile;
  disability: DisabilityProfile;
  faceBank: Record<EmotionKey, FaceBankEntry>;
  profileCompletedAt: string | null;
}

export type DZId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface DevelopmentalZoneMeta {
  id: DZId;
  name: string;
  shortName: string;
  color: string;
  activities: string[];
  pending?: boolean;
  provisional?: boolean;
}

export type TimeCategory = 'Play' | 'Work' | 'Rest' | 'Sleep';

export type RelationshipType =
  | 'Family'
  | 'Friend'
  | 'Partner'
  | 'Colleague'
  | 'Acquaintance'
  | 'Stranger'
  | 'Other';

export interface PersonEntry {
  id: string;
  name: string;
  relationship: RelationshipType;
  notes: string;
}

export type EnvironmentType = 'Indoor' | 'Outdoor' | 'Virtual' | 'Mixed';

export type BMBKey = 'Brain' | 'Mind' | 'Body';
export type SenseKey = 'Sound' | 'Scent' | 'Sight' | 'Taste' | 'Touch';
export type AwarenessKey = 'mindLESS' | 'MINDfull';

export interface WeighingScaleRating {
  i: number | null;
  m: number | null;
}

export interface ActivityRecord {
  id: string;
  status: 'saved' | 'draft';
  name?: string;
  description: string;
  clarification?: {
    question: string;
    role: string;
    additionalContext: string;
  };
  developmentalZone: DZId;
  aiSuggestedZone?: DZId;
  aiExplanation?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  followingDay: boolean;
  endDate: string; // YYYY-MM-DD
  durationMinutes: number;
  isSleep: boolean;
  peopleMode: 'alone' | 'with-others' | null;
  people: PersonEntry[];
  environment: {
    placeName: string;
    type: EnvironmentType | null;
    surroundings: string;
  };
  cms1: BMBKey[];
  cms2: {
    childlike: number;
    teenlike: number;
    adultlike: number;
    touched: boolean;
  };
  cms3: TimeCategory | null;
  cms4: {
    selected: SenseKey[];
    unanswered: boolean;
  };
  cms5: Record<EmotionKey, number | null>;
  cms6: AwarenessKey[];
  cms6Spectrum?: number | null;
  contributions?: WeighingScaleRating;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type TimePeriodFilter = 'Today' | 'Week' | 'Month' | 'Year' | 'Custom';
