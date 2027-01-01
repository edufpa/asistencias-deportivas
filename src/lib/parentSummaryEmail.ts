import type { MonthlyData, TestEvolution, WeeklyData } from "@/lib/parentSummaryData";

export type SummaryChild = { name: string; categoryLabel: string };

const MONTHS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const dayMonth = (d: string) => `${Number(d.slice(8))} de ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`;

function tone(pct: number | null) {
  if (pct === null) return { bg: "#f1f5f9", border: "#e2e8f0", fg: "#475569", dark: "#334155" };
  if (pct >= 80) return { bg: "#ecfdf5", border: "#a7f3d0", fg: "#047857", dark: "#065f46" };
  if (pct >= 60) return { bg: "#fffbeb", border: "#fde68a", fg: "#b45309", dark: "#78350f" };
  return { bg: "#fef2f2", border: "#fecaca", fg: "#b91c1c", dark: "#7f1d1d" };
}

function delta(pct: number | null, prev: number | null, what: string): string {
  if (pct === null || prev === null) return "";
  const diff = pct - prev;
  if (diff === 0) return `= igual que ${what} (${prev}%)`;
  return `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)} punto${Math.abs(diff) === 1 ? "" : "s"} ${diff > 0 ? "más" : "menos"} que ${what} (${prev}%)`;
}

function cell(v: "y" | "n" | null): string {
  const [bg, fg, txt] = v === "y" ? ["#d1fae5", "#047857", "✓"] : v === "n" ? ["#fee2e2", "#b91c1c", "✗"] : ["#f1f5f9", "#94a3b8", "–"];
  return `<td style="padding:3px;"><div style="background:${bg};color:${fg};border-radius:8px;padding:8px 0;font-size:16px;font-weight:700;">${txt}</div></td>`;
}

function shell(opts: { title: string; subtitle: string; body: string; footer: string }): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="background:#0c4a6e;padding:22px 28px;color:#ffffff;">
<div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#bae6fd;">Regatas Lima · Waterpolo</div>
<div style="font-size:24px;font-weight:700;margin-top:4px;">${escapeHtml(opts.title)}</div>
<div style="font-size:14px;color:#e0f2fe;margin-top:2px;">${escapeHtml(opts.subtitle)}</div></td></tr>
${opts.body}
<tr><td style="padding:22px 28px 26px;font-size:11px;color:#94a3b8;line-height:1.5;text-align:center;border-top:1px solid #e2e8f0;">${opts.footer}</td></tr>
</table></td></tr></table></body></html>`;
}

function hero(label: string, pctValue: number | null, line: string, deltaLine: string): string {
  const t = tone(pctValue);
  return `<tr><td style="padding:14px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.bg};border:1px solid ${t.border};border-radius:12px;"><tr><td align="center" style="padding:20px;">
<div style="font-size:13px;color:${t.fg};text-transform:uppercase;letter-spacing:1px;">${label}</div>
<div style="font-size:56px;font-weight:800;color:${t.fg};line-height:1.1;">${pctValue === null ? "–" : `${pctValue}%`}</div>
<div style="font-size:14px;color:${t.dark};">${line}</div>
${deltaLine ? `<div style="font-size:13px;color:${t.fg};margin-top:6px;">${deltaLine}</div>` : ""}
</td></tr></table></td></tr>`;
}

function greeting(parentName: string, child: SummaryChild, text: string): string {
  return `<tr><td style="padding:26px 28px 6px;"><div style="font-size:15px;">Hola <strong>${escapeHtml(parentName)}</strong>,</div>
<div style="font-size:15px;color:#334155;margin-top:6px;line-height:1.5;">${text.replace("{child}", `<strong>${escapeHtml(child.name)}</strong> (${escapeHtml(child.categoryLabel)})`)}</div></td></tr>`;
}

function button(url: string, label: string): string {
  return `<tr><td style="padding:22px 28px 22px;" align="center"><a href="${url}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:8px;">${escapeHtml(label)}</a></td></tr>`;
}

export function renderWeeklyEmail(a: { parentName: string; child: SummaryChild; data: WeeklyData; appUrl: string }): { subject: string; html: string } {
  const { data: d, child } = a;
  const matrix = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="text-align:center;font-size:12px;table-layout:fixed;">
<tr><td style="width:84px;"></td>${d.days.map((x) => `<td style="padding:3px;color:#475569;font-weight:700;">${x.label}</td>`).join("")}</tr>
${d.rows.filter((r) => r.cells.some((c) => c)).map((r) => `<tr><td style="text-align:left;font-size:13px;color:#334155;padding-right:6px;">${r.label}</td>${r.cells.map(cell).join("")}</tr>`).join("\n")}
</table><div style="font-size:12px;color:#64748b;margin-top:8px;">✓ asistió · ✗ faltó · – no hubo sesión</div>`;

  const detail = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-collapse:collapse;">
