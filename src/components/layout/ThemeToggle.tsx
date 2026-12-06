'use client';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { lightStyle, withViewTransition } from '@/lib/utils';
import { glassIcon } from './glassIcon';

// Icons are CSS-switched (light:/dark: variants) so server and client markup match.
const ThemeToggle = ({ label }: { label: string }) => {
  const { resolvedTheme, setTheme } = useTheme();

  const toggle = () => {
    const next = resolvedTheme === 'light' ? 'dark' : 'light';
    const apply = () => {
      document.documentElement.setAttribute('data-theme', next); // paint the new theme inside the transition
      setTheme(next); // persist; next-themes re-applies the same value
    };
    withViewTransition(apply);
  };

  return (
    <button
      type='button'
      aria-label={label}
      onClick={toggle}
      style={lightStyle('theme-toggle')}
      className={glassIcon}>
      <span className='theme-icon'>
        <Sun className='size-4.5 light:hidden' strokeWidth={1.75} aria-hidden />
        <Moon className='hidden size-4.5 light:block' strokeWidth={1.75} aria-hidden />
      </span>
    </button>
  );
};

export default ThemeToggle;
