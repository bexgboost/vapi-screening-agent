import { Resend } from "resend";

export async function sendEmail(opts: { to: string; subject: string; html: string; idempotencyKey: string }): Promise<string> {
  // Made per call, so importing this file needs no API key (unit tests and deploy indexing).
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send(
    { from: process.env.EMAIL_FROM!, to: [opts.to], subject: opts.subject, html: opts.html },
    { idempotencyKey: opts.idempotencyKey },
  );
  if (error || !data) throw new Error(`Resend failed: ${error?.message ?? "no data"}`);
  return data.id;
}
