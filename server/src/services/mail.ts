import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { config, isProd, varDir } from '../config.ts';
import { logger } from '../lib/logger.ts';

export const mailConfigured = Boolean(config.SMTP_URL);
const transport = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;

/** Sends an email, or writes it to var/outbox when no mail server is configured. Returns whether it was really sent. */
export async function sendMail(to: string, subject: string, body: string): Promise<boolean> {
  if (transport) {
    try {
      await transport.sendMail({ from: config.MAIL_FROM, to, subject, text: body });
      return true;
    } catch (err) {
      logger.error({ err }, 'Email could not be sent');
      return false;
    }
  }
  if (isProd) {
    logger.warn({ subject }, 'Email not sent: SMTP_URL is not configured');
    return false;
  }
  const dir = path.join(varDir, 'outbox');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${Date.now()}-${to.replace(/[^a-z0-9@.]/gi, '_')}.txt`);
  await writeFile(file, `To: ${to}\nSubject: ${subject}\n\n${body}\n`);
  logger.info({ file }, 'SMTP_URL is not set, so the email was written to a file');
  return false;
}
