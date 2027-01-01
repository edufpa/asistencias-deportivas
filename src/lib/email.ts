type SendResult = { sent: true } | { sent: false; reason: string };

export async function sendPasswordResetEmail(
  to: string,
  resetUrl: string,
  userName: string
): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() ?? "Asistencias <onboarding@resend.dev>";

  const subject = "Restablecer contraseña — Regatas Lima";
  const html = `
    <p>Hola ${escapeHtml(userName)},</p>
    <p>Recibimos una solicitud para restablecer tu contraseña en Asistencias Deportivas.</p>
    <p><a href="${resetUrl}">Hacé clic acá para elegir una nueva contraseña</a></p>
    <p>Este enlace expira en 1 hora. Si no solicitaste el cambio, podés ignorar este correo.</p>
    <p style="color:#64748b;font-size:12px;">Regatas Lima — Asistencias Deportivas</p>
  `.trim();

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[password-reset] Sin RESEND_API_KEY. Link para ${to}: ${resetUrl}`);
    } else {
      console.warn(`[password-reset] RESEND_API_KEY no configurada. No se envió email a ${to}`);
    }
    return { sent: false, reason: "email_not_configured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error("[password-reset] Resend error:", res.status, body);
      return { sent: false, reason: "send_failed" };
    }

    return { sent: true };
  } catch (error) {
    console.error("[password-reset] send error:", error);
    return { sent: false, reason: "send_failed" };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendCoachReportEmail(
  to: string[],
  subject: string,
  htmlBody: string,
  pdfBytes: Uint8Array,
  filename: string
): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() ?? "Asistencias <onboarding@resend.dev>";

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[coach-report] Sin RESEND_API_KEY. Informe para: ${to.join(", ")}`);
    } else {
      console.warn(`[coach-report] RESEND_API_KEY no configurada.`);
    }
    return { sent: false, reason: "email_not_configured" };
  }

  const recipients = to.filter(Boolean);
  if (!recipients.length) return { sent: false, reason: "no_recipients" };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        html: htmlBody,
        attachments: [
          {
            filename,
            content: Buffer.from(pdfBytes).toString("base64"),
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error("[coach-report] Resend error:", res.status, body);
      return { sent: false, reason: "send_failed" };
    }

    return { sent: true };
  } catch (error) {
    console.error("[coach-report] send error:", error);
    return { sent: false, reason: "send_failed" };
  }
}

/** Aviso a los administradores: ese día de entrenamiento no tiene asistencia registrada. */
export async function sendMissingAttendanceEmail(
  to: string[],
  dateLabel: string,
  appUrl: string
): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() ?? "Asistencias <onboarding@resend.dev>";
  const recipients = to.filter(Boolean);
  if (!recipients.length) return { sent: false, reason: "no_recipients" };
  if (!apiKey) {
    console.warn("[attendance-alert] RESEND_API_KEY no configurada. No se envió el aviso.");
    return { sent: false, reason: "email_not_configured" };
  }

  const subject = `Sin asistencia registrada — ${dateLabel}`;
  const html = `
    <p>Hola,</p>
    <p>El <strong>${escapeHtml(dateLabel)}</strong> estaba programado entrenamiento, pero no se registró
    ninguna asistencia (ni de piscina ni de pesas).</p>
    <p><a href="${appUrl}/asistencias">Abrir asistencias</a></p>
    <p style="color:#64748b;font-size:12px;">Regatas Lima — Asistencias Deportivas · aviso automático</p>
  `.trim();

  let failed = 0;
  for (const address of recipients) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [address], subject, html }),
      });
      if (!res.ok) {
        failed++;
        console.error("[attendance-alert] Resend error:", res.status, await res.text());
      }
    } catch (error) {
      failed++;
      console.error("[attendance-alert] send error:", error);
    }
  }
  return failed === recipients.length ? { sent: false, reason: "send_failed" } : { sent: true };
}

/** Correo HTML genérico (un destinatario). */
export async function sendHtmlEmail(to: string, subject: string, html: string): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() ?? "Asistencias <onboarding@resend.dev>";
  if (!apiKey) return { sent: false, reason: "email_not_configured" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (!res.ok) {
      console.error("[email] Resend error:", res.status, await res.text());
      return { sent: false, reason: "send_failed" };
    }
    return { sent: true };
  } catch (error) {
    console.error("[email] send error:", error);
    return { sent: false, reason: "send_failed" };
  }
}
