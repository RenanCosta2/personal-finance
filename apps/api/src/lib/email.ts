import { env } from '../config/env.js';

export interface PasswordResetEmailParams {
  to: string;
  name: string;
  resetUrl: string;
  ttlMinutes: number;
}

export interface CapturedTestEmail extends PasswordResetEmailParams {
  subject: string;
  text: string;
  html: string;
  sentAt: string;
}

const capturedTestEmails: CapturedTestEmail[] = [];

export function getCapturedTestEmails(): CapturedTestEmail[] {
  return [...capturedTestEmails];
}

export function clearCapturedTestEmails(): void {
  capturedTestEmails.length = 0;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildPasswordResetTemplates(params: PasswordResetEmailParams): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = escapeHtml(params.name);
  const safeUrl = escapeHtml(params.resetUrl);
  const subject = 'Redefinição de senha — Finanças Pessoais';

  const text = [
    `Olá, ${params.name}!`,
    '',
    'Recebemos uma solicitação para redefinir a senha da sua conta no Finanças Pessoais.',
    `Acesse o link abaixo para escolher uma nova senha (válido por ${params.ttlMinutes} minutos):`,
    '',
    params.resetUrl,
    '',
    'Se você não solicitou esta alteração, pode ignorar este e-mail com segurança.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:12px;border:1px solid #e4e4e7;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 16px 32px;">
                <p style="margin:0 0 8px 0;font-size:13px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#10b981;">
                  Finanças Pessoais
                </p>
                <h1 style="margin:0;font-size:22px;line-height:1.3;color:#09090b;">
                  Redefinição de senha
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 32px 24px 32px;font-size:15px;line-height:1.6;color:#3f3f46;">
                <p style="margin:0 0 16px 0;">Olá, <strong>${safeName}</strong>!</p>
                <p style="margin:0 0 24px 0;">
                  Recebemos uma solicitação para redefinir a senha da sua conta. Clique no botão abaixo para cadastrar uma nova senha. Este link é de uso único e expira em <strong>${params.ttlMinutes} minutos</strong>.
                </p>
                <p style="margin:0 0 24px 0;text-align:center;">
                  <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#10b981;color:#ffffff;text-decoration:none;font-weight:600;border-radius:8px;">
                    Redefinir minha senha
                  </a>
                </p>
                <p style="margin:0 0 8px 0;font-size:13px;color:#71717a;">
                  Se o botão não funcionar, copie e cole o link abaixo no seu navegador:
                </p>
                <p style="margin:0 0 20px 0;font-size:12px;word-break:break-all;color:#52525b;">
                  ${safeUrl}
                </p>
                <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0;" />
                <p style="margin:0;font-size:12px;color:#71717a;">
                  Se você não solicitou a redefinição de senha, ignore este e-mail. Sua senha permanecerá inalterada.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  params: PasswordResetEmailParams,
): Promise<void> {
  const { subject, text, html } = buildPasswordResetTemplates(params);

  if (env.EMAIL_PROVIDER === 'resend') {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [params.to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(
        `Falha ao enviar e-mail via Resend (HTTP ${response.status}): ${errorBody}`,
      );
    }

    return;
  }

  // EMAIL_PROVIDER === 'console'
  if (env.NODE_ENV === 'test') {
    capturedTestEmails.push({
      ...params,
      subject,
      text,
      html,
      sentAt: new Date().toISOString(),
    });
    return;
  }

  if (env.NODE_ENV === 'development') {
    console.info(
      [
        '============================================================',
        '[EMAIL CONSOLE] Redefinicao de senha',
        `Destinatario: ${params.to}`,
        `Validade: ${params.ttlMinutes} minutos`,
        `Link: ${params.resetUrl}`,
        '============================================================',
      ].join('\n'),
    );
    return;
  }

  // Em producao nunca imprimir tokens ou links sensiveis no stdout
  console.warn(
    '[EMAIL] EMAIL_PROVIDER=console ativo em producao; e-mail nao enviado externamente.',
  );
}
