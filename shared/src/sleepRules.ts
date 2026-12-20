import { DZ_MAP, LOCKED_DEVELOPMENTAL_ZONES } from './constants.js';
import { ActivityRecord, DZId } from './types.js';

export function isLockedZone(zoneId: DZId): boolean {
  return LOCKED_DEVELOPMENTAL_ZONES.includes(zoneId) || Boolean(DZ_MAP[zoneId]?.pending);
}

export function isSleepActivity(
  activity: Pick<ActivityRecord, 'isSleep' | 'cms3'>
): boolean {
  return Boolean(activity.isSleep || activity.cms3 === 'Sleep');
}

/**
 * Enforces imME's Special Sleep Rule:
 * - Sleep always belongs to Zones 1 (Cave, Hunt & Grub) and CMS 3 = Sleep.
 * - Sleep skips People, Environment, GEAR/Size/Senses/Face/Spectrum, and i & m Weighing Scale.
 * - Skipped elements must never be filled with zero ratings.
 */
export function normalizeActivityForSleep(activity: ActivityRecord): ActivityRecord {
  if (!isSleepActivity(activity)) {
    return activity;
  }

  return {
    ...activity,
    isSleep: true,
    developmentalZone: 1,
    cms3: 'Sleep',
    peopleMode: null,
    people: [],
    environment: {
      placeName: '',
      type: null,
      surroundings: '',
    },
    cms1: [],
    cms2: {
      childlike: 34,
      teenlike: 33,
      adultlike: 33,
      touched: false,
    },
    cms4: {
      selected: [],
      unanswered: true,
    },
    cms5: {
      happy: null,
      sad: null,
      scared: null,
      angry: null,
    },
    cms6: [],
    cms6Spectrum: null,
    contributions: {
      i: null,
      m: null,
    },
  };
}
