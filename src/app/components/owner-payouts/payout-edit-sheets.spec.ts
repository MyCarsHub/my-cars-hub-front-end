import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { CarSince, CarSincePreview, PayoutDatesPreview } from '../../types/owner-payout-edit.types';
import { PeriodStatement } from '../../types/owner-period.types';
import { CarSinceSheet } from './car-since-sheet';
import { ChangePayoutDatesSheet } from './change-payout-dates-sheet';
import { EditPayoutSheet } from './edit-payout-sheet';
import { amountField, locked, pickDay } from './payout-sheets.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const WEEK = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-13' };
const TWO = { ...WEEK, end: '2026-12-20' };
const NOTHING = { payments: 0, totalCents: 0, cars: [] };
const PREVIEW: PayoutDatesPreview = {
  period: TWO, suggested: WEEK, chosen: true, status: 'PENDING', totalCents: 175500, previousTotalCents: 58500,
  rentCents: 195000, feeCents: 19500, feeType: 'PERCENT', feeValue: 1000,
  nextStart: '2026-12-21', markFrom: '2026-12-21', leftOut: NOTHING,
};
const STATEMENT = {
  ownerId: 'o1', ownerName: 'Sérgio Exemplo', period: WEEK, status: 'PAID', totalCents: 58500,
  paidOn: '2026-12-14', paidAmountCents: 58500, hasReceipt: true, cars: [],
} as unknown as PeriodStatement;
const CAR: CarSince = {
  vehicleId: 'v1', plate: 'TST1L21', brand: 'Volkswagen', model: 'Polo', since: '2026-12-22', earliestSince: null,
  firstRentalStart: '2026-11-30', leftOutPayments: 3, leftOutCents: 195000, rentDays: ['2026-12-07'], lastChange: null,
};
const SINCE_PREVIEW: CarSincePreview = {
  vehicleId: 'v1', since: null, period: WEEK, totalCents: 117000, previousTotalCents: 58500, leftOut: NOTHING,
  weeks: [
    { start: '2026-12-07', end: '2026-12-13', cents: 65000, inThisPayout: true },
    { start: '2026-12-14', end: '2026-12-20', cents: 130000, inThisPayout: false },
  ],
};
const refusal = (status: number, message: string, field = 'start') =>
  new HttpErrorResponse({ status, error: { message, fieldErrors: { [field]: message } } });
const refused = (status: number, message: string, field = 'start') => throwError(() => refusal(status, message, field));

