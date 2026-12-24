import type { ResultStep } from '../../components/core/result-sheet/result-sheet';
import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { clip } from '../../services/record-write';
import type { Fine } from '../../types/fine.types';
import { formatPersonName, formatVehicleLabel } from '../../utils/display-format';
import { monthName, monthOf } from '../../utils/expenses-view';
import { brlFromCents, fullDate, rentalPeriodLabel, shortDate } from '../../utils/fine-display';
import { isDriverChargeLive } from './responsibility/fine-responsibility';

/** Multa cadastrada à mão. */
export function fineSaved(fine: Fine, car: VehicleThumbSource | null): SavedMoment {
  const steps: ResultStep[] = [
    { icon: 'fine', title: clip(fine.description), detail: `Infração de ${fullDate(fine.infractionDate)}` },
  ];
  if (fine.status === 'PAID') steps.push({ icon: 'check', title: 'Já está paga', ...(fine.paidDate ? { detail: `Em ${fullDate(fine.paidDate)}` } : {}) });
  else if (fine.dueDate) steps.push({ icon: 'calendar', title: `Vencimento em ${fullDate(fine.dueDate)}` });
  if (fine.rental) steps.push({ icon: 'key', title: 'Ligada ao aluguel', detail: rentalPeriodLabel(fine.rental) });
  return {
    lead: 'Multa salva',
    title: brlFromCents(fine.amountCents),
    vehicle: car,
    car: (car?.type ?? 'CAR') === 'CAR',
    steps,
    actionLabel: 'Ver a multa',
    secondaryLabel: 'Voltar para Multas',
  };
}

/** O que a página já sabe de uma multa paga: o carro, quem paga e se dá para chamar no WhatsApp. */
export interface PaidFineFacts {
  readonly car: (VehicleThumbSource & { readonly brand?: string | null }) | null;
  readonly driverName: string | null;
  readonly canMessage: boolean;
}

/** "Multa paga" (prancha `LuxoMultaPaga`). Só diz o que a resposta diz: sem desconto, que a multa não guarda. */
export function finePaid(fine: Fine, { car, driverName, canMessage }: PaidFineFacts): SavedMoment {
  const steps: ResultStep[] = [];
  if (fine.paidDate) {
    const due = fine.dueDate ? { detail: `Vencimento era ${shortDate(fine.dueDate)}` } : {};
    steps.push({ icon: 'check', title: `Paga em ${fullDate(fine.paidDate)}`, ...due });
    // Multa que o motorista ou o proprietário assume não é despesa da locadora.
    if ((fine.paidBy ?? 'COMPANY') === 'COMPANY' && !fine.responsibilityPending) {
      const model = car ? formatVehicleLabel(car.brand, car.model) : '';
      const detail = `${brlFromCents(fine.amountCents)} em ${monthName(monthOf(fine.paidDate))}`;
      steps.push({ icon: 'money', title: model ? `Entrou nas despesas do ${model}` : 'Entrou nas despesas', detail });
    }
  }
  const charge = fine.driverCharge;
  if (charge && isDriverChargeLive(charge)) {
    const who = formatPersonName(driverName).split(' ')[0];
    const amount = brlFromCents(charge.amountCents);
    steps.push(
      charge.status === 'PAID'
        ? { icon: 'driver', title: `${who || 'O motorista'} já pagou a cobrança`, detail: amount }
        : {
            icon: 'driver',
            title: who ? `A cobrança de ${who} continua` : 'A cobrança do motorista continua',
            detail: `${amount}, vencimento ${shortDate(charge.dueDate)}`,
          },
    );
  }
  return {
    lead: 'Multa paga',
    title: brlFromCents(fine.amountCents),
    tone: 'green',
    vehicle: car,
    car: (car?.type ?? 'CAR') === 'CAR',
    stepsTitle: 'O que acontece agora',
    steps,
    // "Mandar o comprovante" da prancha pede um arquivo que a multa não guarda; "Avisar" é da `PopMulta`.
    actionLabel: canMessage ? 'Avisar motorista' : 'Voltar para Multas',
    secondaryLabel: canMessage ? 'Voltar para Multas' : 'Ver a multa',
  };
}