<tr style="background:#f8fafc;color:#475569;"><td style="padding:8px 10px;">Entrenamiento</td><td style="padding:8px 10px;" align="center">Asistió</td><td style="padding:8px 10px;" align="center">Faltó</td><td style="padding:8px 10px;" align="right">%</td></tr>
${d.rows.filter((r) => r.attended + r.absent > 0).map((r) => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:9px 10px;">${r.label}</td><td style="padding:9px 10px;" align="center">${r.attended}</td><td style="padding:9px 10px;" align="center">${r.absent}</td><td style="padding:9px 10px;font-weight:700;" align="right">${r.pct}%</td></tr>`).join("\n")}
</table>`;

  const absenceText = d.absences.length === 0
    ? "ninguna 🎉"
    : `${d.absences.length} (${d.absences.map((x) => `${x.dayLabel}, ${x.typeLabel}`).join("; ")})`;
  const month = d.monthTotal > 0 ? `<br><strong>Acumulado del mes:</strong> ${d.monthPct}% de asistencia (${d.monthAttended} de ${d.monthTotal} entrenamientos).` : "";

  const body = [
    greeting(a.parentName, child, `Así le fue a {child} con la asistencia a los entrenamientos esta semana.`),
    hero("Asistencia de la semana", d.pct, `asistió a <strong>${d.attended}</strong> de <strong>${d.total}</strong> entrenamientos`, delta(d.pct, d.prevPct, "la semana anterior")),
    `<tr><td style="padding:6px 28px 0;"><div style="font-size:14px;font-weight:700;margin-bottom:8px;">Detalle por entrenamiento</div>${detail}</td></tr>`,
    `<tr><td style="padding:18px 28px 0;"><div style="font-size:14px;font-weight:700;margin-bottom:8px;">Día por día</div>${matrix}</td></tr>`,
    `<tr><td style="padding:18px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;"><tr><td style="padding:12px 14px;font-size:13px;color:#78350f;line-height:1.5;"><strong>Faltas de la semana:</strong> ${escapeHtml(absenceText)}${month}</td></tr></table></td></tr>`,
    button(`${a.appUrl}/mi-perfil`, `Ver ficha de ${child.name.split(" ")[0]}`),
  ].join("\n");

  return {
    subject: `Resumen semanal de ${child.name}: ${d.pct === null ? "sin entrenamientos" : `${d.pct}% de asistencia`}`,
    html: shell({
      title: "Resumen semanal",
      subtitle: `Del lunes ${dayMonth(d.from)} al domingo ${dayMonth(d.to)} de ${d.to.slice(0, 4)}`,
      body,
      footer: `El porcentaje se calcula como entrenamientos asistidos ÷ entrenamientos registrados.<br>Regatas Lima — Asistencias Deportivas · Recibes este correo porque tu cuenta está vinculada a ${escapeHtml(child.name)}.`,
    }),
  };
}

function fmtNum(n: number): string {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

function testsSection(tests: TestEvolution[]): string {
  if (tests.length === 0) return "";
  const rows = tests.map((t) => {
    const color = t.improved === true ? "#047857" : t.improved === false ? "#b91c1c" : "#64748b";
    const arrow = t.improved === true ? "▲ mejoró" : t.improved === false ? "▼ bajó" : t.change === null ? "primera medición" : "= igual";
    const change = t.change === null ? "" : ` (${t.change > 0 ? "+" : ""}${fmtNum(t.change)} ${escapeHtml(t.unit)})`;
    return `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:9px 10px;">${escapeHtml(t.testName)}</td><td style="padding:9px 10px;" align="center">${t.previous === null ? "–" : `${fmtNum(t.previous)} ${escapeHtml(t.unit)}`}</td><td style="padding:9px 10px;font-weight:700;" align="center">${fmtNum(t.current)} ${escapeHtml(t.unit)}</td><td style="padding:9px 10px;color:${color};font-weight:700;" align="right">${arrow}${change}</td></tr>`;
  }).join("\n");
  return `<tr><td style="padding:18px 28px 0;"><div style="font-size:14px;font-weight:700;margin-bottom:8px;">Evolución en tests</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-collapse:collapse;">
<tr style="background:#f8fafc;color:#475569;"><td style="padding:8px 10px;">Test</td><td style="padding:8px 10px;" align="center">Antes</td><td style="padding:8px 10px;" align="center">Ahora</td><td style="padding:8px 10px;" align="right">Evolución</td></tr>
${rows}</table></td></tr>`;
}

