/** Máscara do RG. Até 10 dígitos, `00.000.000-00`; maior (alguns estados, até 15) fica cru. */
export function formatRg(digits: string): string {
  const d = digits.slice(0, 15);
  if (d.length <= 2 || d.length > 10) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}-${d.slice(8)}`;
}
