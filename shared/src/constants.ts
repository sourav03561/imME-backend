import {
  DZId,
  DevelopmentalZoneMeta,
  EmotionKey,
  EnvironmentType,
  GenderIdentityOption,
  LanguageOption,
  RelationshipType,
  SenseKey,
  ThemeOption,
  TimeCategory,
} from './types.js';

export const DEVELOPMENTAL_ZONES: DevelopmentalZoneMeta[] = [
  {
    id: 1,
    name: 'Cave, Hunt & Grub',
    shortName: 'Zones 1 · Cave, Hunt & Grub',
    color: '#D5A05A',
    activities: [
      'Preparing or eating meals.',
      'Sleeping.',
      'Maintaining essential hygiene.',
      'Physical activity.',
    ],
  },
  {
    id: 2,
    name: 'Green Nests',
    shortName: 'Zones 2 · Green Nests',
    color: '#65A775',
    activities: [
      'Working or seeking employment.',
      'Managing finances and paying bills.',
      'Learning or developing skills.',
      'Maintaining shelter and household resources.',
    ],
  },
  {
    id: 3,
    name: 'Me & You Rendezvous',
    shortName: 'Zones 3 · Me & You Rendezvous',
    color: '#D783A0',
    activities: [
      'Spending time with family or friends.',
      'Dating or spending time with a partner.',
      'Attending community events as a participant.',
      'Socializing or networking with others.',
    ],
  },
  {
    id: 4,
    name: 'All About Me',
    shortName: 'Zones 4 · All About Me',
    color: '#9B85CC',
    activities: [
      'Pursuing personal interests independently.',
      'Practicing hobbies.',
      'Personal grooming and presentation.',
      'Exploring personal goals and preferences.',
    ],
  },
  {
    id: 5,
    name: 'Curious Monkey Gravitational Pull',
    shortName: 'Zones 5 · Curious Monkey Gravitational Pull',
    color: '#E5A478',
    activities: [],
    pending: true,
  },
  {
    id: 6,
    name: 'Craving Beauty',
    shortName: 'Zones 6 · Craving Beauty',
    color: '#65B6AE',
    activities: [],
    pending: true,
  },
  {
    id: 7,
    name: 'Lateral to #4',
    shortName: 'Zones 7 · Lateral to #4',
    color: '#858BC7',
    activities: [],
    pending: true,
    provisional: true,
  },
  {
    id: 8,
    name: 'May I Help You Euphoria',
    shortName: 'Zones 8 · May I Help You Euphoria',
    color: '#6DAACD',
    activities: [
      'Volunteering to organize or deliver community events.',
      'Helping prepare, set up or clean up community events.',
      'Providing assistance, resources or services to others.',
      'Teaching, mentoring or sharing skills to benefit others.',
    ],
  },
];

export const LOCKED_DEVELOPMENTAL_ZONES: readonly DZId[] = [5, 6, 7];
export const ACTIVE_DEVELOPMENTAL_ZONES: readonly DZId[] = [1, 2, 3, 4, 8];

export const DZ_MAP = Object.fromEntries(
  DEVELOPMENTAL_ZONES.map((z) => [z.id, z])
) as Record<DZId, DevelopmentalZoneMeta>;

export interface ThemeMeta {
  id: ThemeOption;
  mode: 'dark' | 'light';
  swatches: {
    outer: string;
    bg: string;
    secondary: string;
    card: string;
    elevated: string;
    accent: string;
    accent2: string;
    onAccent: string;
    text: string;
    text2: string;
    muted: string;
    border: string;
    danger: string;
  };
}

