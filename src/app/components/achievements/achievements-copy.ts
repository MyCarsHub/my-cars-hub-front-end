import {
  ChecklistStepCode,
  CompanyAchievements,
  CompanyLevelCode,
  ReminderCode,
  Seal,
  SealCode,
} from '../../types/achievements.types';
import { ONBOARDING_STEPS } from '../onboarding-path/onboarding-path';
import { SealArt } from './seal';

/**
 * Textos do canvas "Onboarding: selos exclusivos e onde aparecem (07/12)", aprovado pelo dono.
 * Ordem das listas = ordem das pranchas.
 */

export const SEAL_ORDER: readonly SealCode[] = [
  'FIRST_VEHICLE',
  'AUTO_CHARGE',
  'FIRST_RENTAL',
  'TEN_RENTALS',
  'INSPECTIONS_ON_TIME',
  'MONTH_NO_OVERDUE',
];

interface SealCopy {
  name: string;
  /** A regra, em frase ("1 carro cadastrado."). */
  rule: string;
  /** O que falta, quando o selo não tem barra de progresso. */
  missing: string | null;
  /** Unidade da barra ("0 de 10 aluguéis"). */
  unit: string | null;
}

export const SEAL_COPY: Record<SealCode, SealCopy> = {
  FIRST_VEHICLE: {
    name: 'Primeiro carro',
    rule: '1 carro cadastrado.',
    missing: null,
    unit: null,
  },
  AUTO_CHARGE: {
    name: 'Cobrança automática',
    rule: 'Asaas conectado.',
    missing: 'Falta conectar o Asaas.',
    unit: null,
  },
  FIRST_RENTAL: {
    name: 'Primeiro aluguel',
    rule: '1 aluguel criado.',
    missing: 'Falta criar o 1º aluguel.',
    unit: null,
  },
  TEN_RENTALS: { name: '10 aluguéis', rule: '10 aluguéis criados.', missing: null, unit: 'aluguéis' },
  INSPECTIONS_ON_TIME: {
    name: 'Vistorias em dia',
    rule: 'Nenhuma vistoria atrasada por 30 dias.',
    missing: null,
    unit: 'dias',
  },
  MONTH_NO_OVERDUE: {
    name: 'Mês sem atraso',
    rule: 'Nenhuma cobrança atrasada em um mês do calendário.',
    missing: 'Falta fechar um mês sem cobrança atrasada.',
    unit: null,
  },
};

export const LEVEL_ORDER: readonly CompanyLevelCode[] = ['STARTER', 'ACTIVE', 'FEATURED'];

export const LEVEL_COPY: Record<CompanyLevelCode, { number: 1 | 2 | 3; name: string; rule: string }> = {
  STARTER: { number: 1, name: 'Locadora iniciante', rule: 'Conta criada.' },
  ACTIVE: { number: 2, name: 'Locadora ativa', rule: '1º aluguel.' },
  FEATURED: {
    number: 3,
    name: 'Locadora destaque',
    rule: '10 aluguéis, Vistorias em dia e Mês sem atraso.',
  },
};

export const LEVEL_ART: Record<CompanyLevelCode, SealArt> = {
  STARTER: 'LEVEL_1',
  ACTIVE: 'LEVEL_2',
  FEATURED: 'LEVEL_3',
};

/**
 * Os quatro passos do "Comece por aqui" (o mesmo número em todo o produto). O 1º, "Criar sua
 * conta", não vem da API: está sempre feito e é posto na frente pela tela.
 */
export type ChecklistItem = 'ACCOUNT' | ChecklistStepCode;

/** Passos que a API manda, na ordem da tela. */
export const CHECKLIST_API_ORDER: readonly ChecklistStepCode[] = [
  'FIRST_VEHICLE',
  'FIRST_DRIVER',
  'FIRST_RENTAL',
];

