/** `?ipva=AAAA` vem da página IPVA da frota: o ano que a seção de IPVA abre. */
export function ipvaYearFromQuery(value: string | null): number | null {
  return value && /^\d{4}$/.test(value) ? Number(value) : null;
}
