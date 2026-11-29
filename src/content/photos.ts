import type { Localized } from '@/lib/i18n';

// The photos are static files in public/assets/off-the-clock, so they and their descriptions stay in
// code rather than the CMS: the alt text and crop describe one particular image.
// focus keeps the subject in frame when mobile tiles crop a photo.
export const photos: readonly {
  src: string;
  alt: Localized;
  caption: Localized;
  focus: string;
}[] = [
  {
    src: '/assets/off-the-clock/basalt-canyon.jpg',
    alt: {
      en: 'A person standing on basalt columns beside a turquoise river in a narrow canyon',
      sk: 'Človek stojaci na čadičových stĺpoch pri tyrkysovej rieke v úzkom kaňone',
    },
    caption: { en: 'Stuðlagil, Iceland', sk: 'Stuðlagil, Island' },
    focus: '50% 75%',
  },
  {
    src: '/assets/off-the-clock/moss-canyon.jpg',
    alt: {
      en: 'Moss-covered canyon walls with a thin waterfall falling from a cliff',
      sk: 'Steny kaňonu porastené machom a tenký vodopád padajúci z útesu',
    },
    caption: { en: 'Múlagljúfur, Iceland', sk: 'Múlagljúfur, Island' },
    focus: '60% 50%',
  },
  {
    src: '/assets/off-the-clock/boardwalk-stairs.jpg',
    alt: {
      en: 'A person with a backpack walking down a long wooden staircase into a dry valley',
      sk: 'Človek s batohom schádzajúci po dlhom drevenom schodisku do suchého údolia',
    },
    caption: {
      en: 'Passadiços Barranco do Demo, Portugal',
      sk: 'Passadiços Barranco do Demo, Portugalsko',
    },
    focus: '50% 45%',
  },
];
