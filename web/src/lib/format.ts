// Datas sempre no horário de Brasília (DESIGN.md §6).
const TZ = "America/Sao_Paulo";

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, ...opts });

const weekdayLong = fmt({ weekday: "long" });
const dayMonth = fmt({ day: "2-digit", month: "2-digit" });
const hourMin = fmt({ hour: "2-digit", minute: "2-digit" });
const weekdayShort = fmt({ weekday: "short" });
const dayNum = fmt({ day: "2-digit" });
const monthShort = fmt({ month: "short" });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Sábado, 30/11 às 20:00" */
export function eventDate(iso: string) {
  const d = new Date(iso);
  return `${cap(weekdayLong.format(d))}, ${dayMonth.format(d)} às ${hourMin.format(d)}`;
}

/** "21:14" */
export const time = (iso: string) => hourMin.format(new Date(iso));

/** "em 28/11" */
export const onDate = (iso: string) => `em ${dayMonth.format(new Date(iso))}`;

/** "28/11 às 21:14" */
export const dateTime = (iso: string) => `${dayMonth.format(new Date(iso))} às ${hourMin.format(new Date(iso))}`;

/** Bloco de data: { top: "sáb", day: "30" } */
export function dateBlock(iso: string) {
  const d = new Date(iso);
  return { top: weekdayShort.format(d).replace(".", ""), day: dayNum.format(d) };
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "28 nov" */
export const birthday = (day: number, month: number) => `${day} ${MONTHS[month - 1]}`;
export const monthName = (iso: string) => monthShort.format(new Date(iso)).replace(".", "");

/** "1h 24min" acima de um minuto, "42 s" no último */
export function countdown(ms: number) {
  if (ms <= 0) return "0 s";
  const totalSec = Math.ceil(ms / 1000);
  if (totalSec < 60) return `${totalSec} s`;
  const totalMin = Math.ceil(totalSec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}min` : `${m}min`;
}

/** Converte "2026-12-20T20:00" (campo datetime-local, em Brasília) para ISO com fuso. */
export function brasiliaLocalToIso(local: string) {
  // Brasília não tem horário de verão desde 2019: UTC-3 o ano todo.
  return new Date(`${local}:00-03:00`).toISOString();
}

export const initials = (s: string) =>
  s
    .replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "")
    .trim()
    .slice(0, 2)
    .toUpperCase() || "?";

/** "agora", "há 5 min", "há 3 h", "há 2 d" e, depois de uma semana, a data. */
export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `há ${Math.floor(s / 86400)} d`;
  return dayMonth.format(new Date(iso));
}
