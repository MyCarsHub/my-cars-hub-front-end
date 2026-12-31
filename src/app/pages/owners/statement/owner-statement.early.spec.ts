import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { NotificationService } from '../../../services/notification.service';
import { DockStore } from '../../../components/core/dock/dock.store';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { STAFF_SETS, everyTestAsOwner, signInStaff } from '../../../services/staff-access.testing';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { VehiclesService } from '../../../services/vehicles.service';
import type { PeriodComplement, PeriodStatement } from '../../../types/owner-period.types';
import { OwnerStatement } from './owner-statement';

everyTestAsOwner();

const WEEK = { key: '2026-12-28', frequency: 'WEEKLY' as const, start: '2026-12-28', end: '2027-01-03' };
/** A semana que ainda corre no dia 30/12, com aluguel já recebido. */
const RUNNING: PeriodStatement = {
  ownerId: 'o1', ownerName: 'Olívia Exemplo', administratorName: null, documentMasked: null, pixKeyMasked: null,
  period: WEEK, status: 'PENDING', feeType: 'PERCENT', feeValue: 2000, rentCents: 56250, feeCents: 11250,
  reimbursementsCents: 0, deductionsCents: 0, adjustmentsCents: 0, totalCents: 45000, feeRule: null, settledLater: false,
  paidOn: null, paidAmountCents: null, hasReceipt: false, markedAt: null, markedByName: null, cars: [], complement: null,
};
const later = (over: Partial<PeriodComplement> = {}): PeriodStatement => ({
  ...RUNNING, status: 'PAID', paidOn: '2026-12-29', paidAmountCents: 45000,
  complement: { differenceCents: 8000, canSettle: true, cars: [], payments: [], ...over },
});
const PAYMENT = { id: 'p1', totalCents: 8000, paidAmountCents: 8000, paidOn: '2026-12-30', markedAt: null, markedByName: null };

