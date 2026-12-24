import type { ResultStep } from '../../components/core/result-sheet/result-sheet';
import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import type { Owner } from '../../types/owner.types';
import { formatPersonName } from '../../utils/display-format';
import { feeLabel, payoutFrequencyLabel } from '../../utils/owners-view';

export function ownerSaved(owner: Owner): SavedMoment {
  const steps: ResultStep[] = [];
  if (owner.feeType && owner.feeValue !== null) {
    steps.push({ icon: 'wallet', title: feeLabel(owner.feeType, owner.feeValue, owner.payoutFrequency), detail: 'Taxa da locadora' });
  }
  if (owner.payoutFrequency) {
    steps.push({ icon: 'calendar', title: `Repasse ${payoutFrequencyLabel(owner.payoutFrequency).toLowerCase()}` });
  }
  if (!owner.complete) {
    steps.push({ icon: 'alert', title: 'Faltam dados para o repasse', detail: 'Telefone, Pix ou taxa' });
  }
  if (owner.vehicleCount === 0) {
    steps.push({ icon: 'car', title: 'Nenhum carro ligado ainda', detail: 'Escolha o proprietário no cadastro do veículo' });
  }
  return {
    lead: 'Proprietário cadastrado',
    title: formatPersonName(owner.fullName),
    person: owner.fullName,
    steps: steps.slice(-3),
    actionLabel: 'Ver o proprietário',
    secondaryLabel: 'Voltar para Proprietários',
  };
}
