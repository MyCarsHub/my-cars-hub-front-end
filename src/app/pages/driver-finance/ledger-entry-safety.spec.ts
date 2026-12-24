import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { DriverEarnings } from './driver-earnings';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY, income } from './driver-finance.testing';
import { LedgerItem, LedgerItemRequest } from './driver-finance.types';
import { LedgerEntrySheet } from './ledger-entry-sheet';

/** Writes and reads that answer only when the spec says so. */
class SlowSource extends FakeFinanceSource {
  readonly writes: Subject<LedgerItem>[] = [];
  readonly removals: Subject<void>[] = [];
  readonly reads: Subject<LedgerItem[]>[] = [];
  slowReads = false;

  override create(request: LedgerItemRequest): Observable<LedgerItem> {
    this.created.push(request);
    const answer = new Subject<LedgerItem>();
    this.writes.push(answer);
    return answer;
  }

  override remove(id: string): Observable<void> {
    this.removed.push(id);
    const answer = new Subject<void>();
    this.removals.push(answer);
    return answer;
  }

  override list(...args: Parameters<FakeFinanceSource['list']>): Observable<LedgerItem[]> {
    if (!this.slowReads) return super.list(...args);
    const answer = new Subject<LedgerItem[]>();
    this.reads.push(answer);
    return answer;
  }
}

/** Defects of today's screens, which every driver has: the key is OFF here. */
describe('lançamentos do motorista: nada se perde nem chega na tela errada', () => {
  let source: SlowSource;

  function mount<T>(component: Type<T>): ComponentFixture<T> {
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return fixture;
  }

  const q = <E extends HTMLElement>(sel: string) => document.body.querySelector<E>(sel);
  const press = (fixture: ComponentFixture<unknown>, sel: string) => {
    q(sel)!.click();
    fixture.detectChanges();
  };
  const button = (label: string) =>
    [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

  function startSaving(fixture: ComponentFixture<unknown>): void {
    press(fixture, '[data-action="new"]');
    const amount = q<HTMLInputElement>('[data-field="amount"]')!;
    amount.value = '50,00';
    amount.dispatchEvent(new Event('input'));
    press(fixture, '[data-action="save"]');
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    source = new SlowSource();
    source.items = [income()];
  });

  it('excluir pergunta antes, e desistir não apaga', async () => {
    const fixture = mount(DriverEarnings);
    press(fixture, '[data-row]');
    press(fixture, '[data-action="remove"]');
    expect(source.removed).toEqual([]);
    button('Voltar')!.click();
    fixture.detectChanges();
    expect(source.removed).toEqual([]);
    expect(q('[data-field="amount"]')).not.toBeNull();
    await vi.waitFor(() => expect(button('Excluir')).toBeUndefined());

    press(fixture, '[data-action="remove"]');
    button('Excluir')!.click();
    fixture.detectChanges();
    expect(source.removed).toEqual(['g1']);
  });

  it('a resposta que chega depois de trocar de empresa não avisa nem entra na lista', () => {
    const fixture = mount(DriverEarnings);
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    startSaving(fixture);
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
    source.writes[0].next({ ...source.created[0], id: 'n1' });
    fixture.detectChanges();
    expect(success).not.toHaveBeenCalled();
    expect(document.body.querySelectorAll('[data-row]')).toHaveLength(1);
    // The dropped answer frees the popup: it can be closed.
    source.writes[0].complete();
    fixture.detectChanges();
    expect(q<HTMLButtonElement>('[data-action="save"]')!.disabled).toBe(false);
    TestBed.inject(SessionService).removeItem('selectedCompanyId');
  });

  it('a resposta que chega depois de sair da página não fala com ninguém', () => {
    const fixture = mount(DriverEarnings);
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    startSaving(fixture);
    fixture.destroy();
    expect(() => source.writes[0].next({ ...source.created[0], id: 'n1' })).not.toThrow();
    expect(success).not.toHaveBeenCalled();
  });

  it('dois envios do lançamento mandam um só', () => {
    const fixture = mount(DriverEarnings);
    press(fixture, '[data-action="new"]');
    const amount = q<HTMLInputElement>('[data-field="amount"]')!;
    amount.value = '50,00';
    amount.dispatchEvent(new Event('input'));
    const form = q('#ledger-entry-form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(source.created).toHaveLength(1);
  });

  function startRemoving(fixture: ComponentFixture<unknown>, taps = 1): void {
    press(fixture, '[data-row]');
    press(fixture, '[data-action="remove"]');
    const yes = button('Excluir')!;
    for (let i = 0; i < taps; i++) yes.click();
    fixture.detectChanges();
  }

  it('dois toques em Excluir apagam uma vez só', () => {
    startRemoving(mount(DriverEarnings), 2);
    expect(source.removed).toEqual(['g1']);
  });

  it('a exclusão que responde depois de sair da página não fala com ninguém', () => {
    const fixture = mount(DriverEarnings);
    const success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    startRemoving(fixture);
    fixture.destroy();
    expect(() => source.removals[0].next()).not.toThrow();
    expect(success).not.toHaveBeenCalled();
  });

  it('a exclusão descartada ao trocar de empresa solta a pergunta', async () => {
    const fixture = mount(DriverEarnings);
    startRemoving(fixture);
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
    source.removals[0].next();
    source.removals[0].complete();
    fixture.detectChanges();
    button('Voltar')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(button('Voltar')).toBeUndefined();
    });
    TestBed.inject(SessionService).removeItem('selectedCompanyId');
  });

  it('pedir para excluir outro durante um envio não troca o que está sendo enviado', () => {
    const fixture = mount(DriverEarnings);
    startSaving(fixture);
    fixture.debugElement
      .query(By.directive(LedgerEntrySheet))
      .componentInstance.askRemove(source.items[0]);
    fixture.detectChanges();
    expect(q<HTMLInputElement>('[data-field="amount"]')!.value).toBe('50,00');
    expect(q<HTMLButtonElement>('[data-action="save"]')!.disabled).toBe(true);
  });

  it('duas leituras ao mesmo tempo: a primeira a sair não apaga a última', () => {
    source.slowReads = true;
    const fixture = mount(DriverEarnings);
    fixture.componentInstance.load();
    source.reads[1].next([income({ id: 'novo' })]);
    source.reads[1].complete();
    source.reads[0].next([income({ id: 'velho' }), income({ id: 'velho-2' })]);
    source.reads[0].complete();
    fixture.detectChanges();
    expect(document.body.querySelectorAll('[data-row]')).toHaveLength(1);
  });
});