describe('repasse antes de o período terminar', () => {
  let fixture: ComponentFixture<OwnerStatement>;
  let read: ReturnType<typeof vi.fn>;
  let settle: ReturnType<typeof vi.fn>;
  let undo: ReturnType<typeof vi.fn>;
  let mark: ReturnType<typeof vi.fn>;

  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-30T15:00:00Z'), toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  async function open(s: PeriodStatement, next = true): Promise<void> {
    read = vi.fn((): Observable<PeriodStatement> => of(s));
    settle = vi.fn((): Observable<PeriodStatement> => new Subject());
    undo = vi.fn((): Observable<PeriodStatement> => new Subject());
    mark = vi.fn((): Observable<PeriodStatement> => new Subject());
    const failed = () => throwError(() => new Error('x'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideNoopAnimations(), ...(next ? [provideUiNextOn()] : []),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'o1' }), queryParamMap: convertToParamMap({ periodo: WEEK.key }) } },
        },
        {
          provide: OwnerPayoutPeriodsService,
          useValue: { periods: () => of([{ period: WEEK }]), statement: read, settle, mark, undoComplement: undo },
        },
        { provide: OwnerPayoutEditService, useValue: { details: failed } },
        { provide: OwnerStatementEmailService, useValue: { owner: failed, status: failed } },
        { provide: VehiclesService, useValue: { getOne: failed } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(OwnerStatement);
    await settled();
  }
  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = (sel: string) => document.querySelector<HTMLElement>(sel);
  const text = (sel: string) => (el(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const dock = () => TestBed.inject(DockStore).offer()!;
  async function press(sel: string): Promise<void> {
    el(sel)!.click();
    await settled();
  }

  it('marca desde já e diz o que acontece com o que chegar depois', async () => {
    await open(RUNNING);
    expect(dock().label()).toBe('Marcar como repassado');
    expect(text('[data-statement-hero-line]')).toBe(
      'Você já pode marcar como repassado. O que chegar depois, até 03/01, aparece como diferença.',
    );
    dock().run();
    await settled();
    expect(text('[data-mark-early]')).toContain('Este período ainda corre.');
  });

  it('back anterior, sem o campo: só depois que o período termina, como era', async () => {
    const { complement: _, ...old } = RUNNING;
    await open(old);
    expect(dock().label()).toBe('Compartilhar');
    expect(el('[data-statement-hero-mark]')).toBeNull();
    expect(text('[data-statement-hero-line]')).toContain('A partir de 04/01/2027 você marca como repassado.');
  });

  it('sem nada recebido ainda não há o que marcar', async () => {
    await open({ ...RUNNING, totalCents: 0, rentCents: 0 });
    expect(el('[data-statement-hero-mark]')).toBeNull();
  });

  it('chegou mais: "Pago em parte", e a diferença sai uma vez só com o toque duplo', async () => {
    await open(later());
    expect(text('[data-statement-chip]')).toBe('Pago em parte');
    expect(text('[data-payout-hero-value]')).toMatch(/80,00/);
    expect(text('[data-later-paid]')).toMatch(/R\$\s450,00/);
    dock().run();
    await settled();
    el('[data-complement-sheet]')!.closest('app-bottom-sheet')!.querySelector<HTMLElement>('[data-sheet-save]')!.click();
    await press('[data-sheet-save]');
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalledWith('o1', WEEK.key, {
      paidOn: '2026-12-30', amountCents: 8000, end: WEEK.end, expectedTotalCents: 8000,
    });
  });

  it('resposta perdida: diz que pode ter sido registrada; diferença que mudou é lida de novo', async () => {
    await open(later());
    settle.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    dock().run();
    await settled();
    await press('[data-sheet-save]');
    expect(text('[data-complement-error]')).toContain('pode ter sido registrada');

    settle.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'mudou' } })));
    read.mockReturnValue(of(later({ differenceCents: 9000 })));
    await press('[data-sheet-save]');
    expect(el('[data-complement-sheet]')).not.toBeNull();
    expect(text('[data-complement-hint]')).toMatch(/R\$\s90,00/);
  });

  const confirmUndo = () => (fixture.componentInstance as unknown as { askUndoSettle(): void }).askUndoSettle();
  const NONE_LEFT = { differenceCents: 0, canSettle: false, payments: [PAYMENT] };

  it('outra pessoa já repassou a diferença (409): a folha sai dizendo por quê e não volta sozinha', async () => {
    await open(later());
    const warned = vi.spyOn(TestBed.inject(NotificationService), 'warning');
    settle.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'mudou' } })));
    read.mockReturnValue(of(later(NONE_LEFT)));
    dock().run();
    await settled();
    await press('[data-sheet-save]');
    expect(el('[data-complement-sheet]')).toBeNull();
    expect(warned).toHaveBeenCalledExactlyOnceWith('Não há mais diferença a repassar neste período.');

    undo.mockReturnValueOnce(of(later()));
    read.mockReturnValue(of(later()));
    confirmUndo();
    await settled();
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Desfazer')!.click();
    await settled();
    expect(text('[data-later-difference]')).toMatch(/80,00/);
    expect(el('[data-complement-sheet]')).toBeNull();
  });

  it('repassada, e a releitura chega antes de a folha sair: sem aviso, e a folha não volta', async () => {
    await open(later());
    const warned = vi.spyOn(TestBed.inject(NotificationService), 'warning');
    settle.mockReturnValueOnce(of(later(NONE_LEFT)));
    read.mockReturnValue(of(later(NONE_LEFT)));
    dock().run();
    await settled();
    await press('[data-sheet-save]');
    expect(warned).not.toHaveBeenCalled();
    read.mockReturnValue(of(later()));
    (fixture.componentInstance as unknown as { open(key: string, soft: boolean): void }).open(WEEK.key, true);
    await settled();
    expect(text('[data-later-difference]')).toMatch(/80,00/);
    expect(el('[data-complement-sheet]')).toBeNull();
  });

  it.each([
    ['diferença', later(), 'settle'],
    ['repasse', RUNNING, 'mark'],
  ] as const)('%s sem resposta: ao fechar a folha o repasse é lido de novo, uma vez', async (_, first, call) => {
    await open(first);
    (call === 'settle' ? settle : mark).mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    dock().run();
    await settled();
    await press(call === 'settle' ? '[data-sheet-save]' : '[data-mark-confirm]');
    expect(read).toHaveBeenCalledTimes(1);
    const sheet = fixture.debugElement.query(By.directive(BottomSheet)).componentInstance as BottomSheet;
    sheet.closed.emit();
    await settled();
    expect(read).toHaveBeenCalledTimes(2);
    expect(el('[data-complement-sheet]')).toBeNull();
    expect(el('app-mark-payout-sheet')).toBeNull();
  });

  const TWICE = { ...later({ differenceCents: 0, canSettle: false, payments: [{ ...PAYMENT, paidOn: '2026-12-31' }] }), paidAmountCents: 53000 };

  it('com a diferença já repassada, os dois dias do Pix, nunca um só', async () => {
    await open(TWICE);
    expect(text('[data-statement-hero-line]')).toContain('Pix em 29/12/2026 e 31/12/2026');
    expect(text('[data-statement-chip]')).toBe('Pago em 29/12 e 31/12');
  });

  it('três dias: todos no texto, nenhum no chip; o mesmo dia não se repete', async () => {
    const pay = (id: string, paidOn: string) => ({ ...PAYMENT, id, paidOn });
    const payments = [pay('a', '2026-12-29'), pay('b', '2026-12-30'), pay('c', '2026-12-31')];
    await open(later({ differenceCents: 0, canSettle: false, payments }));
    expect(text('[data-statement-hero-line]')).toContain('Pix em 29/12/2026, 30/12/2026 e 31/12/2026');
    expect(text('[data-statement-chip]')).toBe('Pago');
  });

  it('falta mais uma diferença: o cartão e a folha dizem os dias do que já saiu', async () => {
    await open(later({ payments: [{ ...PAYMENT, paidOn: '2026-12-30' }] }));
    expect(text('[data-statement-hero-line]')).toContain('com Pix em 29/12/2026 e 30/12/2026.');
    dock().run();
    await settled();
    expect(text('[data-complement-sheet]')).toContain('em 29/12/2026 e 30/12/2026');
  });

  describe('a folha impressa', () => {
    beforeEach(() => vi.stubGlobal('print', vi.fn()));
    afterEach(() => {
      window.dispatchEvent(new Event('afterprint'));
      vi.unstubAllGlobals();
    });
    const print = async (s: PeriodStatement) => {
      await open(s);
      (fixture.componentInstance as unknown as { share(): void }).share();
      await settled();
      return text('app-statement-summary');
    };

    it('repassado em dois dias: o selo diz os dois', async () => {
      await print(TWICE);
      expect(text('[data-paid-seal]')).toBe('Repasse realizado29/12/2026 e 31/12/2026');
    });

    it('ainda falta repassar: o selo não diz que o repasse foi realizado nem que congelou', async () => {
      const page = await print(later());
      expect(text('[data-paid-seal]')).toContain('Pago em parte');
      expect(el('[data-paid-seal]')!.getAttribute('aria-label')).toBe('Pago em parte em 29/12/2026');
      expect(page).toMatch(/Ainda falta repassar R\$\s80,00/);
      expect(page).not.toContain('Repasse realizado');
      expect(page).not.toContain('congelados');
    });

    it('contra o proprietário: rótulo curto, e a frase que explica fica no papel', async () => {
      const page = await print(later({ differenceCents: -8000, canSettle: false }));
      expect([...document.querySelectorAll('app-statement-summary dt')].map((d) => d.textContent?.trim())).toContain('Entrou depois');
      expect(page).toContain('O que entrou depois não foi descontado');
    });
  });

  describe('a folha impressa do período que ainda corre', () => {
    beforeEach(() => vi.stubGlobal('print', vi.fn()));
    afterEach(() => {
      window.dispatchEvent(new Event('afterprint'));
      vi.unstubAllGlobals();
    });
    /** O que sai no papel: sem o que é `no-print`. */
    const printed = () => {
      const paper = el('app-statement-summary')!.cloneNode(true) as HTMLElement;
      paper.querySelectorAll('.no-print').forEach((n) => n.remove());
      return paper.textContent!.replace(/\s+/g, ' ');
    };
    const share = async () => {
      (fixture.componentInstance as unknown as { share(): void }).share();
      await settled();
    };

    it('quem só vê: o período está aberto, nunca "fechou"', async () => {
      signInStaff(STAFF_SETS.Administrativo);
      await open(RUNNING);
      expect(text('[data-statement-hero-line]')).toContain('ainda está aberto');
      await share();
      expect(printed()).toContain('O período ainda está aberto e o valor pode mudar.');
      expect(printed()).not.toContain('O período fechou');
    });

    it('quem só vê, no visual de antes: a tela também', async () => {
      signInStaff(STAFF_SETS.Administrativo);
      await open(RUNNING, false);
      expect(text('[data-statement-ready]')).toBe('O período ainda está aberto e o valor pode mudar.');
      expect(printed()).not.toContain('O período fechou');
    });

    it('quem só vê, período terminado: fechou e falta marcar', async () => {
      signInStaff(STAFF_SETS.Administrativo);
      await open({ ...RUNNING, period: { ...WEEK, key: '2026-12-21', start: '2026-12-21', end: '2026-12-27' } }, false);
      expect(text('[data-statement-ready]')).toBe('O período fechou. Falta marcar como repassado.');
    });

    it('quem marca: o papel também diz que está aberto', async () => {
      await open(RUNNING);
      await share();
      expect(printed()).toContain('O período ainda está aberto e o valor pode mudar.');
      expect(printed()).not.toContain('Marcar como repassado');
    });
  });

  it('contra o proprietário: aparece à parte do que foi pago, e ninguém é cobrado', async () => {
    await open(later({ differenceCents: -8000, canSettle: false }));
    expect(text('[data-statement-chip]')).toContain('Pago em 29/12');
    expect(text('[data-payout-hero-value]')).toMatch(/450,00/);
    expect(text('[data-later-difference]')).toMatch(/Entrou depois\s?menos R\$\s80,00/);
    expect(text('[data-later-negative]')).toContain('nem do próximo repasse');
    expect(dock().label()).toBe('Compartilhar');
  });

  it('desfaz só o último repasse da diferença', async () => {
    await open(later({ differenceCents: 0, canSettle: false, payments: [PAYMENT] }));
    expect(text('[data-later-payment]')).toContain('Diferença repassada em 30/12/2026');
    (fixture.componentInstance as unknown as { askUndoSettle(): void }).askUndoSettle();
    await settled();
    const confirm = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Desfazer')!;
    confirm.click();
    confirm.click();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it.each([0, 500])('desfazer sem resposta (%i): pode ter sido desfeita, nunca "registrada"', async (status) => {
    await open(later({ differenceCents: 0, canSettle: false, payments: [PAYMENT] }));
    undo.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));
    (fixture.componentInstance as unknown as { askUndoSettle(): void }).askUndoSettle();
    await settled();
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Desfazer')!.click();
    await settled();
    const page = document.body.textContent!;
    expect(page).toContain('Não recebemos a confirmação. A diferença pode ter sido desfeita');
    expect(page).not.toContain('pode ter sido registrada');
    expect(read).toHaveBeenCalledTimes(2);
  });
});
