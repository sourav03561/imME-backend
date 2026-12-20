import { isSleepActivity } from './sleepRules.js';
import { getOffsetDateStr, getTodayDateStr } from './timeUtils.js';
import {
  ActivityRecord,
  AwarenessKey,
  BMBKey,
  DZId,
  EmotionKey,
  RelationshipType,
  SenseKey,
  TimeCategory,
  TimePeriodFilter,
} from './types.js';

export function filterActivitiesByPeriod(
  activities: ActivityRecord[],
  period: TimePeriodFilter,
  customStart?: string,
  customEnd?: string,
  zoneFilter?: DZId | 'all'
): ActivityRecord[] {
  const saved = activities.filter((a) => a.status === 'saved');
  const today = getTodayDateStr();

  let startBound = '0000-01-01';
  let endBound = '9999-12-31';

  if (period === 'Today') {
    startBound = today;
    endBound = today;
  } else if (period === 'Week') {
    startBound = getOffsetDateStr(-6);
    endBound = today;
  } else if (period === 'Month') {
    startBound = getOffsetDateStr(-29);
    endBound = today;
  } else if (period === 'Year') {
    startBound = getOffsetDateStr(-364);
    endBound = today;
  } else if (period === 'Custom') {
    startBound = customStart || '0000-01-01';
    endBound = customEnd || '9999-12-31';
  }

  return saved.filter((act) => {
    const matchDate =
      period === 'Today'
        ? act.date === today || (act.followingDay && act.endDate === today)
        : (act.date >= startBound && act.date <= endBound) ||
          (act.endDate >= startBound && act.endDate <= endBound);
    const matchZone = !zoneFilter || zoneFilter === 'all' || act.developmentalZone === zoneFilter;
    return matchDate && matchZone;
  });
}

export interface DashboardSummary {
  totalMinutes: number;
  activityCount: number;
  wakingMinutes: number;
  sleepMinutes: number;
  timeBreakdown: Record<TimeCategory, number>;
  wakingActivities: ActivityRecord[];
  coinBreakdown: { zoneId: DZId; count: number; minutes: number }[];
  bmbCounts: Record<BMBKey, number>;
  ageExperienceAvg: { childlike: number; teenlike: number; adultlike: number; sampleCount: number };
  sensesCounts: Record<SenseKey, number>;
  emotionSeries: {
    label: string;
    date: string;
    happy: number | null;
    sad: number | null;
    scared: number | null;
    angry: number | null;
  }[];
  awarenessCounts: Record<AwarenessKey, number>;
  peopleStats: {
    aloneCount: number;
    withOthersCount: number;
    relationships: { relationship: RelationshipType; count: number }[];
  };
  environmentStats: {
    types: { type: string; count: number }[];
    places: { place: string; count: number }[];
  };
  contributionsStats: {
    sampleCount: number;
    totalI: number;
    totalM: number;
    avgI: number;
    avgM: number;
    shareI: number;
    shareM: number;
    series: {
      label: string;
      fullName: string;
      date: string;
      rawDate: string;
      startTime: string;
      endTime: string;
      followingDay: boolean;
      zoneId: DZId;
      cms3: TimeCategory | null;
      i: number;
      m: number;
    }[];
  };
}

