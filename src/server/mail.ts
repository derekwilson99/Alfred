import nodemailer from 'nodemailer';
import type { EmailSettings } from './config';

export interface Email { to: string; subject: string; text: string; html: string }
export interface Mailer {
  send(email: Email): Promise<void>;
  /** True when links are printed in the terminal instead of being emailed. */
  printsOnly?: boolean;
}

export const printingMailer: Mailer = {
  printsOnly: true,
  async send(email) { console.log(`\n--- Email to ${email.to}: ${email.subject} ---\n${email.text}\n---\n`); },
};

export function smtpMailer({ host, port, user, password, from }: EmailSettings) {
  const secure = port === 465;
  const transport = nodemailer.createTransport({
    host, port, secure, ...(user && { auth: { user, pass: password }, requireTLS: !secure }),
    // Someone is waiting on the sign-up page.
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  return {
    async send(email: Email) { await transport.sendMail({ from, ...email }); },
    /** Checks the settings and returns what's wrong, if anything. */
    async check(): Promise<string | null> {
      try { await transport.verify(); return null; } catch (e) {
        const error = e as Error & { code?: string };
        if (error.code !== 'EAUTH') return `Can't reach the email server ${host}:${port} (${error.message}).`;
        return `The email server refused the sign-in for ${user}.${host === 'smtp.gmail.com' ? ' Gmail needs an app password, not your usual password.' : ''}`;
      }
    },
  };
}

function compose(to: string, subject: string, intro: string, action: string, link: string, ending: string): Email {
  // Links are built from our own address and URL-safe tokens, so they need no escaping.
  return {
    to, subject,
    text: `${intro}\n\n${link}\n\n${ending}`,
    html: `<div style="font:16px/1.5 sans-serif;max-width:32rem"><p>${intro}</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#17594a;color:#fff;text-decoration:none;font-weight:bold">${action}</a></p>
<p>Or open this address:<br><a href="${link}">${link}</a></p><p style="color:#566461">${ending}</p></div>`,
  };
}
export const confirmationEmail = (to: string, link: string) => compose(to, 'Confirm your email for Alfred',
  'Confirm your email address to finish setting up your Alfred account.', 'Confirm email', link,
  'This link lasts 24 hours. If you didn’t create an account, ignore this email.');
export const resetEmail = (to: string, link: string) => compose(to, 'Reset your Alfred password',
  'Use this link to choose a new password for your Alfred account.', 'Choose a new password', link,
  'This link works once and lasts 24 hours. If you didn’t ask for it, ignore this email and your password stays the same.');