describe.each([false, true])('folhas do repasse editável (visual novo: %s)', (next) => {
  let edit: Record<
    'days' | 'previewDates' | 'saveDates' | 'editPaid' | 'carsSince' | 'previewCarSince' | 'saveCarSince',
    ReturnType<typeof vi.fn>
  >;
  let uploadReceipt: ReturnType<typeof vi.fn>;
  let periods: ReturnType<typeof vi.fn>;
  let toast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'));
    toast = { success: vi.fn(), error: vi.fn() };
    uploadReceipt = vi.fn();
    periods = vi.fn(() => of([{ period: { ...WEEK, key: '2026-12-21', start: '2026-12-21', end: '2026-12-27' } }]));
    edit = {
      days: vi.fn(() => of({
        paid: [{ ...WEEK, key: '2026-11-30', start: '2026-11-30', end: '2026-12-06' }],
        rentDays: [{ day: '2026-12-07', cents: 65000 }],
      })),
      previewDates: vi.fn(() => of(PREVIEW)),
      saveDates: vi.fn(() => of({ ...STATEMENT, period: TWO })),
      editPaid: vi.fn(() => of({ ...STATEMENT, paidOn: '2026-12-15' })),
      carsSince: vi.fn(() => of([CAR])),
      previewCarSince: vi.fn(() => of(SINCE_PREVIEW)),
      saveCarSince: vi.fn(() => of({ ...CAR, since: null })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        ...(next ? [provideUiNextOn()] : []),
        { provide: OwnerPayoutEditService, useValue: edit },
        { provide: OwnerPayoutPeriodsService, useValue: { uploadReceipt, periods } },
        { provide: NotificationService, useValue: toast },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  const settle = (f: ComponentFixture<unknown>) => {
    f.detectChanges();
    vi.advanceTimersByTime(600);
    f.detectChanges();
  };
  const $ = (f: ComponentFixture<unknown>, sel: string) => (f.nativeElement as HTMLElement).querySelector<HTMLElement>(sel);
  const text = (f: ComponentFixture<unknown>, sel: string) => ($(f, sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (f: ComponentFixture<unknown>, sel: string) => {
    $(f, sel)!.click();
    settle(f);
  };
  const save = (f: ComponentFixture<unknown>) => $(f, '[data-sheet-save]') as HTMLButtonElement;

  describe('Mudar datas', () => {
    function open() {
      const f = TestBed.createComponent(ChangePayoutDatesSheet);
      f.componentRef.setInput('ownerId', 'o1');
      f.componentRef.setInput('ownerName', 'Sérgio Exemplo');
      f.componentRef.setInput('period', WEEK);
      const done = vi.fn();
      const closed = vi.fn();
      f.componentInstance.done.subscribe(done);
      f.componentInstance.closed.subscribe(closed);
      settle(f);
      return { f, done, closed };
    }
    const extend = (f: ComponentFixture<unknown>) => {
      click(f, '[data-calendar-end="end"]');
      click(f, '[data-day="2026-12-20"]');
    };

    it('mostra a prévia do back, o começo do próximo e salva', () => {
      const { f, done, closed } = open();
      expect(save(f).disabled).toBe(true);
      expect($(f, '[data-day="2026-12-03"]')?.getAttribute('aria-disabled')).toBe('true');
      extend(f);
      expect(edit.previewDates).toHaveBeenLastCalledWith('o1', '2026-12-07', { start: '2026-12-07', end: '2026-12-20' });
      expect(text(f, '[data-preview-total]')).toBe('R$ 1.755,00');
      expect(text(f, '[data-preview-before]')).toBe('Antes R$ 585,00');
      expect(text(f, '[data-preview-line]')).toBe('R$ 1.950,00 recebidos, menos 10% de taxa');
      expect(text(f, '[data-dates-next]')).toContain('O próximo começa em 21/12');
      click(f, '[data-sheet-save]');
      expect(edit.saveDates).toHaveBeenCalledWith('o1', '2026-12-07', { start: '2026-12-07', end: '2026-12-20' });
      expect(toast.success).toHaveBeenCalledWith('Datas salvas. O repasse agora é de 07/12 a 20/12.');
      expect(done).toHaveBeenCalledTimes(1);
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('não salvou: a folha fica aberta com o motivo e as datas que continuam valendo', () => {
      const { f, done, closed } = open();
      edit.saveDates.mockReturnValue(refused(503, 'Serviço indisponível.'));
      extend(f);
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-dates-error]')).toContain('Continua valendo 07/12 a 13/12.');
      expect(save(f).textContent?.trim()).toBe('Tentar de novo');
      expect(save(f).disabled).toBe(false);
      expect([done, closed, toast.success].map((s) => s.mock.calls.length)).toEqual([0, 0, 0]);
    });

    it('o repasse mudou no meio: uma saída só, atualizar a tela', () => {
      const { f, closed } = open();
      const stale = vi.fn();
      f.componentInstance.stale.subscribe(stale);
      edit.saveDates.mockReturnValue(refused(409, 'Essas datas acabaram de mudar. Atualize a tela.', 'period'));
      extend(f);
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-dates-error]')).toBe(
        'As datas não foram salvas Essas datas acabaram de mudar. Atualize a tela.',
      );
      expect(save(f).textContent?.trim()).toBe('Atualizar a tela');
      expect(closed).not.toHaveBeenCalled();
      click(f, '[data-sheet-save]');
      expect(edit.saveDates).toHaveBeenCalledTimes(1);
      expect([stale.mock.calls.length, closed.mock.calls.length]).toEqual([1, 1]);
    });

    it('total e "Antes": no rodapé fixo, junto do botão; no visual novo, no cartão branco', () => {
      const { f } = open();
      extend(f);
      const place = next ? 'app-painted-card' : 'app-sheet-actions';
      expect($(f, `${place} [data-preview-total]`)).not.toBeNull();
      expect($(f, `${place} [data-preview-before]`)).not.toBeNull();
    });

    it('duas escolhas seguidas: a resposta da antiga não aparece nem trava o salvar', () => {
      const { f } = open();
      const first = new Subject<PayoutDatesPreview>();
      const second = new Subject<PayoutDatesPreview>();
      edit.previewDates.mockReturnValueOnce(first).mockReturnValueOnce(second);
      click(f, '[data-calendar-end="end"]');
      click(f, '[data-day="2026-12-20"]');
      $(f, '[data-day="2026-12-19"]')!.click();
      f.detectChanges();
      // A antiga responde dentro da espera da nova.
      first.error(refusal(409, 'Recusa das datas antigas.'));
      f.detectChanges();
      expect($(f, '[data-dates-refused]')).toBeNull();
      settle(f);
      second.next({ ...PREVIEW, totalCents: 160000 });
      f.detectChanges();
      expect(text(f, '[data-preview-total]')).toBe('R$ 1.600,00');
      expect($(f, '[data-dates-refused]')).toBeNull();
      expect(save(f).disabled).toBe(false);
    });

    it('o limite do calendário inclui o fim sugerido pelo back', () => {
      edit.previewDates.mockReturnValue(of({ ...PREVIEW, suggested: { ...WEEK, end: '2026-12-30' } }));
      const { f } = open();
      click(f, '[data-calendar-end="end"]');
      expect($(f, '[data-day="2026-12-30"]')?.getAttribute('aria-disabled')).not.toBe('true');
      expect($(f, '[data-day="2026-12-31"]')?.getAttribute('aria-disabled')).toBe('true');
    });

    it('período de hoje com datas escolhidas (23 a 29/12): dá para escolher até o fim dele', () => {
      vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
      periods.mockReturnValue(of([{ period: { ...WEEK, key: '2026-12-23', start: '2026-12-23', end: '2026-12-29' } }]));
      const { f } = open();
      expect(periods).toHaveBeenCalledWith('o1', 1);
      click(f, '[data-calendar-end="end"]');
      expect($(f, '[data-day="2026-12-30"]')?.getAttribute('aria-disabled')).toBe('true');
      click(f, '[data-day="2026-12-29"]');
      expect(edit.previewDates).toHaveBeenLastCalledWith('o1', '2026-12-07', { start: '2026-12-07', end: '2026-12-29' });
    });

    it('o dia não começa mais um período (400 em period): a prévia também oferece atualizar a tela', () => {
      edit.previewDates.mockReturnValue(refused(400, 'Esse dia não é o início de um período.', 'period'));
      const { f, closed } = open();
      const stale = vi.fn();
      f.componentInstance.stale.subscribe(stale);
      expect(text(f, '[data-dates-refused]')).toContain('Esse dia não é o início de um período.');
      expect(save(f).textContent?.trim()).toBe('Atualizar a tela');
      expect(save(f).disabled).toBe(false);
      click(f, '[data-sheet-save]');
      expect([edit.saveDates, stale, closed].map((s) => s.mock.calls.length)).toEqual([0, 1, 1]);
    });

    it('toque atrasado enquanto a folha sai não salva de novo', () => {
      const { f } = open();
      extend(f);
      const button = save(f);
      button.click();
      f.detectChanges();
      expect(locked(button)).toBe(true);
      button.click();
      settle(f);
      expect(edit.saveDates).toHaveBeenCalledTimes(1);
    });

    it('datas que atravessam um repasse feito: o motivo do back e o primeiro dia livre', () => {
      const { f } = open();
      const message = 'Os dias de 30/11 a 06/12 já foram repassados. Escolha dias fora desse período ou desfaça aquele repasse.';
      edit.previewDates.mockReturnValue(refused(409, message));
      click(f, '[data-calendar-prev]');
      click(f, '[data-day="2026-11-29"]');
      expect(text(f, '[data-dates-refused]')).toContain(message);
      expect(save(f).disabled).toBe(true);
      edit.previewDates.mockReturnValue(of(PREVIEW));
      expect(text(f, '[data-dates-fix]')).toBe('Usar 07/12');
      click(f, '[data-dates-fix]');
      expect(edit.previewDates).toHaveBeenLastCalledWith('o1', '2026-12-07', { start: '2026-12-07', end: '2026-12-13' });
      expect($(f, '[data-dates-refused]')).toBeNull();
    });

    it('volta para as datas sugeridas', () => {
      const { f } = open();
      expect($(f, '[data-dates-suggested]')).toBeNull();
      extend(f);
      click(f, '[data-dates-suggested]');
      expect(edit.previewDates).toHaveBeenLastCalledWith('o1', '2026-12-07', { start: '2026-12-07', end: '2026-12-13' });
    });
  });

  describe('Desde quando conta?', () => {
    function open(include: boolean, car: CarSince = CAR) {
      edit.carsSince.mockReturnValue(of([car]));
      const f = TestBed.createComponent(CarSinceSheet);
      f.componentRef.setInput('ownerId', 'o1');
      f.componentRef.setInput('ownerName', 'Sérgio Exemplo');
      f.componentRef.setInput('vehicleId', 'v1');
      f.componentRef.setInput('periodKey', '2026-12-07');
      f.componentRef.setInput('include', include);
      const done = vi.fn();
      const closed = vi.fn();
      f.componentInstance.done.subscribe(done);
      f.componentInstance.closed.subscribe(closed);
      settle(f);
      return { f, done, closed };
    }

    it('incluir: já abre em "desde o início", com o que entra e o novo total', () => {
      const { f, done } = open(true);
      expect(edit.previewCarSince).toHaveBeenLastCalledWith('o1', 'v1', null, '2026-12-07');
      const weeks = Array.from(f.nativeElement.querySelectorAll('[data-since-week]') as NodeListOf<HTMLElement>, (w) =>
        (w.textContent ?? '').replace(/\s+/g, ' ').replace(/ (?=Entra|Sai)/, '').trim(),
      );
      expect(weeks).toEqual([
        '07/12 a 13/12Entra neste repasse+ R$ 650,00',
        '14/12 a 20/12Entra em outro repasse+ R$ 1.300,00',
      ]);
      expect(text(f, '[data-preview-total]')).toBe('R$ 1.170,00');
      expect(save(f).textContent?.trim()).toBe('Incluir no repasse');
      click(f, '[data-sheet-save]');
      expect(edit.saveCarSince).toHaveBeenCalledWith('o1', 'v1', null);
      expect(toast.success).toHaveBeenCalledWith('Data salva. TST1L21: conta desde o início.');
      expect(done).toHaveBeenCalledTimes(1);
    });

    it('07 a 13/12 já repassado: o aluguel de 09/12 cai no repasse aberto de 14 a 20/12', () => {
      const note = (period: typeof WEEK, inThisPayout: boolean, cents = 65000) => {
        const week = { start: '2026-12-07', end: '2026-12-13', cents, inThisPayout };
        edit.previewCarSince.mockReturnValue(of({ ...SINCE_PREVIEW, period, weeks: [week] }));
        const { f } = open(true);
        // No visual novo, quando tudo entra neste repasse, quem diz é o título da lista.
        const heading = $(f, '[data-since-week]')!.closest('div')!.querySelector('h3')?.textContent;
        return text(f, '[data-since-week]')
          .replace(/ (?=Entra|Sai)/, '')
          .replace(/ \+/, `${heading}+`);
      };
      // Visto do repasse aberto, o dinheiro entra nele; visto do já feito, vai para outro.
      const later = { ...WEEK, key: '2026-12-14', start: '2026-12-14', end: '2026-12-20' };
      expect(note(later, true)).toBe('07/12 a 13/12Entra neste repasse+ R$ 650,00');
      expect(note(WEEK, false)).toBe('07/12 a 13/12Entra em outro repasse+ R$ 650,00');
      expect(note(WEEK, false, -65000)).toBe('07/12 a 13/12Sai de outro repasse− R$ 650,00');
    });

    it('mudar a data: abre no dia de hoje do carro, sem nada a salvar, e aceita outro dia', () => {
      const { f, closed } = open(false);
      expect(save(f).disabled).toBe(true);
      click(f, '[data-day="2026-12-14"]');
      expect(edit.previewCarSince).toHaveBeenLastCalledWith('o1', 'v1', '2026-12-14', '2026-12-07');
      expect(text(f, '[data-testid="reason-DAY"]')).toContain('Conta desde 14/12/2026');
      edit.saveCarSince.mockReturnValue(refused(503, 'Serviço indisponível.'));
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-since-error]')).toContain('Conta desde 22/12/2026, como antes.');
      expect(save(f).textContent?.trim()).toBe('Tentar de novo');
      const stale = vi.fn();
      f.componentInstance.stale.subscribe(stale);
      edit.saveCarSince.mockReturnValue(
        refused(409, 'Esse carro acabou de mudar de proprietário. Atualize a tela.', 'vehicleId'),
      );
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-since-error]')).toContain('Esse carro acabou de mudar de proprietário. Atualize a tela.');
      expect(save(f).textContent?.trim()).toBe('Atualizar a tela');
      expect(closed).not.toHaveBeenCalled();
      click(f, '[data-sheet-save]');
      expect([stale.mock.calls.length, closed.mock.calls.length]).toEqual([1, 1]);
    });

    it('duas escolhas seguidas: a resposta da antiga não aparece nem trava o salvar', () => {
      const { f } = open(false);
      const first = new Subject<CarSincePreview>();
      const second = new Subject<CarSincePreview>();
      edit.previewCarSince.mockReturnValueOnce(first).mockReturnValueOnce(second);
      click(f, '[data-day="2026-12-14"]');
      $(f, '[data-day="2026-12-15"]')!.click();
      f.detectChanges();
      first.error(refusal(409, 'Recusa do dia antigo.'));
      f.detectChanges();
      expect(text(f, 'app-car-since-sheet, app-bottom-sheet')).not.toContain('Recusa do dia antigo.');
      settle(f);
      second.next({ ...SINCE_PREVIEW, totalCents: 90000 });
      f.detectChanges();
      expect(text(f, '[data-preview-total]')).toBe('R$ 900,00');
      expect(text(f, 'app-bottom-sheet')).not.toContain('Recusa do dia antigo.');
      expect(save(f).disabled).toBe(false);
    });

    it('outro proprietário já recebeu: "desde o início" some e o limite é dito', () => {
      const { f } = open(true, { ...CAR, earliestSince: '2026-12-07' });
      expect($(f, '[data-testid="reason-BEGINNING"]')).toBeNull();
      expect(text(f, '[data-since-limit]')).toContain('07/12/2026');
      expect(edit.previewCarSince).toHaveBeenLastCalledWith('o1', 'v1', '2026-12-07', '2026-12-07');
    });
  });

  describe('Editar repasse', () => {
    function open() {
      const f = TestBed.createComponent(EditPayoutSheet);
      f.componentRef.setInput('ownerId', 'o1');
      f.componentRef.setInput('statement', STATEMENT);
      const done = vi.fn();
      const closed = vi.fn();
      f.componentInstance.done.subscribe(done);
      f.componentInstance.closed.subscribe(closed);
      settle(f);
      return { f, done, closed };
    }
    const day = (f: ComponentFixture<unknown>, value: string) => pickDay(next, value, () => settle(f));

    it('manda só o que mudou e mostra de quanto para quanto', () => {
      const { f, done, closed } = open();
      expect(amountField(next).value).toBe('585,00');
      expect(save(f).disabled).toBe(true);
      day(f, '2026-12-15');
      expect(text(f, '[data-edit-changes] dd')).toBe('de 14/12 para 15/12');
      expect(f.nativeElement.querySelectorAll('[data-edit-changes] dd').length).toBe(1);
      click(f, '[data-sheet-save]');
      expect(edit.editPaid).toHaveBeenCalledWith('o1', '2026-12-07', { paidOn: '2026-12-15' });
      expect(toast.success).toHaveBeenCalledWith('Repasse atualizado.');
      expect([done.mock.calls.length, closed.mock.calls.length]).toEqual([1, 1]);
    });

    it('recusado: fica aberta com o motivo; dia no futuro nem chega ao back', () => {
      const { f, closed } = open();
      // O calendário do visual novo nem deixa escolher; o campo de hoje aceita e a folha recusa.
      expect(day(f, '2026-12-23')).toBe(!next);
      click(f, '[data-sheet-save]');
      expect(edit.editPaid).not.toHaveBeenCalled();
      if (!next) expect(text(f, '[data-mark-error="paidOn"]')).toContain('não pode ser no futuro');
      edit.editPaid.mockReturnValue(refused(404, 'Esse repasse não está marcado como feito.'));
      day(f, '2026-12-15');
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-edit-error]')).toBe('As mudanças não foram salvas. Esse repasse não está marcado como feito.');
      expect(closed).not.toHaveBeenCalled();
    });

    it('salvou o dia e o comprovante falhou: diz isso e tenta só o arquivo', () => {
      const { f, done } = open();
      uploadReceipt.mockReturnValue(refused(400, 'Arquivo inválido.'));
      const picker = $(f, '[data-attachment-input]') as HTMLInputElement;
      Object.defineProperty(picker, 'files', { value: [new File(['x'], 'pix.pdf', { type: 'application/pdf' })] });
      picker.dispatchEvent(new Event('change'));
      day(f, '2026-12-15');
      click(f, '[data-sheet-save]');
      expect(text(f, 'app-sheet-actions [data-edit-error]')).toBe('O valor e o dia foram salvos, mas o comprovante não subiu. Arquivo inválido.');
      uploadReceipt.mockReturnValue(of(STATEMENT));
      click(f, '[data-sheet-save]');
      expect(edit.editPaid).toHaveBeenCalledTimes(1);
      expect(uploadReceipt).toHaveBeenCalledTimes(2);
      expect(done).toHaveBeenCalledTimes(1);
    });
  });
});
