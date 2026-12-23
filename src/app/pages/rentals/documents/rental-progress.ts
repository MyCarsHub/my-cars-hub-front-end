import { TrackState } from '../../../components/core/track-step/track-step';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { RentalDocumentDto, RentalStatus, SignatureStatusDto } from '../../../types/rental.types';
import { formatPersonName } from '../../../utils/display-format';
import { formatDate, momentLabel } from '../rental-format';

export type StepKey = 'RESERVED' | 'CONTRACT' | 'CHECKIN' | 'ACTIVATE' | 'CHECKOUT';
export type StepState = 'pending' | 'progress' | 'done' | 'blocked';
export type BadgeTone = 'neutral' | 'amber' | 'emerald' | 'red';
export type StepPanel = 'contract' | 'checkin' | 'checkout' | null;

export interface StepBadge {
  label: string;
  tone: BadgeTone;
}

export interface Step {
  key: StepKey;
  title: string;
  description: string;
  state: StepState;
  visible: boolean;
  panel: StepPanel;
  badge: StepBadge | null;
  showActionButton: boolean;
  actionLabel: string;
  actionKind: 'activate';
}

/** What the page knows about the rental, for the sentence and the lines of the new look. */
export interface ProgressFacts {
  readonly status: RentalStatus;
  readonly driverName: string;
  readonly createdAt: string | null;
  /** The day and time agreed for the handover, or only the first day. */
  readonly pickup: string | null;
  /** The day the car left with the driver. */
  readonly since: string | null;
  readonly today: string;
  readonly automaticCharge: boolean;
  /** The owner or the manager is looking; the driver only follows. */
  readonly operator: boolean;
  readonly contract: RentalDocumentDto | null;
  readonly signature: SignatureStatusDto | null;
  readonly photos: PhotoCount;
}

export interface PhotoCount {
  readonly done: number;
  readonly total: number;
}

export interface ProgressHero {
  readonly lead: string;
  readonly strong: string;
  readonly text: string;
}

export interface StepLine {
  readonly badge: { readonly label: string; readonly tone: StatusChipTone } | null;
  readonly text: string;
}

const TONE: Record<BadgeTone, StatusChipTone> = {
  neutral: 'neutral',
  amber: 'amber',
  emerald: 'green',
  red: 'red',
};
const RUNNING: readonly RentalStatus[] = ['RESERVED', 'ACTIVE'];

/** The step in hand: the first one still open. The return only waits for the car to come back. */
export function currentStep(steps: readonly Step[], status: RentalStatus): StepKey | null {
  if (!RUNNING.includes(status)) return null;
  const open = steps.find((s) => s.visible && s.state !== 'done' && s.state !== 'blocked');
  return !open || open.key === 'CHECKOUT' ? null : open.key;
}

/**
 * What starts open: the step in hand and, before the car leaves, the pickup inspection too, because
 * both are what is missing to start.
 */
export function openByDefault(steps: readonly Step[], status: RentalStatus): ReadonlySet<StepKey> {
  const current = currentStep(steps, status);
  return new Set(
    steps
      .filter((s) => s.panel !== null && s.state !== 'done')
      .filter((s) => s.key === current || (status === 'RESERVED' && s.key === 'CHECKIN'))
      .map((s) => s.key),
  );
}

export function trackStateOf(step: Step, current: StepKey | null): TrackState {
  if (step.state === 'done') return 'done';
  return step.key === current ? 'current' : 'todo';
}

const firstName = (name: string): string => formatPersonName(name).split(' ')[0] ?? '';
const sentence = (label: string): string => label.charAt(0).toUpperCase() + label.slice(1);
const shortDate = (iso: string | null | undefined): string => formatDate(iso).slice(0, 5);

