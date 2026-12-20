import { LanguageOption } from './types.js';

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateStr(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function calculateDurationMinutes(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  followingDay: boolean
): number {
  if (!startDate || !startTime || !endTime) return 0;
  const effectiveEndDate = followingDay
    ? endDate && endDate > startDate
      ? endDate
      : addDaysToDateStr(startDate, 1)
    : startDate;

  const start = new Date(`${startDate}T${startTime}:00`);
  const end = new Date(`${effectiveEndDate}T${endTime}:00`);
  const diff = Math.round((end.getTime() - start.getTime()) / 60000);
  return diff > 0 ? diff : 0;
}

const LOCALE_MAP: Record<LanguageOption, string> = {
  english: 'en-US',
  french: 'fr-FR',
  spanish: 'es-ES',
};

export function formatDuration(minutes: number, language: LanguageOption = 'english'): string {
  const mUnit = language === 'english' ? 'm' : 'min';
  if (minutes <= 0) return `0${mUnit}`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}${mUnit}`;
  if (mins === 0) return `${hrs}h 0${mUnit}`;
  return `${hrs}h ${mins}${mUnit}`;
}

export function formatDurationLong(
  minutes: number,
  language: LanguageOption = 'english'
): string {
  if (minutes <= 0) {
    return language === 'french'
      ? '0 minutes'
      : language === 'spanish'
      ? '0 minutos'
      : '0 minutes';
  }
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const hWord =
    language === 'french'
      ? hrs === 1
        ? 'heure'
        : 'heures'
      : language === 'spanish'
      ? hrs === 1
        ? 'hora'
        : 'horas'
      : hrs === 1
      ? 'hour'
      : 'hours';
  const mWord =
    language === 'spanish'
      ? mins === 1
        ? 'minuto'
        : 'minutos'
      : mins === 1
      ? 'minute'
      : 'minutes';
  const hLabel = `${hrs} ${hWord}`;
  const mLabel = `${mins} ${mWord}`;
  if (hrs === 0) return mLabel;
  if (mins === 0) return hLabel;
  return `${hLabel} ${mLabel}`;
}

export function formatTime12h(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24;
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

export function formatReadableDate(
  dateStr: string,
  language: LanguageOption = 'english'
): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(LOCALE_MAP[language], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function calculateAge(dob: string): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const mDiff = today.getMonth() - birth.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 && age < 130 ? age : null;
}
