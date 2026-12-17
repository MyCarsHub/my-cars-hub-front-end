import { StatusChipTone } from '../../components/core/status-chip/status-chip';
import {
  OwnerAreaWhoPays,
  OwnerDriver,
  OwnerPayoutPeriodStatus,
  OwnerPayoutStatus,
} from '../../types/owner-area.types';
import { FINE_STATUS_META, vehicleStatusMeta } from '../../utils/status-maps';

export interface Chip {
  tone: StatusChipTone;
  label: string;
}

/** Cor do status só no chip, com os mesmos rótulos das telas da locadora. */
const VEHICLE_TONE: Readonly<Record<string, StatusChipTone>> = {
  AVAILABLE: 'green',
  RENTED: 'blue',
  MAINTENANCE: 'amber',
  SINISTRO: 'red',
  INACTIVE: 'neutral',
};

export function carChip(status: string): Chip {
  return { tone: VEHICLE_TONE[status] ?? 'neutral', label: vehicleStatusMeta(status).label };
}

const FINE_TONE: Readonly<Record<string, StatusChipTone>> = {
  PENDING: 'amber',
  PAID: 'green',
  CONTESTED: 'blue',
  CANCELED: 'neutral',
};

export function fineChip(status: string): Chip {
  const meta = (FINE_STATUS_META as Readonly<Record<string, { label: string }>>)[status];
  return { tone: FINE_TONE[status] ?? 'neutral', label: meta?.label ?? status };
}

/** Quem paga, do ponto de vista do proprietário ("você", não "o proprietário"). */
export function whoPaysLabel(who: OwnerAreaWhoPays): string {
  switch (who) {
    case 'OWNER':
      return 'Você paga';
    case 'DRIVER':
      return 'O motorista paga';
    case 'COMPANY':
      return 'A locadora assume';
    case 'PENDING':
      return 'A locadora vai decidir';
  }
}

const PAYOUT_CHIP: Readonly<Record<OwnerPayoutStatus, Chip>> = {
  PENDING: { tone: 'amber', label: 'A repassar' },
  PARTIAL: { tone: 'blue', label: 'Parcial' },
  PAID: { tone: 'green', label: 'Repassado' },
  NOT_RECEIVED: { tone: 'neutral', label: 'Sem repasse' },
};

/** O mês: âmbar falta, azul parte dos períodos já foi, verde tudo repassado, neutro nada recebido. */
export function payoutChip(status: OwnerPayoutStatus): Chip {
  return PAYOUT_CHIP[status];
}

const PERIOD_CHIP: Readonly<Record<OwnerPayoutPeriodStatus, Chip>> = {
  PENDING: { tone: 'amber', label: 'A repassar' },
  PAID: { tone: 'green', label: 'Repassado' },
  NOT_RECEIVED: { tone: 'neutral', label: 'Sem repasse' },
};

/** Uma semana ou quinzena do mês. */
export function periodChip(status: OwnerPayoutPeriodStatus): Chip {
  return PERIOD_CHIP[status];
}

/** Contatos que a locadora liberou, na ordem em que se lê: telefone, e-mail, CPF. */
export function driverContacts(d: OwnerDriver | null): string[] {
  if (!d) return [];
  return [d.phone, d.email, d.documentMasked ? `CPF ${d.documentMasked}` : null].filter(
    (v): v is string => v !== null,
  );
}

/** "Bom dia" até 12h, "Boa tarde" até 18h, depois "Boa noite". */
export function greetingFor(hour: number): string {
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Primeiro nome, para o cumprimento. */
export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? '';
}

export function carsLabel(n: number): string {
  return n === 1 ? '1 carro' : `${n} carros`;
}
