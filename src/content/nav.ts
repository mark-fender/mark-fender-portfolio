import type { Locale } from '@/lib/i18n';

// Keep labels short enough for the desktop header, which switches to a menu below 1000px.
export const sections = [
  { id: 'projects', label: { en: 'Projects', sk: 'Projekty' } },
  { id: 'experience', label: { en: 'Experience', sk: 'Prax' } },
  { id: 'skills', label: { en: 'Skills', sk: 'Zručnosti' } },
  { id: 'game', label: { en: 'Game', sk: 'Hra' } },
  { id: 'travel', label: { en: 'Travel', sk: 'Cesty' } },
  { id: 'off-the-clock', label: { en: 'Off the clock', sk: 'Mimo práce' } },
  { id: 'contact', label: { en: 'Contact', sk: 'Kontakt' } },
] as const;

export type SectionId = (typeof sections)[number]['id'];

const home = { en: 'Home', sk: 'Domov' } as const;

export const navLinks = (locale: Locale) => [
  { name: home[locale], hash: '#home' as const },
  ...sections.map((s) => ({ name: s.label[locale], hash: `#${s.id}` as const })),
];

// The ids the header watches to light up the link of the section in view.
export const spyIds = ['home', ...sections.map(({ id }) => id)];

export const sectionLabel = (id: SectionId, locale: Locale) =>
  sections.find((s) => s.id === id)!.label[locale];
