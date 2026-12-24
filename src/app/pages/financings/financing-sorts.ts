/** The orders the server has. The first is the one the list opens with. */
export const FINANCING_SORT_OPTIONS = [
  { value: 'created_desc', label: 'Cadastro (recente)' },
  { value: 'created_asc', label: 'Cadastro (antigo)' },
  { value: 'contract_date_desc', label: 'Contrato (recente)' },
  { value: 'contract_date_asc', label: 'Contrato (antigo)' },
] as const;
