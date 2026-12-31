import { CreateRentalRequest, RentalChargePreviewDto, RentalChargeSyncDto } from '../../../../types/rental.types';
import { formatModel } from '../../../../utils/display-format';
import { periodsLabel, previewPartial } from '../../last-period';
import { periodCount } from '../../rental-wizard/wizard-math';
import { periodWords, plural } from '../../rental-wizard/wizard-format';
import { firstName } from './created-steps';

/** Um passo de "Criando o aluguel". À direita, só o que se sabe de verdade; vazio, nada aparece. */
export interface SendingStep {
  readonly title: string;
  readonly doing: string;
  readonly done: string;
}

export interface SendingView {
  readonly label: string;
  readonly steps: readonly SendingStep[];
}

/** O que a criação vai fazer NESTE aluguel, do corpo enviado e da prévia do servidor. */
export function sendingView(
  body: CreateRentalRequest | null,
  preview: RentalChargePreviewDto | null,
  drivers: readonly { id: string; title: string }[],
  vehicles: readonly { id: string; model?: string | null }[],
  sync: RentalChargeSyncDto | null = null,
): SendingView | null {
  if (!body) return null;
  const who = firstName(drivers.find((d) => d.id === body.driverId)?.title ?? '');
  const model = vehicles.find((v) => v.id === body.vehicleId)?.model;
  const charges = body.automaticCharge ? (preview?.charges.length ?? 0) : 0;
  const steps: SendingStep[] = [{ title: 'Separar o carro', doing: '', done: formatModel(model) }];
  if (body.contractSource === 'AUTO') steps.push({ title: 'Montar o contrato', doing: '', done: '' });
  if (charges > 0) {
    const words = periodWords(body.billingFrequency);
    const periods = periodCount(body.startDate, body.endDate, body.billingFrequency);
    steps.push({
      title: 'Preparar as cobranças',
      doing: charges === periods ? periodsLabel(periods, words, previewPartial(preview, body.periodRate, body.billingFrequency)) : plural(charges, 'cobrança', 'cobranças'),
      // O servidor pode criar o aluguel e não conseguir mandar uma cobrança: aí "prontas" mentiria.
      done: sync?.failed ? '' : plural(charges, 'pronta', 'prontas'),
    });
  }
  return { label: who ? `Criando o aluguel de ${who}` : 'Criando o aluguel', steps };
}