export function computeAnalytics(activities: ActivityRecord[]): DashboardSummary {
  let totalMinutes = 0;
  let wakingMinutes = 0;
  let sleepMinutes = 0;

  const timeBreakdown: Record<TimeCategory, number> = { Play: 0, Work: 0, Rest: 0, Sleep: 0 };
  const coinMap = new Map<DZId, { count: number; minutes: number }>();
  for (let z = 1; z <= 8; z++) coinMap.set(z as DZId, { count: 0, minutes: 0 });

  const bmbCounts: Record<BMBKey, number> = { Brain: 0, Mind: 0, Body: 0 };
  let childSum = 0;
  let teenSum = 0;
  let adultSum = 0;
  let ageSampleCount = 0;

  const sensesCounts: Record<SenseKey, number> = {
    Sound: 0,
    Scent: 0,
    Sight: 0,
    Taste: 0,
    Touch: 0,
  };
  const awarenessCounts: Record<AwarenessKey, number> = { mindLESS: 0, MINDfull: 0 };

  let aloneCount = 0;
  let withOthersCount = 0;
  const relMap = new Map<RelationshipType, number>();
  const envTypeMap = new Map<string, number>();
  const placeMap = new Map<string, number>();

  let totalI = 0;
  let totalM = 0;
  let imSampleCount = 0;
  const wakingActivities: ActivityRecord[] = [];

  for (const act of activities) {
    totalMinutes += act.durationMinutes;

    if (isSleepActivity(act)) {
      sleepMinutes += act.durationMinutes;
      timeBreakdown.Sleep += act.durationMinutes;
      continue;
    }

    wakingActivities.push(act);
    wakingMinutes += act.durationMinutes;
    if (act.cms3) timeBreakdown[act.cms3] += act.durationMinutes;

    const coinEntry = coinMap.get(act.developmentalZone)!;
    coinEntry.count += 1;
    coinEntry.minutes += act.durationMinutes;

    for (const b of act.cms1) bmbCounts[b] += 1;

    if (act.cms2.touched) {
      childSum += act.cms2.childlike;
      teenSum += act.cms2.teenlike;
      adultSum += act.cms2.adultlike;
      ageSampleCount += 1;
    }

    if (!act.cms4.unanswered) {
      for (const s of act.cms4.selected) sensesCounts[s] += 1;
    }

    for (const aw of act.cms6) awarenessCounts[aw] += 1;

    if (act.peopleMode === 'alone') {
      aloneCount += 1;
    } else if (act.peopleMode === 'with-others') {
      withOthersCount += 1;
      for (const p of act.people) {
        relMap.set(p.relationship, (relMap.get(p.relationship) ?? 0) + 1);
      }
    }

    if (act.environment.type) {
      envTypeMap.set(act.environment.type, (envTypeMap.get(act.environment.type) ?? 0) + 1);
    }
    if (act.environment.placeName.trim()) {
      const place = act.environment.placeName.trim();
      placeMap.set(place, (placeMap.get(place) ?? 0) + 1);
    }

    const contribI = act.contributions?.i ?? null;
    const contribM = act.contributions?.m ?? null;
    if (contribI !== null && contribM !== null) {
      totalI += contribI;
      totalM += contribM;
      imSampleCount += 1;
    }
  }

  const sortedWaking = [...wakingActivities].sort((a, b) =>
    `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)
  );

  const emotionSeries = sortedWaking
    .filter((a) => (['happy', 'sad', 'scared', 'angry'] as EmotionKey[]).some((k) => a.cms5[k] !== null))
    .map((a) => {
      const base = a.name || a.description;
      return {
        label: base.slice(0, 14) + (base.length > 14 ? '…' : ''),
        date: `${a.date.slice(5)} ${a.startTime}`,
        happy: a.cms5.happy,
        sad: a.cms5.sad,
        scared: a.cms5.scared,
        angry: a.cms5.angry,
      };
    });

  const contributionsSeries = sortedWaking
    .filter((a) => a.contributions?.i != null && a.contributions?.m != null)
    .map((a) => {
      const base = a.name || a.description;
      return {
        label: base.slice(0, 14) + (base.length > 14 ? '…' : ''),
        fullName: base,
        date: `${a.date.slice(5)} ${a.startTime}`,
        rawDate: a.date,
        startTime: a.startTime,
        endTime: a.endTime,
        followingDay: a.followingDay,
        zoneId: a.developmentalZone,
        cms3: a.cms3,
        i: a.contributions!.i!,
        m: a.contributions!.m!,
      };
    });

  const combinedIM = totalI + totalM;
  const shareI = combinedIM > 0 ? Math.round((totalI / combinedIM) * 100) : 50;
  const shareM = combinedIM > 0 ? 100 - shareI : 50;

  return {
    totalMinutes,
    activityCount: activities.length,
    wakingMinutes,
    sleepMinutes,
    timeBreakdown,
    wakingActivities,
    coinBreakdown: Array.from(coinMap.entries()).map(([zoneId, val]) => ({
      zoneId,
      count: val.count,
      minutes: val.minutes,
    })),
    bmbCounts,
    ageExperienceAvg: {
      childlike: ageSampleCount ? Math.round(childSum / ageSampleCount) : 0,
      teenlike: ageSampleCount ? Math.round(teenSum / ageSampleCount) : 0,
      adultlike: ageSampleCount ? Math.round(adultSum / ageSampleCount) : 0,
      sampleCount: ageSampleCount,
    },
    sensesCounts,
    emotionSeries,
    awarenessCounts,
    peopleStats: {
      aloneCount,
      withOthersCount,
      relationships: Array.from(relMap.entries())
        .map(([relationship, count]) => ({ relationship, count }))
        .sort((a, b) => b.count - a.count),
    },
    environmentStats: {
      types: Array.from(envTypeMap.entries())
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count),
      places: Array.from(placeMap.entries())
        .map(([place, count]) => ({ place, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    },
    contributionsStats: {
      sampleCount: imSampleCount,
      totalI,
      totalM,
      avgI: imSampleCount ? Number((totalI / imSampleCount).toFixed(1)) : 0,
      avgM: imSampleCount ? Number((totalM / imSampleCount).toFixed(1)) : 0,
      shareI,
      shareM,
      series: contributionsSeries,
    },
  };
}
