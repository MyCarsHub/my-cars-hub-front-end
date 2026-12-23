/**
 * Converte ISO 8601 do backend (UTC ou local naive) para o formato
 * `yyyy-MM-ddTHH:mm` esperado por `<input type="datetime-local">`.
 * Trata null → '' pra não sujar o form.
 */
export function toDateTimeLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/** Volta pra ISO 8601 mantendo o horário local (sem TZ shift). */
export function fromDateTimeLocalInput(v: string | null | undefined): string | null {
  if (!v) return null;
  // `<input type="datetime-local">` devolve algo como "2026-07-16T14:30" —
  // backend recebe LocalDateTime sem TZ, então enviamos como está.
  return v;
}
