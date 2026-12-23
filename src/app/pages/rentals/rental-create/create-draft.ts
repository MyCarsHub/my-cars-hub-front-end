import { FormArray, FormBuilder } from '@angular/forms';

import { SessionService } from '../../../services/session.service';
import { RentalBillingFrequency } from '../../../types/rental.types';
import { CaucaoPartGroup, PeriodPartGroup, createRentalForm, newCaucaoPart, newPeriodPart } from './create-form';

/** Chave nova (não lê o rascunho do passo a passo nem o do formulário de hoje). */
export const CREATE_DRAFT_PREFIX = 'rentalCreateDraft';

export interface CreateDraft {
  v: 1;
  form: Record<string, unknown>;
  parts: Array<{ amount: string; due: string }>;
  periodParts?: Array<{ amount: string; offset: number }>;
  /** O usuário já mexeu no valor de uma parte: ela não se redivide mais sozinha. */
  caucaoPartsEdited?: boolean;
  periodPartsEdited?: boolean;
  selected: number[];
  selectedFreq: RentalBillingFrequency;
}

const FREQUENCIES: readonly unknown[] = ['DAILY', 'WEEKLY', 'MONTHLY'];
/** Os campos de escolha: só estes valores existem. */
const CHOICES: Record<string, readonly unknown[]> = {
  billingFrequency: FREQUENCIES,
  discountType: ['AMOUNT', 'PERCENT'],
  splitScope: ['ALL', 'SOME'],
  splitUnit: ['DAYS', 'WEEKS', 'MONTHS'],
  lateFineType: ['PERCENT', 'FIXED'],
};

/** Só os campos que o formulário conhece, com valor do tipo dele; o resto fica com o padrão. */
function knownValues(form: Record<string, unknown>): Record<string, unknown> {
  const defaults: Record<string, unknown> = createRentalForm(new FormBuilder()).getRawValue();
  return Object.fromEntries(
    Object.entries(form).filter(
      ([name, value]) => Object.hasOwn(defaults, name) && typeof value === typeof defaults[name] && (CHOICES[name]?.includes(value) ?? true),
    ),
  );
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * O rascunho do Novo aluguel, por usuário e empresa, no sessionStorage: os atalhos navegam na mesma
 * aba e a página volta como estava. A chave é a de quando a tela abriu: numa troca de empresa a
 * sessão já é a nova enquanto esta tela ainda termina.
 */
export class CreateDraftStore {
  private readonly key: string | null;

  constructor(private readonly session: SessionService) {
    this.key = this.now();
  }

  private now(): string | null {
    const userId = this.session.getItem('id');
    const companyId = this.session.getItem('selectedCompanyId');
    return userId && companyId ? `${CREATE_DRAFT_PREFIX}:${userId}:${companyId}` : null;
  }

  /** A sessão ainda é a da pessoa e da empresa que abriram esta tela? */
  sameSession(): boolean {
    return this.key === this.now();
  }

  read(): CreateDraft | null {
    const raw = this.key ? this.session.getItem(this.key) : null;
    if (!raw) return null;
    // Um rascunho estragado não vale: a página abre como se ele não existisse.
    try {
      const d = JSON.parse(raw) as CreateDraft;
      if (d?.v !== 1 || !d.form || typeof d.form !== 'object') return null;
      return {
        ...d,
        form: knownValues(d.form),
        parts: (d.parts ?? []).map((p) => ({ amount: text(p.amount), due: text(p.due) })),
        periodParts: d.periodParts?.map((p) => ({ amount: text(p.amount), offset: Number(p.offset) || 0 })),
        selected: (d.selected ?? []).filter((i) => Number.isInteger(i)),
        selectedFreq: FREQUENCIES.includes(d.selectedFreq) ? d.selectedFreq : 'WEEKLY',
      };
    } catch {
      return null;
    }
  }

  write(draft: CreateDraft): void {
    if (this.key && this.sameSession()) this.session.setItem(this.key, JSON.stringify(draft));
  }

  drop(): void {
    if (this.key) this.session.removeItem(this.key);
  }
}

/** Devolve as partes do rascunho às duas listas. */
export function restoreParts(draft: CreateDraft, caucao: FormArray<CaucaoPartGroup>, periods: FormArray<PeriodPartGroup>): void {
  draft.parts.forEach((p) => caucao.push(newCaucaoPart(p.amount, p.due)));
  draft.periodParts?.forEach((p) => periods.push(newPeriodPart(p.amount, p.offset)));
}