interface StepCopy {
  title: string;
  /** Sempre visível. */
  description: string | null;
  /** Só quando o passo é o atual (prancha `OnbUnDash2`: o do motorista). */
  hint: string | null;
  /** Rótulo e destino do botão; `null` no passo que nunca fica pendente (a conta). */
  action: string | null;
  link: string | null;
  /** Parâmetros do destino (`?ativacao=1` abre o formulário simplificado do 1º carro). */
  query: Record<string, string> | null;
}

/** Os nomes dos passos vêm de `ONBOARDING_STEPS`, a fonte única do caminho de 4 passos. */
export const STEP_COPY: Record<ChecklistItem, StepCopy> = {
  ACCOUNT: {
    title: `1. ${ONBOARDING_STEPS[0]}`,
    description: 'Seus dados e os da empresa.',
    hint: null,
    action: null,
    link: null,
    query: null,
  },
  FIRST_VEHICLE: {
    title: `2. ${ONBOARDING_STEPS[1]}`,
    description: 'Digite a placa e o resto vem preenchido.',
    hint: null,
    action: 'Cadastrar carro',
    link: '/veiculos/novo',
    query: { ativacao: '1' },
  },
  FIRST_DRIVER: {
    title: `3. ${ONBOARDING_STEPS[2]}`,
    description: null,
    hint: 'Com o motorista cadastrado, você já cria o aluguel.',
    action: 'Cadastrar motorista',
    link: '/motoristas/novo',
    query: { ativacao: '1' },
  },
  FIRST_RENTAL: {
    title: `4. ${ONBOARDING_STEPS[3]}`,
    description: null,
    hint: null,
    action: 'Criar aluguel',
    link: '/alugueis/novo',
    query: { ativacao: '1' },
  },
};

/**
 * Descrição do passo do carro enquanto a busca pela placa está desligada
 * (`VEHICLE_LOOKUPS.plateLookup`): o texto da prancha promete a placa, que hoje não existe.
 */
export const FIRST_VEHICLE_WITHOUT_PLATE = 'Só os dados básicos. O resto fica para depois.';

/**
 * "Quando puder" (prancha `OnbUnDash`): lembretes fora da barra, cada um só enquanto não está
 * feito.
 */
export const REMINDER_ORDER: readonly ReminderCode[] = ['AUTO_CHARGE', 'COMPANY_PROFILE'];

export const REMINDER_COPY: Record<
  ReminderCode,
  { title: string; text: string; icon: 'wallet' | 'gear'; link: string }
> = {
  AUTO_CHARGE: {
    title: 'Ligar a cobrança automática (Asaas)',
    text: 'O motorista paga sozinho e você não precisa cobrar.',
    icon: 'wallet',
    link: '/configuracoes/integracoes/asaas',
  },
  COMPANY_PROFILE: {
    title: 'Completar os dados da empresa',
    text: 'Aparecem no contrato e nas cobranças.',
    icon: 'gear',
    link: '/configuracoes',
  },
};

/** Selos na ordem do canvas; um selo que a resposta não trouxe conta como não conquistado. */
export function orderedSeals(data: CompanyAchievements): Seal[] {
  return SEAL_ORDER.map(
    (code) =>
      data.seals.find((s) => s.code === code) ?? {
        code,
        earned: false,
        earnedAt: null,
        progress: null,
      },
  );
}

/**
 * "Falta o 1º aluguel." — para o Nível 2 a frase é a regra dele (o Asaas deixou de ser passo
 * obrigatório, 07/12). Para o Nível 3 a frase lista os selos que faltam, pelo nome.
 */
export function nextLevelMissing(data: CompanyAchievements): string | null {
  const next = data.level.next;
  if (!next) return null;
  if (next.code === 'ACTIVE') return 'Falta o 1º aluguel.';
  const names = next.missingSeals
    .map((code) => SEAL_COPY[code as SealCode]?.name)
    .filter((n): n is string => !!n);
  if (!names.length) return null;
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  return `Falta ${list}.`;
}