export const DEFAULT_THEME: ThemeOption = 'emerald';

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'emerald',
    mode: 'dark',
    swatches: {
      outer: '#02070A',
      bg: '#050D12',
      secondary: '#091B20',
      card: '#10252B',
      elevated: '#19363D',
      accent: '#00E5A0',
      accent2: '#00BFA5',
      onAccent: '#050D12',
      text: '#F5F8FA',
      text2: '#94A8AE',
      muted: '#647C85',
      border: '#254047',
      danger: '#E78F89',
    },
  },
  {
    id: 'midnight',
    mode: 'dark',
    swatches: {
      outer: '#05060D',
      bg: '#0A0D16',
      secondary: '#111626',
      card: '#171E32',
      elevated: '#212A45',
      accent: '#818CF8',
      accent2: '#38BDF8',
      onAccent: '#070A14',
      text: '#F1F5F9',
      text2: '#A3B1CC',
      muted: '#6E7E9C',
      border: '#2A3554',
      danger: '#F87171',
    },
  },
  {
    id: 'obsidian',
    mode: 'dark',
    swatches: {
      outer: '#070708',
      bg: '#0E0E11',
      secondary: '#16161B',
      card: '#1E1F26',
      elevated: '#292A33',
      accent: '#F5B942',
      accent2: '#E09132',
      onAccent: '#0E0E11',
      text: '#F7F5F0',
      text2: '#B3AEA4',
      muted: '#7A756B',
      border: '#32333D',
      danger: '#EF8078',
    },
  },
  {
    id: 'ocean',
    mode: 'dark',
    swatches: {
      outer: '#040A12',
      bg: '#071320',
      secondary: '#0D1E33',
      card: '#132842',
      elevated: '#1B3759',
      accent: '#38BDF8',
      accent2: '#2DD4BF',
      onAccent: '#061320',
      text: '#F0F7FF',
      text2: '#9AB4D0',
      muted: '#627F9E',
      border: '#244166',
      danger: '#F48484',
    },
  },
  {
    id: 'daylight',
    mode: 'light',
    swatches: {
      outer: '#E3ECEF',
      bg: '#F4F8F9',
      secondary: '#E8F0F2',
      card: '#FFFFFF',
      elevated: '#DCE8EC',
      accent: '#00996E',
      accent2: '#007F6B',
      onAccent: '#FFFFFF',
      text: '#0F1F26',
      text2: '#486069',
      muted: '#708790',
      border: '#CFE0E5',
      danger: '#C94A4A',
    },
  },
  {
    id: 'sand',
    mode: 'light',
    swatches: {
      outer: '#EAE3D8',
      bg: '#FAF7F2',
      secondary: '#F1EAE0',
      card: '#FFFFFF',
      elevated: '#E8DFD1',
      accent: '#C95D3A',
      accent2: '#B04A28',
      onAccent: '#FFFFFF',
      text: '#241D18',
      text2: '#63584F',
      muted: '#8A7E74',
      border: '#DED3C4',
      danger: '#C44545',
    },
  },
];

export const EMOTION_KEYS: EmotionKey[] = ['happy', 'sad', 'scared', 'angry'];

export const EMOTION_META: Record<
  EmotionKey,
  {
    key: EmotionKey;
    label: string;
    color: string;
    emojis: string[];
    illustratedPresets: { id: string; label: string }[];
  }
> = {
  happy: {
    key: 'happy',
    label: 'Happy',
    color: '#F0C85D',
    emojis: ['🙂', '😊', '😀', '😄', '😁'],
    illustratedPresets: [
      { id: 'ill-happy-1', label: 'Soft Smile' },
      { id: 'ill-happy-2', label: 'Warm Beam' },
      { id: 'ill-happy-3', label: 'Bright Joy' },
    ],
  },
  sad: {
    key: 'sad',
    label: 'Sad',
    color: '#80B9E9',
    emojis: ['🙁', '😔', '😞', '😢', '😭'],
    illustratedPresets: [
      { id: 'ill-sad-1', label: 'Quiet Down' },
      { id: 'ill-sad-2', label: 'Heavy Brow' },
      { id: 'ill-sad-3', label: 'Tearful' },
    ],
  },
  scared: {
    key: 'scared',
    label: 'Scared',
    color: '#B6A0E5',
    emojis: ['😟', '😧', '😨', '😰', '😱'],
    illustratedPresets: [
      { id: 'ill-scared-1', label: 'Uncertain' },
      { id: 'ill-scared-2', label: 'Tense Alert' },
      { id: 'ill-scared-3', label: 'Startled' },
    ],
  },
  angry: {
    key: 'angry',
    label: 'Angry',
    color: '#E78F89',
    emojis: ['😒', '😠', '😤', '😡', '🤬'],
    illustratedPresets: [
      { id: 'ill-angry-1', label: 'Irritated' },
      { id: 'ill-angry-2', label: 'Firm Brow' },
      { id: 'ill-angry-3', label: 'Intense' },
    ],
  },
};

export const TIME_CATEGORY_COLORS: Record<TimeCategory, string> = {
  Play: '#00E5A0',
  Work: '#65A775',
  Rest: '#80B9E9',
  Sleep: '#9B85CC',
};

export const GENDER_IDENTITIES: GenderIdentityOption[] = [
  'male-man',
  'transgender-man',
  'masculine-nonbinary',
  'nonbinary',
  'bigender',
  'genderfluid',
  'feminine-nonbinary',
  'transgender-woman',
  'female-woman',
  'agender',
  'another-identity',
  'no-preference',
  'prefer-not-to-say',
];

export const RELATIONSHIP_OPTIONS: RelationshipType[] = [
  'Family',
  'Friend',
  'Partner',
  'Colleague',
  'Acquaintance',
  'Stranger',
  'Other',
];

