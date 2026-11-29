'use server';

import { createElement } from 'react';
import { headers } from 'next/headers';
import { Resend } from 'resend';
import ContactFormEmail, { contactFormText } from '../email/ContactFormEmail';
import { ui } from '@/content/ui';
import { defaultLocale, isLocale } from '@/lib/i18n';
import { isRateLimited, releaseHit } from '@/lib/rateLimit';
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
  if (formData.get('website')) return { error: null }; // honeypot: bots get a silent success
  const locale = formData.get('locale');
  const errors = ui[isLocale(locale) ? locale : defaultLocale].contact.errors;
  const h = await headers();
  // Vercel sets x-real-ip / x-forwarded-for itself, so clients can't spoof them there.
  const ip = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (isRateLimited(`request:${ip}`, REQUEST_LIMIT)) return { error: errors.tooMany };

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
  const sendKey = `send:${ip}`;
  if (isRateLimited(sendKey)) return { error: errors.tooMany };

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
    releaseHit(sendKey);
    console.error('sendEmail failed', error); // details stay in server logs
    return { error: errors.failed };
  }
};