/** "na quarta, 23/12, às 09:00", or without the hour when nobody informed it. */
export function handoverLabel(iso: string): string {
  const [day, time] = [iso.slice(0, 10), iso.slice(11, 16)];
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`))
    .replace('-feira', '');
  const at = /^(sábado|domingo)$/.test(weekday) ? 'no' : 'na';
  return `${at} ${weekday}, ${shortDate(day)}${time ? `, às ${time}` : ''}`;
}

const AFTER: Record<Exclude<StepKey, 'RESERVED' | 'CHECKOUT'>, string> = {
  CONTRACT: 'Depois da assinatura, falta a vistoria de retirada.',
  CHECKIN: 'Com as fotos e o laudo prontos, o carro já pode sair.',
  ACTIVATE: 'O contrato e a vistoria estão prontos.',
};

function contractLead(f: ProgressFacts): Omit<ProgressHero, 'text'> & { running: string } {
  if (!f.contract) {
    return { lead: 'Falta o', strong: 'contrato', running: 'O contrato ainda não foi anexado.' };
  }
  switch (f.signature?.status) {
    case 'PENDING':
      return {
        lead: 'Falta a',
        strong: 'assinatura',
        running: 'O contrato foi enviado e ainda não voltou assinado.',
      };
    case 'REFUSED':
      return { lead: 'Contrato', strong: 'recusado', running: 'Um signatário recusou o contrato.' };
    case 'EXPIRED':
      return {
        lead: 'A assinatura',
        strong: 'expirou',
        running: 'O contrato precisa ser reenviado.',
      };
    default:
      return {
        lead: 'Falta',
        strong: 'pedir a assinatura',
        running: 'O contrato está pronto e ainda não foi para assinatura.',
      };
  }
}

/** The big sentence of the blue panel: what is missing now, and when the car leaves. */
export function progressHero(f: ProgressFacts, current: StepKey | null): ProgressHero {
  const name = firstName(f.driverName);
  if (f.status === 'COMPLETED') {
    return {
      lead: 'Aluguel',
      strong: 'concluído',
      text: `O carro voltou e o aluguel de ${name} terminou.`,
    };
  }
  if (f.status === 'CANCELED') {
    // Nothing about money: an overdue charge may still be collected.
    return { lead: 'Aluguel', strong: 'cancelado', text: '' };
  }
  const reserved = f.status === 'RESERVED';
  const since = f.since ? `O carro está com ${name} desde ${shortDate(f.since)}.` : '';
  const late = !!f.pickup && f.pickup.slice(0, 10) < f.today;
  const handover = f.pickup
    ? `A entrega do carro ${late ? 'era' : 'é'} ${handoverLabel(f.pickup)}.`
    : '';
  const tell = (running: string, after: string): string =>
    (reserved ? [after, handover] : [since, running]).filter(Boolean).join(' ');

  if (current === 'CONTRACT') {
    const { lead, strong, running } = contractLead(f);
    return { lead, strong, text: tell(running, AFTER.CONTRACT) };
  }
  if (current === 'CHECKIN') {
    const { done, total } = f.photos;
    const ready = done >= total;
    return {
      lead: ready ? 'Falta' : 'Faltam as',
      strong: ready ? 'gerar o laudo' : 'fotos da retirada',
      text: tell(`Fotos tiradas: ${done} de ${total}.`, AFTER.CHECKIN),
    };
  }
  if (current === 'ACTIVATE') {
    return { lead: 'Falta', strong: 'iniciar a locação', text: tell('', AFTER.ACTIVATE) };
  }
  return {
    lead: 'Tudo em dia com',
    strong: name,
    text: tell('Quando o carro voltar, falta a vistoria de devolução.', ''),
  };
}

function contractLine(f: ProgressFacts): StepLine {
  if (!f.contract) {
    return {
      badge: { label: 'Falta o contrato', tone: 'neutral' },
      text: 'Nenhum contrato enviado ainda',
    };
  }
  const on = shortDate(f.contract.createdDate);
  switch (f.signature?.status) {
    case 'PENDING':
      return {
        badge: { label: 'Aguardando assinatura', tone: 'amber' },
        text: 'Enviado por e-mail para os signatários',
      };
    case 'SIGNED':
      return {
        badge: { label: 'Assinado', tone: 'green' },
        text: f.signature.signedAt
          ? `Assinado por todos em ${shortDate(f.signature.signedAt)}`
          : 'Assinado por todos',
      };
    case 'REFUSED':
      return { badge: { label: 'Recusado', tone: 'red' }, text: 'Um signatário recusou' };
    case 'EXPIRED':
      return {
        badge: { label: 'Expirado', tone: 'neutral' },
        text: 'O link de assinatura expirou',
      };
  }
  if (f.contract.generated) {
    return {
      badge: { label: 'Pronto para enviar', tone: 'blue' },
      text: `Gerado sozinho em ${on}, com os dados do aluguel`,
    };
  }
  return f.operator
    ? {
        badge: { label: 'Enviado por você', tone: 'neutral' },
        text: `Arquivo que você anexou em ${on}`,
      }
    : { badge: { label: 'Falta assinar', tone: 'neutral' }, text: `Anexado em ${on}` };
}

/** The chip and the short line of one step in the new look. */
export function stepLine(step: Step, f: ProgressFacts): StepLine {
  const badge = step.badge && {
    label: sentence(step.badge.label),
    tone: TONE[step.badge.tone],
  };
  switch (step.key) {
    case 'RESERVED':
      return {
        badge: null,
        text: f.createdAt
          ? `Em ${momentLabel(f.createdAt).replace(`/${f.today.slice(0, 4)}`, '')}`
          : 'Aluguel registrado',
      };
    case 'CONTRACT':
      return contractLine(f);
    case 'CHECKIN':
      return {
        badge,
        text:
          step.state === 'pending'
            ? `${f.photos.total} fotos do carro e o laudo`
            : step.description,
      };
    case 'ACTIVATE':
      if (f.status === 'ACTIVE') {
        return {
          badge: { label: 'Ativo', tone: 'blue' },
          text: 'Aluguel ativo, cobranças em andamento',
        };
      }
      if (f.status === 'RESERVED' && f.automaticCharge) {
        return {
          badge: { label: 'Aguardando pagamento', tone: 'neutral' },
          text: f.operator
            ? 'Começa sozinho quando o Asaas confirmar o pagamento. Ou marque como ativo agora.'
            : step.description,
        };
      }
      // Finished or canceled: the rental did start, but nothing is running or being charged now.
      if (step.state === 'done') return { badge: null, text: 'Aluguel ativado' };
      return { badge, text: step.description.replace(' — ', ', ') };
    case 'CHECKOUT':
      return {
        badge,
        text:
          step.state === 'pending'
            ? 'Quando o carro voltar, fotografe e gere o laudo'
            : step.description,
      };
  }
}