export const ENVIRONMENT_TYPES: EnvironmentType[] = ['Indoor', 'Outdoor', 'Virtual', 'Mixed'];
export const SENSES_LIST: SenseKey[] = ['Sound', 'Scent', 'Sight', 'Taste', 'Touch'];

export const GENDER_SPECTRUM_IDENTITIES: { id: GenderIdentityOption; label: string }[] = [
  { id: 'male-man', label: 'Man / Male' },
  { id: 'transgender-man', label: 'Transgender Man' },
  { id: 'masculine-nonbinary', label: 'Masculine Nonbinary' },
  { id: 'nonbinary', label: 'Nonbinary' },
  { id: 'bigender', label: 'Bigender' },
  { id: 'genderfluid', label: 'Genderfluid' },
  { id: 'feminine-nonbinary', label: 'Feminine Nonbinary' },
  { id: 'transgender-woman', label: 'Transgender Woman' },
  { id: 'female-woman', label: 'Woman / Female' },
];

export const GENDER_ADDITIONAL_IDENTITIES: {
  id: GenderIdentityOption;
  label: string;
  requiresInput?: boolean;
}[] = [
  { id: 'agender', label: 'Agender' },
  { id: 'another-identity', label: 'Another identity', requiresInput: true },
  { id: 'no-preference', label: 'No preference' },
  { id: 'prefer-not-to-say', label: 'Prefer not to say' },
];

export const GENDER_IDENTITY_OPTIONS = [
  ...GENDER_SPECTRUM_IDENTITIES,
  ...GENDER_ADDITIONAL_IDENTITIES,
];

export function getGenderIdentityLabel(
  id: GenderIdentityOption | string | null,
  selfDescription?: string
): string {
  if (!id) return 'Not specified';
  if (id === 'non-binary') return 'Nonbinary';
  if (id === 'another-identity' && selfDescription?.trim()) {
    return selfDescription.trim();
  }
  return GENDER_IDENTITY_OPTIONS.find((o) => o.id === id)?.label || 'Not specified';
}

export const DISABILITY_CATEGORIES = {
  mind: {
    key: 'mind' as const,
    title: 'MIND',
    subtitle: 'Conditions that affect mental or psychological functioning.',
    accent: '#00BFA5',
    conditions: [
      'Depression',
      'Post-traumatic stress disorder (PTSD)',
      'Bipolar disorder',
      'Schizophrenia spectrum disorders',
      'Other — self-describe',
    ],
  },
  body: {
    key: 'body' as const,
    title: 'BODY',
    subtitle: 'Conditions that affect physical or sensory functioning.',
    accent: '#F0C85D',
    conditions: [
      'Mobility impairments',
      'Chronic pain conditions',
      'Hearing impairments',
      'Vision impairments',
      'Chronic physical illnesses',
      'Other — self-describe',
    ],
  },
  brain: {
    key: 'brain' as const,
    title: 'BRAIN',
    subtitle: 'Conditions that affect neurological, developmental or cognitive functioning.',
    accent: '#B6A0E5',
    conditions: [
      'ADHD',
      'Autism spectrum disorder',
      'Learning disabilities',
      'Epilepsy / seizure disorders',
      'Intellectual disabilities',
      'Other — self-describe',
    ],
  },
};

export const COUNTRY_CODES = [
  { code: '+1', label: 'US / CA (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+91', label: 'IN (+91)' },
  { code: '+61', label: 'AU (+61)' },
  { code: '+49', label: 'DE (+49)' },
  { code: '+33', label: 'FR (+33)' },
  { code: '+81', label: 'JP (+81)' },
];

export const EXAMPLE_ACTIVITIES: { name: string; description: string }[] = [
  { name: 'Morning walk', description: 'I went for a morning walk.' },
  { name: 'Dinner with friends', description: 'I had dinner with my friends.' },
  { name: 'Project work', description: 'I worked on a project.' },
  { name: 'Community volunteering', description: 'I helped organize a community event.' },
  { name: 'Overnight sleep', description: 'I slept from 10 PM to 6 AM.' },
  { name: 'Community event', description: 'I attended a community event.' },
];

export const LANGUAGE_OPTIONS: {
  id: LanguageOption;
  label: string;
  nativeLabel: string;
}[] = [
  { id: 'english', label: 'English', nativeLabel: 'English' },
  { id: 'french', label: 'French', nativeLabel: 'Français' },
  { id: 'spanish', label: 'Spanish', nativeLabel: 'Español' },
];

export function getLanguageLabel(language?: LanguageOption | null): string {
  const match = LANGUAGE_OPTIONS.find((opt) => opt.id === language);
  return match ? match.label : 'Not selected';
}
