import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Check, Loader2Icon, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isBusy, type SendStatus } from './sendState';

// The button is 50px tall; while sending it becomes a circle around the spinner.
const SENDING_WIDTH_PX = 50;

type Props = { status: SendStatus; copy: { send: string; sending: string; sent: string } };

// Width follows the label of each state (Slovak runs longer), measured so CSS can transition it.
const useFitWidth = (key: string) => {
  const button = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const b = button.current;
    const c = content.current;
    if (!b || !c) return;
    const fit = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(b);
      setWidth(c.offsetWidth + parseFloat(paddingLeft) + parseFloat(paddingRight));
    };
    fit();
    // Re-fit when the web font arrives or the label otherwise reflows.
    const observer = new ResizeObserver(fit);
    observer.observe(c);
    return () => observer.disconnect();
  }, [key]);
  return { button, content, width };
};

// aria-disabled preserves focus; presses are ignored while busy so the form can't send twice.
const SubmitButton = ({ status, copy }: Props) => {
  const busy = isBusy(status);
  const { button, content, width } = useFitWidth(status);
  const onClick = (e: MouseEvent) => {
    if (busy) e.preventDefault();
  };
  return (
    <Button
      ref={button}
      type='submit'
      size='cta'
      aria-disabled={busy || undefined}
      aria-label={status === 'sending' ? copy.sending : undefined}
      onClick={onClick}
      style={{ width: status === 'sending' ? SENDING_WIDTH_PX : width }}
      className={cn(
        // Only width gets the long duration; the rest keep the button's quick 150ms.
        'overflow-hidden whitespace-nowrap transition-[width,color,background-color,box-shadow,opacity,scale] duration-[380ms,150ms,150ms,150ms,150ms,150ms] ease-out-strong aria-disabled:cursor-not-allowed aria-disabled:active:scale-100',
        status === 'sending' && 'px-0',
        status === 'sent' && 'aria-disabled:cursor-default',
      )}>
      <span
        key={status}
        ref={content}
        className='inline-flex shrink-0 animate-in items-center gap-2.5 duration-200 ease-out-strong fade-in'>
        {status === 'idle' && (
          <>
            {copy.send}
            <Send className='size-4' strokeWidth={1.75} aria-hidden />
          </>
        )}
        {status === 'sending' && <Loader2Icon className='size-5 animate-spin' aria-hidden />}
        {status === 'sent' && (
          <>
            <Check className='size-4' strokeWidth={2} aria-hidden />
            {copy.sent}
          </>
        )}
      </span>
    </Button>
  );
};

export default SubmitButton;
