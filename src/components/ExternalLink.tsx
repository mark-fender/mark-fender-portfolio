import type { ReactNode } from 'react';
import type { Locale } from '@/lib/i18n';
import NewTabCue from './NewTabCue';

type Props = {
  href: string;
  locale: Locale;
  newTab: string;
  className?: string;
  children: ReactNode;
};

const ExternalLink = ({ href, locale, newTab, className, children }: Props) => (
  <a href={href} target='_blank' rel='noopener noreferrer' className={className}>
    {children}
    <NewTabCue locale={locale} text={newTab} />
  </a>
);

export default ExternalLink;
