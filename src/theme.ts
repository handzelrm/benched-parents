import type { ProviderId } from './domain/types';

export const C = {
  bg: '#F4F5F7',
  card: '#FFFFFF',
  text: '#14181F',
  sub: '#5D6675',
  faint: '#98A1AF',
  line: '#E3E6EB',
  accent: '#1F6FEB',
  accentSoft: '#E4EEFD',
  danger: '#D1343E',
  warn: '#B76E00',
  warnSoft: '#FFF4E0',
  ok: '#1E8E4E',
  okSoft: '#E3F5EA',
};

/** Distinct, colour-blind-friendly kid colours. */
export const KID_COLORS = ['#7C4DFF', '#00897B', '#E65100', '#C2185B', '#1565C0', '#6D8B00'];

/** Neutral source tags — deliberately not the apps' brand colours. */
export const SOURCE_STYLE: Record<ProviderId, { fg: string; bg: string; short: string }> = {
  gamechanger: { fg: '#0B5C3B', bg: '#DDF2E8', short: 'GC' },
  teamsnap: { fg: '#7A3A00', bg: '#FCE9D6', short: 'TS' },
  ics: { fg: '#3A4656', bg: '#E6EAF0', short: 'CAL' },
  demo: { fg: '#3A4656', bg: '#E6EAF0', short: 'DEMO' },
};

export const radius = 14;
