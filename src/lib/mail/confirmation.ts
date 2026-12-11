// Correo de confirmación de la primera cuota (B-26). Puro: sin red ni base de datos. Contenido: comercio,
// link, monto, frecuencia, cuotas, fecha del cobro y del próximo, últimos 4 de la tarjeta solo si ya se
// conocen, y el enlace de gestión. NUNCA comisiones, retenciones, tarjeta completa ni llaves. Cifras y
// fechas salen de los mismos helpers que la pantalla /s/<token> (cop, dayDate, longDate, summarizeTerms).
import { cop, dayDate, longDate } from "../format.ts";
import { FREQUENCIES, summarizeTerms, type Frequency } from "../links/model.ts";

export interface ConfirmationData {
  payerName: string;
  merchantName: string;
  linkTitle: string;
  amountCop: number;
  frequency: Frequency;
  /** null = sin fin. */
  installments: number | null;
  paidAt: string | Date;
  /** null = no hay próximo cobro (p. ej. pago único). */
  nextChargeAt: string | Date | null;
  /** Enlace absoluto a /s/<token>. */
  manageUrl: string;
  /** Solo si ya se conocen sin llamadas nuevas; si no, se omite la línea. */
  cardLast4?: string | null;
}

export interface ConfirmationEmail { subject: string; html: string; text: string }

const CONTROL = /[\u0000-\u001f\u007f]/g;
/** Una línea, sin caracteres de control (asunto y valores de una fila). */
const oneLine = (v: string) => v.replace(CONTROL, " ").replace(/\s+/g, " ").trim();

export function escapeHtml(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const SAFE_LAST4 = /^\d{4}$/;
const firstName = (full: string) => oneLine(full).split(" ")[0] ?? "";

interface Row { label: string; value: string }

function rows(d: ConfirmationData): Row[] {
  const terms = summarizeTerms({ amountCop: d.amountCop, frequency: d.frequency, installments: d.installments });
  const out: Row[] = [
    { label: "Comercio", value: oneLine(d.merchantName) },
    { label: "Suscripción", value: oneLine(d.linkTitle) },
    { label: "Monto por cuota", value: `${cop(d.amountCop)} ${terms.cadence}` },
    { label: "Frecuencia", value: FREQUENCIES[d.frequency].label },
    { label: "Cuotas", value: d.installments === null ? "Sin fin (hasta que canceles)" : terms.chargesLabel },
  ];
  if (terms.totalCop !== null) out.push({ label: "Total comprometido", value: cop(terms.totalCop) });
  out.push({ label: "Fecha del cobro", value: dayDate(d.paidAt) });
  out.push({ label: "Próximo cobro", value: d.nextChargeAt ? longDate(d.nextChargeAt) : "No hay más cobros programados" });
  if (d.cardLast4 && SAFE_LAST4.test(d.cardLast4)) out.push({ label: "Tarjeta", value: `terminada en ${d.cardLast4}` });
  return out;
}

export function buildConfirmationEmail(d: ConfirmationData): ConfirmationEmail {
  const items = rows(d);
  const title = oneLine(d.linkTitle);
  const subject = `Confirmamos tu suscripción a ${title}`.slice(0, 200);
  const name = firstName(d.payerName);
  const greeting = name ? `Hola, ${name}.` : "Hola.";
  const intro = `Tu primer pago de ${cop(d.amountCop)} a ${oneLine(d.merchantName)} fue aprobado y tu suscripción está activa.`;
  const manage = "Puedes ver tus cuotas o cancelar cuando quieras:";
  const footer = "Recibes este correo porque te suscribiste a este cobro. Si no fuiste tú, entra al enlace y cancela la suscripción.";

  const text = [
    greeting, "", intro, "",
    ...items.map((r) => `${r.label}: ${r.value}`), "",
    manage, d.manageUrl, "", footer,
  ].join("\n");

  const rowsHtml = items.map((r) =>
    `<tr><th scope="row" align="left" style="padding:8px 12px 8px 0;font-weight:600;color:#4b5563;font-size:14px;vertical-align:top;">${escapeHtml(r.label)}</th>` +
    `<td style="padding:8px 0;color:#111827;font-size:14px;">${escapeHtml(r.value)}</td></tr>`).join("");

  const html =
    `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#f5f3ff;font-family:Arial,Helvetica,sans-serif;color:#111827;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f3ff;padding:24px 12px;"><tr><td align="center">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:24px;">` +
    `<tr><td style="font-size:20px;font-weight:700;color:#4c1d95;padding-bottom:12px;">Lotus</td></tr>` +
    `<tr><td style="font-size:16px;line-height:24px;">` +
    `<p style="margin:0 0 8px;font-weight:700;">${escapeHtml(greeting)}</p>` +
    `<p style="margin:0 0 16px;">${escapeHtml(intro)}</p></td></tr>` +
    `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;">${rowsHtml}</table></td></tr>` +
    `<tr><td style="padding:20px 0 8px;font-size:14px;line-height:22px;">${escapeHtml(manage)}</td></tr>` +
    `<tr><td><a href="${escapeHtml(d.manageUrl)}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;line-height:24px;padding:12px 24px;border-radius:12px;min-height:24px;">Ver mi suscripción</a></td></tr>` +
    `<tr><td style="padding-top:8px;font-size:12px;line-height:18px;color:#4b5563;word-break:break-all;">${escapeHtml(d.manageUrl)}</td></tr>` +
    `<tr><td style="padding-top:20px;font-size:12px;line-height:18px;color:#4b5563;">${escapeHtml(footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  return { subject, html, text };
}
