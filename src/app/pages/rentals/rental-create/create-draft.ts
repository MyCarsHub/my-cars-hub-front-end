import { FormArray } from '@angular/forms';

import { SessionService } from '../../../services/session.service';
import { RentalBillingFrequency } from '../../../types/rental.types';
import { CaucaoPartGroup, PeriodPartGroup, newCaucaoPart, newPeriodPart } from './create-form';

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
        parts: (d.parts ?? []).map((p) => ({ amount: String(p.amount ?? ''), due: String(p.due ?? '') })),
        periodParts: d.periodParts?.map((p) => ({ amount: String(p.amount ?? ''), offset: Number(p.offset) || 0 })),
        selected: (d.selected ?? []).filter((i) => Number.isInteger(i)),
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
