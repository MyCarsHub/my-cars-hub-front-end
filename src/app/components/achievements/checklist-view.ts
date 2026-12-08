import { CreateProgress, createProgress } from '../core/step-progress/progress';
import { ONBOARDING_STEPS } from '../onboarding-path/onboarding-path';
import { CompanyAchievements, ReminderCode } from '../../types/achievements.types';
import {
  CHECKLIST_API_ORDER,
  ChecklistItem,
  FIRST_VEHICLE_WITHOUT_PLATE,
  REMINDER_COPY,
  REMINDER_ORDER,
  STEP_COPY,
} from './achievements-copy';

/** Um passo do "Comece por aqui", pronto para a tela. */
export interface ChecklistStepView {
  code: ChecklistItem;
  title: string;
  description: string | null;
  hint: string | null;
  action: string | null;
  link: string | null;
  query: Record<string, string> | null;
  done: boolean;
  current: boolean;
}

/** O primeiro passo não feito: o "Próximo passo" do cartão do nível e o "Passo X de 4". */
export interface ChecklistNextStep {
  /** 1 a 4, como no "Passo X de 4". */
  step: number;
  /** "Cadastrar o 1º motorista" (o nome do passo, sem o número). */
  name: string;
  action: string;
  link: string;
  query: Record<string, string> | null;
}

export interface ChecklistView {
  progress: CreateProgress;
  steps: ChecklistStepView[];
  /** `null` quando os quatro passos estão feitos. */
  next: ChecklistNextStep | null;
}

/**
 * Os quatro passos: "Criar sua conta" (sempre feito, posto aqui) e os três da API. Um passo
 * que a resposta não trouxe conta como não feito. A mesma conta serve a folha dos passos, o
 * chip do menu e a linha "Próximo passo" do Dashboard (canvas "Checklist: onde fica", 08/12).
 */
const ITEMS: readonly ChecklistItem[] = ['ACCOUNT', ...CHECKLIST_API_ORDER];

/**
 * `plateLookup`: a busca pela placa está ligada? Desligada, o passo do carro não promete a
 * placa (`FIRST_VEHICLE_WITHOUT_PLATE`).
 */
export function checklistView(data: CompanyAchievements, plateLookup: boolean): ChecklistView {
  const done = ITEMS.map(
    (code) =>
      code === 'ACCOUNT' || data.checklist.steps.find((s) => s.code === code)?.done === true,
  );
  const progress = createProgress(done);
  const steps = ITEMS.map((code, i) => ({
    code,
    ...STEP_COPY[code],
    ...(code === 'FIRST_VEHICLE' && !plateLookup ? { description: FIRST_VEHICLE_WITHOUT_PLATE } : {}),
    done: done[i],
    current: progress.segments[i] === 'current',
  }));
  const current = steps.find((s) => s.current);
  const next =
    !data.checklist.completed && current?.action && current.link
      ? {
          step: progress.step,
          name: ONBOARDING_STEPS[progress.step - 1] ?? current.title,
          action: current.action,
          link: current.link,
          query: current.query,
        }
      : null;
  return { progress, steps, next };
}

export interface ChecklistReminderView {
  code: ReminderCode;
  title: string;
  text: string;
  icon: 'wallet' | 'gear';
  link: string;
}

/**
 * "Quando puder": lembretes ainda não feitos, na ordem do pedido. Só o dono salva os dados da
 * empresa (`PUT /companies/me` é de dono): o lembrete "Completar os dados da empresa" não
 * aparece para o gerente.
 */
export function checklistReminders(
  data: CompanyAchievements,
  isOwner: boolean,
): ChecklistReminderView[] {
  return REMINDER_ORDER.filter(
    (code) =>
      (code !== 'COMPANY_PROFILE' || isOwner) &&
      data.reminders?.find((r) => r.code === code)?.done === false,
  ).map((code) => ({ code, ...REMINDER_COPY[code] }));
}
