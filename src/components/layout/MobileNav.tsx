'use client';
import { Equal, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { duration, ease, spring } from '@/design-system/motion';
import { clamp, cn, lightStyle } from '@/lib/utils';
import { glassIcon } from './glassIcon';

type Props = {
  links: readonly { name: string; hash: string }[];
  active: string | undefined;
  onNavigate: (id: string) => void;
  copy: { nav: string; openMenu: string; menu: string; closeMenu: string };
};

// The wheel shows five rows; the middle one sits in the band.
const ROW_PX = 52;
const ROWS = 5;
// On a short screen (a phone on its side) the wheel shrinks so the sheet's header stays on
// screen; its padding keeps the first and last rows able to reach the band.
const WHEEL_H = `clamp(${ROW_PX}px, 100dvh - 7rem, ${ROW_PX * ROWS}px)`;
const wheelStyle = {
  height: WHEEL_H,
  paddingBlock: `calc((${WHEEL_H} - ${ROW_PX}px) / 2)`,
};
// Per row away from the band: how far it turns away, shrinks and fades.
const TURN_DEG = 22;
const SHRINK = 0.07;
const FADE = 0.32;
// A tapped row spins into the band before the menu closes.
const SPIN_MS = 260;

const drop = { duration: duration.base, ease: ease.inOut } as const;

const MobileNav = ({ links, active, onNavigate, copy }: Props) => {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  // The dialog locks page scroll while open, so the jump waits until it has closed.
  const target = useRef<string | null>(null);
  const wheel = useRef<HTMLUListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rows = useRef<(HTMLAnchorElement | null)[]>([]);
  const frame = useRef(0);
  const spin = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = Math.max(
    links.findIndex(({ hash }) => hash.slice(1) === active),
    0,
  );
  const [centered, setCentered] = useState(start);

  // Rows turn on a drum: written straight to the DOM on every scroll frame, not through React.
  const paint = () => {
    const el = wheel.current;
    if (!el) return;
    const at = el.scrollTop / ROW_PX;
    rows.current.forEach((row, i) => {
      if (!row) return;
      const d = i - at;
      const far = Math.min(Math.abs(d), 2.6);
      row.style.opacity = String(1 - far * FADE);
      row.style.transform = reduce
        ? ''
        : `perspective(520px) rotateX(${-d * TURN_DEG}deg) scale(${1 - far * SHRINK})`;
    });
    setCentered(clamp(Math.round(at), 0, links.length - 1));
  };
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(spin.current);
    },
    [],
  );
  const turnTo = (i: number) =>
    wheel.current?.scrollTo({ top: i * ROW_PX, behavior: reduce ? 'instant' : 'smooth' });

  const go = (i: number) => {
    const { hash } = links[i]!;
    clearTimeout(spin.current);
    const leave = () => {
      target.current = hash;
      onNavigate(hash.slice(1));
      setOpen(false);
    };
    if (i === centered || reduce) return leave();
    turnTo(i);
    spin.current = setTimeout(leave, SPIN_MS);
  };
  const step = (e: KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -1;
    if (next < 0 || next >= links.length) return;
    e.preventDefault();
    rows.current[next]?.focus({ preventScroll: true });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setCentered(start);
        // Dismissed mid-spin: the tapped section is no longer where the visitor is going.
        else clearTimeout(spin.current);
        setOpen(next);
      }}>
      <Dialog.Trigger asChild>
        <button
          ref={trigger}
          type='button'
          aria-label={copy.openMenu}
          style={lightStyle('menu')}
          className={cn(glassIcon, 'min-[1000px]:hidden')}>
          <Equal className='size-4.5' strokeWidth={1.75} aria-hidden />
        </button>
      </Dialog.Trigger>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: duration.base, ease: ease.out }}
                className='fixed inset-0 z-50 bg-background/40 backdrop-blur-md'
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => {
                // The portal mounts its content a render after `open` flips, so this is the first
                // point the wheel exists: turn it to the current section, which also takes focus.
                // The sheet is still below the screen (or transparent), so the jump isn't seen.
                e.preventDefault();
                if (wheel.current) wheel.current.scrollTop = start * ROW_PX;
                paint();
                rows.current[start]?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(e) => {
                const hash = target.current;
                target.current = null;
                e.preventDefault();
                if (!hash) {
                  trigger.current?.focus({ preventScroll: true });
                  return;
                }
                // Move focus to the destination so the next Tab continues there.
                requestAnimationFrame(() => {
                  history.pushState(null, '', hash);
                  const section = document.querySelector<HTMLElement>(hash);
                  if (!section) return;
                  section.scrollIntoView();
                  if (!section.hasAttribute('tabindex')) section.setAttribute('tabindex', '-1');
                  section.focus({ preventScroll: true });
                });
              }}>
              <motion.div
                initial={reduce ? { opacity: 0 } : { y: '110%', scale: 0.96 }}
                animate={reduce ? { opacity: 1 } : { y: 0, scale: 1, transition: spring.sheet }}
                exit={reduce ? { opacity: 0 } : { y: '110%', scale: 0.96, transition: drop }}
                className='fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 mx-auto max-w-md origin-bottom rounded-[1.75rem] bg-card pb-3 shadow-overlay outline-none'>
                <div className='flex items-center justify-between py-2 pr-2 pl-6'>
                  <Dialog.Title className='font-mono text-label font-normal text-muted-foreground'>
                    {copy.menu}
                  </Dialog.Title>
                  <Dialog.Close
                    aria-label={copy.closeMenu}
                    className='inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-[color,scale] duration-fast ease-out-strong hover:text-foreground active:scale-[.97]'>
                    <X className='size-4.5' strokeWidth={1.75} aria-hidden />
                  </Dialog.Close>
                </div>
                <nav aria-label={copy.nav} className='relative mx-3'>
                  <div
                    aria-hidden
                    style={{ height: ROW_PX }}
                    className='pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-tile bg-surface-raised'
                  />
                  <ul
                    ref={wheel}
                    onScroll={onScroll}
                    style={wheelStyle}
                    className='relative snap-y snap-mandatory overflow-y-auto overscroll-contain scrollbar-none [mask-image:linear-gradient(transparent,#000_30%,#000_70%,transparent)]'>
                    {links.map(({ name, hash }, i) => (
                      <li key={hash} className='snap-center'>
                        <a
                          ref={(el) => {
                            rows.current[i] = el;
                          }}
                          href={hash}
                          aria-current={hash.slice(1) === active ? 'true' : undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            go(i);
                          }}
                          onFocus={() => turnTo(i)}
                          onKeyDown={(e) => step(e, i)}
                          style={{ height: ROW_PX }}
                          className={cn(
                            'flex items-center justify-center rounded-tile text-title outline-none transition-colors duration-fast focus-visible:ring-2 focus-visible:ring-muted-foreground',
                            i === centered ? 'text-foreground' : 'text-muted-foreground',
                          )}>
                          {name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
};

export default MobileNav;
