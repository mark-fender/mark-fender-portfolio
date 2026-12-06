import localFont from 'next/font/local';
import type { Metadata } from 'next';
import '@/app/globals.css';
import Footer from '@/components/layout/Footer';
import Header from '@/components/layout/Header';
import Providers from '@/app/providers';
import { IntroLoader, introBootScript } from '@/features/intro';
import { navLinks, spyIds } from '@/content/nav';
import { getProfile, site, type Profile } from '@/content/site';
import { ui } from '@/content/ui';
import {
  defaultLocale,
  fill,
  localePath,
  locales,
  ogLocale,
  otherLocale,
  toLocale,
  type Locale,
} from '@/lib/i18n';
import { absoluteUrl, localeUrls, siteUrl } from '@/app/siteUrl';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

const sora = localFont({
  src: '../fonts/sora/Sora-Variable.ttf',
  weight: '100 800',
  style: 'normal',
  variable: '--font-sora',
  display: 'swap',
});

export const generateStaticParams = () => locales.map((lang) => ({ lang }));
export const dynamicParams = false;

// A 404 page also renders this layout, with whatever the first segment was.
const localeOf = async (params: Promise<{ lang: string }>) => toLocale((await params).lang);

export const generateMetadata = async ({ params }: LayoutProps<'/[lang]'>): Promise<Metadata> => {
  const locale = await localeOf(params);
  const url = absoluteUrl(localePath(locale));
  const description = (await getProfile()).description[locale];
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: site.name,
      template: `%s | ${site.name}`,
    },
    description,
    alternates: {
      canonical: url,
      languages: {
        ...localeUrls(),
        'x-default': absoluteUrl(localePath(defaultLocale)),
      },
    },
    openGraph: {
      title: site.name,
      description,
      url,
      siteName: site.name,
      locale: ogLocale[locale],
      alternateLocale: [ogLocale[otherLocale(locale)]],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: site.name,
      description,
    },
    robots: {
      index: true,
      follow: true,
    },
  };
};

const personJsonLd = (locale: Locale, profile: Profile) =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: site.name,
    url: siteUrl,
    jobTitle: site.role,
    description: profile.description[locale],
    address: {
      '@type': 'PostalAddress',
      addressLocality: profile.city,
      addressCountry: profile.country,
    },
    sameAs: profile.socials.map((social) => social.href),
  }).replace(/</g, '\\u003c');

const RootLayout = async ({ children, params }: LayoutProps<'/[lang]'>) => {
  const locale = await localeOf(params);
  const copy = ui[locale];
  const profile = await getProfile();
  return (
    <html
      lang={locale}
      className={`${sora.variable} motion-safe:scroll-smooth scroll-pt-24`}
      suppressHydrationWarning>
      <head>
        {/* Blocking, before first paint: decides whether the intro plays (features/intro/boot.ts).
            In <head> rather than <body>, where React logs an error for a <script> in development. */}
        <script dangerouslySetInnerHTML={{ __html: introBootScript }} />
      </head>
      <body className='flex min-h-dvh flex-col overscroll-none'>
        <IntroLoader wordmark={site.wordmark} />
        {/* Show server-rendered content when entrance animations cannot run. */}
        <noscript>
          <style>
            {
              "[style*='opacity:0'],[style*='translateY(105%)'],[style*='clip-path']{opacity:1!important;transform:none!important;clip-path:none!important;filter:none!important}"
            }
          </style>
        </noscript>
        <a
          href='#main'
          className='sr-only rounded-full bg-primary px-5 py-3 text-ui font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-100'>
          {copy.header.skip}
        </a>
        <Providers>
          <Header
            links={navLinks(locale)}
            spy={spyIds}
            locale={locale}
            copy={{ ...copy.header, home: fill(copy.header.home, { name: site.name }) }}
          />
          {children}
          <Footer
            name={site.name}
            wordmark={site.wordmark}
            city={profile.city}
            timeZone={profile.timeZone}
            locale={locale}
            backToTop={copy.footer.backToTop}
          />
        </Providers>
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{ __html: personJsonLd(locale, profile) }}
        />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
};

export default RootLayout;
