'use client';
import { type FormEvent, useReducer, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { type ContactField, sendEmail } from './actions/sendEmail';
import { atLeast, isBusy, sendReducer } from './sendState';
import SubmitButton from './SubmitButton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { UiCopy } from '@/content/ui';
import { SEND_SPINNER_MIN_MS } from '@/design-system/motion';
import type { Locale } from '@/lib/i18n';
import { EMAIL_MAX_LENGTH, MESSAGE_MAX_LENGTH, NAME_MAX_LENGTH } from '@/lib/validation';

const ErrorText = ({ id, children }: { id?: string; children: string }) => (
  <span id={id} className='flex items-start gap-1.5 text-ui text-foreground'>
    <CircleAlert className='mt-0.75 size-4 shrink-0 text-danger' aria-hidden />
    {children}
  </span>
);

const FieldError = ({ name, error }: { name: ContactField; error?: string }) =>
  error ? <ErrorText id={`${name}-error`}>{error}</ErrorText> : null;

type Props = { locale: Locale; copy: UiCopy['contact']['form'] };

const ContactForm = ({ locale, copy }: Props) => {
  const [status, dispatch] = useReducer(sendReducer, 'idle');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Partial<Record<ContactField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // The browser fires `invalid` once per bad field on submit; only the first takes focus.
  const focusedInvalid = useRef(false);

  // Localized errors replace the native bubble; cancelling it also requires restoring focus.
  const onInvalid = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.target as HTMLInputElement;
    const { valueMissing, typeMismatch } = el.validity;
    const error = valueMissing
      ? copy.required
      : typeMismatch
        ? copy.invalidEmail
        : el.validationMessage;
    setErrors((prev) => ({ ...prev, [el.name]: error }));
    if (!focusedInvalid.current) {
      focusedInvalid.current = true;
      el.focus();
      setTimeout(() => (focusedInvalid.current = false));
    }
  };
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    const { name } = e.target as HTMLInputElement;
    if (name in errors) setErrors((prev) => ({ ...prev, [name]: undefined }));
    dispatch({ type: 'edit' });
  };

  // onSubmit, not `action`: React resets a form after an action, which would wipe the text on failure.
  // The browser only fires submit once every field is valid, so field errors never reach `sending`.
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isBusy(status)) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    setFormError(null);
    dispatch({ type: 'submit' });
    let result: Awaited<ReturnType<typeof sendEmail>>;
    try {
      result = await atLeast(sendEmail(data), SEND_SPINNER_MIN_MS);
    } catch {
      setFormError(copy.offline);
      return dispatch({ type: 'failure' });
    }
    const { error, field } = result;
    if (error) {
      dispatch({ type: 'failure' });
      if (!field) return setFormError(error);
      setErrors((prev) => ({ ...prev, [field]: error }));
      const input = form.elements.namedItem(field);
      if (input instanceof HTMLElement) input.focus();
      return;
    }
    form.reset();
    setMessage('');
    dispatch({ type: 'success' });
  };

  const field = (name: ContactField, describedBy?: string) => {
    const ids = [errors[name] && `${name}-error`, describedBy].filter(Boolean).join(' ');
    return {
      id: name,
      name,
      required: true,
      // Locked while sending: a successful send resets the form, which would drop anything typed now.
      readOnly: status === 'sending',
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': ids || undefined,
    };
  };

  return (
    <form
      // Without JS, never fall back to GET: it would put the message in the URL.
      method='post'
      onSubmit={onSubmit}
      onInvalid={onInvalid}
      onInput={onInput}
      className='flex flex-col gap-3.5 min-[920px]:gap-5'>
      <input name='website' tabIndex={-1} autoComplete='off' className='hidden' />
      <input type='hidden' name='locale' value={locale} />
      <div className='flex flex-col gap-3.5 min-[920px]:flex-row min-[920px]:flex-wrap min-[920px]:gap-4'>
        <div className='flex flex-col gap-2 min-[920px]:flex-[1_1_200px]'>
          <Label htmlFor='senderName'>{copy.name}</Label>
          <Input
            {...field('senderName')}
            type='text'
            maxLength={NAME_MAX_LENGTH}
            autoComplete='name'
            placeholder={copy.namePlaceholder}
          />
          <FieldError name='senderName' error={errors.senderName} />
        </div>
        <div className='flex flex-col gap-2 min-[920px]:flex-[1_1_200px]'>
          <Label htmlFor='senderEmail'>{copy.email}</Label>
          <Input
            {...field('senderEmail')}
            type='email'
            maxLength={EMAIL_MAX_LENGTH}
            autoComplete='email'
            placeholder={copy.emailPlaceholder}
          />
          <FieldError name='senderEmail' error={errors.senderEmail} />
        </div>
      </div>
      <div className='flex flex-col gap-2'>
        <Label htmlFor='message'>{copy.message}</Label>
        <Textarea
          {...field('message', 'message-count')}
          rows={6}
          maxLength={MESSAGE_MAX_LENGTH}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={copy.messagePlaceholder}
          className='h-43 max-[920px]:h-31'
        />
        <FieldError name='message' error={errors.message} />
      </div>
      {/* Always in the page, so assistive tech is already listening when a message lands in it.
          Errors interrupt; the success, which the button's label change doesn't announce
          reliably, is spoken politely. */}
      <p role='alert' className='empty:hidden'>
        {formError && <ErrorText>{formError}</ErrorText>}
      </p>
      <p role='status' className='sr-only'>
        {status === 'sent' && copy.success}
      </p>
      <div className='flex flex-wrap items-center justify-between gap-4'>
        <span
          id='message-count'
          className='font-mono text-caption text-muted-foreground tabular-nums'>
          {message.length} / {MESSAGE_MAX_LENGTH}
        </span>
        <SubmitButton status={status} copy={copy} />
      </div>
    </form>
  );
};

export default ContactForm;
