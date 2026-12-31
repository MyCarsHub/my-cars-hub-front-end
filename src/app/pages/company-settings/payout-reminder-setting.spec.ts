import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { PayoutReminderSettings } from '../../types/owner-period.types';
import { PayoutReminderSetting } from './payout-reminder-setting';

describe('PayoutReminderSetting', () => {
  let read: Subject<PayoutReminderSettings>;
  let answer: Subject<PayoutReminderSettings>;
  let save: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<PayoutReminderSetting>;

  beforeEach(() => {
    read = new Subject();
    answer = new Subject();
    save = vi.fn(() => answer);
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        { provide: OwnerPayoutPeriodsService, useValue: { reminder: () => read, saveReminder: save } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(PayoutReminderSetting);
    fixture.detectChanges();
  });

  const el = <T extends HTMLElement>(sel: string) => (fixture.nativeElement as HTMLElement).querySelector<T>(sel);
  const flip = () => {
    el('[role=switch]')!.click();
    fixture.detectChanges();
  };
  const type = (text: string) => {
    const field = el<HTMLInputElement>('[data-payout-reminder-days]')!;
    field.value = text;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const show = (s: PayoutReminderSettings) => {
    read.next(s);
    fixture.detectChanges();
  };

  it('back anterior, sem a rota: o cartão não existe', () => {
    read.error(new HttpErrorResponse({ status: 404 }));
    fixture.detectChanges();
    expect(el('section')).toBeNull();
  });

  it('nasce desligado; ligar pede os dias, sem número sugerido, e salva uma vez só', () => {
    show({ enabled: false, daysAfterRent: null });
    expect(el('[role=switch]')!.getAttribute('aria-checked')).toBe('false');
    flip();
    expect(save).not.toHaveBeenCalled();
    expect(el<HTMLInputElement>('[data-payout-reminder-days]')!.value).toBe('');
    el('[data-payout-reminder-save]')!.click();
    fixture.detectChanges();
    expect(save).not.toHaveBeenCalled();
    expect(el('section')!.textContent).toContain('Informe de 1 a 30 dias.');
    type('31');
    el('[data-payout-reminder-save]')!.click();
    expect(save).not.toHaveBeenCalled();
    type('3');
    el('[data-payout-reminder-save]')!.click();
    el('[data-payout-reminder-save]')!.click();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ enabled: true, daysAfterRent: 3 });
    answer.next({ enabled: true, daysAfterRent: 3 });
    fixture.detectChanges();
    expect(el('[data-payout-reminder-save]')).toBeNull();
  });

  it('desligar vale na hora; a recusa volta a chave e diz por quê', () => {
    show({ enabled: true, daysAfterRent: 5 });
    flip();
    expect(save).toHaveBeenCalledWith({ enabled: false, daysAfterRent: 5 });
    answer.error(new HttpErrorResponse({ status: 403, error: { message: 'Sem acesso a repasses.' } }));
    fixture.detectChanges();
    expect(el('[role=switch]')!.getAttribute('aria-checked')).toBe('true');
    expect(el('[data-payout-reminder-error]')!.textContent).toContain('Sem acesso a repasses.');
  });

  it('resposta perdida não vira "não salvou"', () => {
    save.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    show({ enabled: true, daysAfterRent: 5 });
    type('7');
    el('[data-payout-reminder-save]')!.click();
    fixture.detectChanges();
    expect(el('[data-payout-reminder-error]')!.textContent).toContain('Não recebemos a confirmação');
  });
});