export function renderMonthlyEmail(a: { parentName: string; child: SummaryChild; data: MonthlyData; tests?: TestEvolution[]; appUrl: string }): { subject: string; html: string } {
  const { data: d, child } = a;
  const typeTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-collapse:collapse;">
<tr style="background:#f8fafc;color:#475569;"><td style="padding:8px 10px;">Entrenamiento</td><td style="padding:8px 10px;" align="center">Asistió</td><td style="padding:8px 10px;" align="center">Faltó</td><td style="padding:8px 10px;" align="right">%</td></tr>
${d.byType.map((r) => `<tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:9px 10px;">${r.label}</td><td style="padding:9px 10px;" align="center">${r.attended}</td><td style="padding:9px 10px;" align="center">${r.absent}</td><td style="padding:9px 10px;font-weight:700;" align="right">${r.pct}%</td></tr>`).join("\n")}
</table>`;

  const weeks = d.weeks.map((w) => {
    const t = tone(w.pct);
    return `<tr><td style="padding:4px 0;font-size:13px;color:#334155;width:90px;">Días ${w.label}</td><td style="padding:4px 0;"><div style="background:#e2e8f0;border-radius:6px;height:14px;"><div style="background:${t.fg};width:${w.pct ?? 0}%;height:14px;border-radius:6px;"></div></div></td><td style="padding:4px 0 4px 10px;font-size:13px;font-weight:700;width:90px;" align="right">${w.pct}% <span style="color:#64748b;font-weight:400;">(${w.attended}/${w.total})</span></td></tr>`;
  }).join("\n");

  const body = [
    greeting(a.parentName, child, `Este fue el balance de {child} durante ${monthName(d.month)}.`),
    d.total === 0 ? "" : hero(`Asistencia de ${MONTHS[Number(d.month.slice(5)) - 1]}`, d.pct, `asistió a <strong>${d.attended}</strong> de <strong>${d.total}</strong> entrenamientos · <strong>${d.absent}</strong> falta${d.absent === 1 ? "" : "s"}`, delta(d.pct, d.prevPct, "el mes anterior")),
    d.total === 0 ? "" : `<tr><td style="padding:6px 28px 0;"><div style="font-size:14px;font-weight:700;margin-bottom:8px;">Detalle por entrenamiento</div>${typeTable}</td></tr>`,
    d.total > 0 ? `<tr><td style="padding:18px 28px 0;"><div style="font-size:14px;font-weight:700;margin-bottom:8px;">Semana por semana</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${weeks}</table></td></tr>` : "",
    testsSection(a.tests ?? []),
    button(`${a.appUrl}/mi-perfil`, `Ver ficha de ${child.name.split(" ")[0]}`),
  ].join("\n");

  return {
    subject: `Resumen de ${MONTHS[Number(d.month.slice(5)) - 1]} de ${child.name}: ${d.pct === null ? "evolución en tests" : `${d.pct}% de asistencia`}`,
    html: shell({
      title: "Resumen mensual",
      subtitle: monthName(d.month).replace(/^./, (c) => c.toUpperCase()),
      body,
      footer: `El porcentaje se calcula como entrenamientos asistidos ÷ entrenamientos registrados.<br>Regatas Lima — Asistencias Deportivas · Recibes este correo porque tu cuenta está vinculada a ${escapeHtml(child.name)}.`,
    }),
  };
}
