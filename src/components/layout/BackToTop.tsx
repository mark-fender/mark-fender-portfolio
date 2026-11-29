/*
 * From Uiverse.io by vinodjangid07 - https://uiverse.io/vinodjangid07/afraid-falcon-17
 * MIT License, Copyright (c) vinodjangid07 (Vinod Jangid)
 *
 * Adapted to the site's glass toggles: the circle widens into a pill on hover or keyboard
 * focus, the arrow lifts out and the label rises in. Below `sm` the footer columns are too
 * narrow for the pill, so small screens keep the circle.
 */
import { ArrowUp } from 'lucide-react';
import type { CSSProperties } from 'react';
import { lightStyle } from '@/lib/utils';

// Open width: the label is monospaced, so its width in `ch` is its length, plus 2.5rem of padding.
const BackToTop = ({ label }: { label: string }) => (
  <a
    href='#home'
    style={{ ...lightStyle('back-to-top'), '--label-ch': label.length } as CSSProperties}
    className='group glass glass-hover relative inline-flex size-11 shrink-0 rounded-full bg-card/60 font-mono text-label font-medium text-foreground transition-[width] duration-slow ease-out-strong sm:hover:w-[calc(var(--label-ch)*1ch+2.5rem)] sm:focus-visible:w-[calc(var(--label-ch)*1ch+2.5rem)]'>
    {/* Clipped on a child: clipping the host would round away the glass rim. */}
    <span className='absolute inset-0 flex items-center justify-center overflow-hidden rounded-full'>
      <ArrowUp
        aria-hidden
        strokeWidth={1.75}
        className='size-4 transition-transform duration-slow ease-out-strong sm:group-hover:translate-y-[-200%] sm:group-focus-visible:translate-y-[-200%]'
      />
      <span className='absolute inset-0 flex translate-y-full items-center justify-center whitespace-nowrap opacity-0 transition duration-slow ease-out-strong sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:group-focus-visible:translate-y-0 sm:group-focus-visible:opacity-100'>
        {label}
      </span>
    </span>
  </a>
);

export default BackToTop;
