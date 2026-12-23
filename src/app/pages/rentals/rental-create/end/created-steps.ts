import type { NavigationExtras } from '@angular/router';

import type { ResultStep } from '../../../../components/core/result-sheet/result-sheet';
import { onboardingNextState } from '../../../../components/onboarding-path/onboarding-path';
import { RENTAL_CHARGE_SYNC_STATE_KEY, RentalChargeSyncDto } from '../../../../types/rental.types';
import { brl, dShort, plural } from '../../rental-wizard/wizard-format';
import { CreatedInput, gatewaySplit, localText } from '../create-summary';
import type { SavedLine } from './result-sheets';

/** "Aluguel criado" no visual novo (prancha LuxoCriado): o título e o que acontece agora. */
export interface CreatedSteps {
  readonly title: string;
  /** O que os três passos não dizem: cobranças que já venceram e o aviso de renovação. */
  readonly message: string;
  readonly steps: readonly ResultStep[];
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** O que a pessoa já preencheu, na folha "A internet caiu.". */
export function savedLines(driver: string, plate: string, periods: string, total: string, caucaoCents: number): SavedLine[] {
  return [
    { title: 'Motorista e carro', detail: `${firstName(driver)}, ${plate}` },
    { title: 'Datas e valores', detail: `${periods}, ${total}` },
    ...(caucaoCents > 0 ? [{ title: 'Caução', detail: brl(caucaoCents) }] : []),
  ];
}

/** O aviso do `errorInterceptor` quando o servidor não responde. */
export const CONNECTION_NOTICE = 'Sem conexão com o servidor.';

/** Criado depois de a pessoa sair da tela: o aviso solto diz também o que não saiu. */
export function lateNotice(sync: RentalChargeSyncDto | null): string {
  const failed = sync?.failed ?? 0;
  return failed > 0
    ? `Aluguel criado. ${plural(failed, 'cobrança não saiu', 'cobranças não saíram')}: abra o aluguel para tentar de novo.`
    : 'Aluguel criado.';
}

/**
 * O que vai junto ao abrir o aluguel criado: a falha do Asaas e, no visual novo, o pedido do cartão
 * dos "4 passos" (o detalhe só o mostra no primeiro aluguel). Hoje a própria tela mostra o cartão.
 */
export function openExtras(sync: RentalChargeSyncDto | null, next: boolean): NavigationExtras[] {
  const failed = sync !== null && sync.failed > 0;
  if (!next && !failed) return [];
  return [
    { state: { ...(next ? onboardingNextState() : {}), ...(failed ? { [RENTAL_CHARGE_SYNC_STATE_KEY]: sync } : {}) } },
  ];
}

export function createdSteps(i: CreatedInput): CreatedSteps {
  const who = firstName(i.driverName) || 'O motorista';
  const { gw, local } = gatewaySplit(i.preview);
  const past =
    i.automatic && gw > 0 && local > 0
      ? `${localText(local)[0].toUpperCase()}${localText(local).slice(1)}.`
      : '';
  const renew = i.minimum ? `Perto de ${dShort(i.endDate)} a gente te avisa para renovar.` : '';
  return {
    title: `${who} retira o ${i.plate}`,
    message: [past, renew].filter(Boolean).join(' '),
    steps: [
      i.useContractTemplate
        ? { icon: 'edit', title: `${who} assina o contrato`, detail: 'Mande para assinar, no aluguel' }
        : { icon: 'file-up', title: 'Você envia o contrato', detail: 'Em PDF, no aluguel' },
      { icon: 'camera', title: 'Você faz a vistoria', detail: `Fotos na retirada, ${dShort(i.pickupDay || i.startDate)}` },
      chargeStep(i, gw),
    ],
  };
}

function chargeStep({ automatic, preview, sync }: CreatedInput, gw: number): ResultStep {
  const failed = sync?.failed ?? 0;
  if (failed > 0) {
    return {
      icon: 'alert',
      title: plural(failed, 'cobrança não saiu', 'cobranças não saíram'),
      detail: 'Abra o aluguel para ver e tentar de novo',
    };
  }
  // Por fora, o servidor só anota as cobranças quando o aluguel começa.
  if (!automatic) {
    return { icon: 'calendar', title: 'Você marca cada cobrança', detail: 'Quando o aluguel começar' };
  }
  if (gw === 0) {
    return { icon: 'calendar', title: 'As cobranças já venceram', detail: 'Ficam anotadas no aluguel, sem ir para o Asaas' };
  }
  const sent = preview?.charges.filter((c) => c.destination === 'ASAAS') ?? [];
  const next = sent.find((c) => c.kind === 'RENTAL_PERIOD') ?? sent[0];
  return {
    icon: 'calendar',
    title: 'A cobrança sai sozinha',
    detail: next ? `${brl(next.amountCents)}, a partir de ${dShort(next.dueDate)}` : undefined,
  };
}
