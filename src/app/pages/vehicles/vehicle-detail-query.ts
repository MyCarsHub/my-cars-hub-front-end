/** Os parâmetros de URL que a página do veículo lê. */
export type VehicleTab = 'veiculo' | 'gerencia';

/** O segmento vem de `?aba=gerencia`: é para lá que o caminho antigo redireciona. */
export function tabFromQuery(value: string | null): VehicleTab {
  return value === 'gerencia' ? 'gerencia' : 'veiculo';
}

/** `?ipva=AAAA` vem da página IPVA da frota: o ano que a seção de IPVA abre. */
export function ipvaYearFromQuery(value: string | null): number | null {
  return value && /^\d{4}$/.test(value) ? Number(value) : null;
}
