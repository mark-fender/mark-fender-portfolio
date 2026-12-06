'use server';

import { createElement } from 'react';
import { headers } from 'next/headers';
import { Resend } from 'resend';
import ContactFormEmail, { contactFormText } from '../email/ContactFormEmail';
import { ui } from '@/content/ui';
import { toLocale } from '@/lib/i18n';
import { rateLimit } from '@/lib/rateLimit';
import {
  EMAIL_MAX_LENGTH,
  isEmail,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  validateString,
} from '@/lib/validation';

export type ContactField = 'senderName' | 'senderEmail' | 'message';
type Result = { error: string | null; field?: ContactField };

// Every request counts toward a loose cap, so invalid or failing ones can't be repeated freely.
const REQUEST_LIMIT = 20;

export const sendEmail = async (formData: FormData): Promise<Result> => {
  if (formData.get('website')) return { error: null };
  const errors = ui[toLocale(formData.get('locale'))].contact.errors;
  const h = await headers();
  // Vercel overwrites x-forwarded-for and sets x-real-ip to the client's address, so clients can't
  // spoof them there. Off Vercel (`next start`) anyone can set them: the e2e tests rely on that.
  const ip = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if ((await rateLimit('contact:request', ip, REQUEST_LIMIT)).limited)
    return { error: errors.tooMany };

  const senderName = formData.get('senderName');
  const senderEmail = formData.get('senderEmail');
  const message = formData.get('message');

  if (!validateString(senderName, NAME_MAX_LENGTH))
    return { error: errors.name, field: 'senderName' };
  if (!validateString(senderEmail, EMAIL_MAX_LENGTH) || !isEmail(senderEmail.trim()))
    return { error: errors.email, field: 'senderEmail' };
  if (!validateString(message, MESSAGE_MAX_LENGTH))
    return { error: errors.message, field: 'message' };
  const content = { message, senderName, senderEmail: senderEmail.trim() };

  const { RESEND_API_KEY, MY_EMAIL, RESEND_EMAIL_DOMAIN } = process.env;
  if (!RESEND_API_KEY || !MY_EMAIL || !RESEND_EMAIL_DOMAIN) {
    console.error('sendEmail: missing RESEND_API_KEY, MY_EMAIL or RESEND_EMAIL_DOMAIN');
    return { error: errors.notConfigured };
  }
  // Only a message that goes out uses up the sender's allowance: the check comes after
  // validation, and a failed delivery hands the slot back so the sender can retry.
  const sendHit = await rateLimit('contact:send', ip);
  if (sendHit.limited) return { error: errors.tooMany };

  try {
    const { error } = await new Resend(RESEND_API_KEY).emails.send({
      from: `noreply@${RESEND_EMAIL_DOMAIN}`,
      to: MY_EMAIL,
      replyTo: content.senderEmail,
      subject: 'New portfolio message!',
      react: createElement(ContactFormEmail, content),
      text: contactFormText(content),
    });
    if (error) throw error;
    return { error: null };
  } catch (error) {
    await sendHit.release();
    console.error('sendEmail failed', error); // details stay in server logs
    return { error: errors.failed };
  }
};
