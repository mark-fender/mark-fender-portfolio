import BackToTop from '@/components/layout/BackToTop';
import LocalTime from '@/components/LocalTime';
import type { Locale } from '@/lib/i18n';

type Props = {
  name: string;
  city: string;
  timeZone: string;
  locale: Locale;
  backToTop: string;
};

const Footer = ({ name, city, timeZone, locale, backToTop }: Props) => (
  <footer className='mt-auto overflow-hidden border-t border-border'>
    <div className='page-container grid grid-cols-3 items-center gap-4 pt-6 pb-5 font-mono text-caption text-muted-foreground min-[920px]:pt-10 min-[920px]:pb-8 min-[920px]:text-label'>
      <span>
        © {new Date().getFullYear()} {name}
      </span>
      <span className='justify-self-center text-center'>
        <span className='max-[920px]:hidden'>{city}, </span>
        <LocalTime timeZone={timeZone} locale={locale} />
      </span>
      <span className='justify-self-end'>
        <BackToTop label={backToTop} />
      </span>
    </div>
  </footer>
);

export default Footer;
