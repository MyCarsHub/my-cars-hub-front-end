import type { StatusChipTone } from '../../components/core/status-chip/status-chip';

/**
 * `companies.status` — os valores do `CompanyStatusEnum` do backend (CHECK
 * `chk_companies_status`, V4): ACTIVE, SUSPENDED e CANCELLED.
 */
export type CompanyStatus = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';

/** Texto e cor do chip de "Status da conta" em Configurações da Empresa. */
export interface CompanyStatusChipView {
  label: string;
  tone: StatusChipTone;
  /** Cor pronta para o chip neutro: fundo da página sobre o card, sem cinza aninhado. */
  colorClass: string | null;
}

/** Mesmos rótulos do admin (`pages/admin/companies/company-status.ts`). */
const COMPANY_STATUS: Record<CompanyStatus, CompanyStatusChipView> = {
  ACTIVE: { label: 'Ativa', tone: 'green', colorClass: null },
  SUSPENDED: { label: 'Suspensa', tone: 'red', colorClass: null },
  CANCELLED: { label: 'Cancelada', tone: 'neutral', colorClass: 'bg-canvas text-fg-muted' },
};

function isCompanyStatus(value: string): value is CompanyStatus {
  return Object.prototype.hasOwnProperty.call(COMPANY_STATUS, value);
}

/**
 * Chip do status em português. Sem status, ou com um valor que o mapa não conhece, devolve
 * `null` e a linha some: o enum cru nunca chega à tela.
 */
export function companyStatusChip(status: string | null | undefined): CompanyStatusChipView | null {
  if (!status || !isCompanyStatus(status)) return null;
  return COMPANY_STATUS[status];
}
