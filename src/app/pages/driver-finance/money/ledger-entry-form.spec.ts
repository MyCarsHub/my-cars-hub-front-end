import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DriverFinanceClock } from '../driver-finance.clock';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from '../driver-finance.source';
import { FakeFinanceSource, TODAY, income } from '../driver-finance.testing';
import { LedgerEntrySheet } from '../ledger-entry-sheet';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { By } from '@angular/platform-browser';

@Component({
  imports: [LedgerEntrySheet],
  providers: [DriverFinanceClock],
  template: `<app-ledger-entry-sheet />`,
})
class Host {
  readonly sheet = viewChild.required(LedgerEntrySheet);
}

describe('abrir o lançamento enquanto o popup ainda sai', () => {
  let fixture: ComponentFixture<Host>;
  const popup = () => fixture.debugElement.query(By.directive(BottomSheet));
  const sheet = () => popup().componentInstance as BottomSheet;
  const amount = () => popup().nativeElement.ownerDocument.querySelector('[data-entry] [data-amount-box]') as HTMLInputElement | null;

  beforeEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        provideUiNextOn(),
        { provide: DriverFinanceSource, useValue: new FakeFinanceSource() },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    fixture.componentInstance.sheet().openCreate('INCOME');
    fixture.detectChanges();
  });

  /** The way out of the popup, held where it is: its end is the spec's to say. */
  function leaving(): () => void {
    const old = sheet();
    let end: () => void = () => undefined;
    const live = (old as unknown as { live: { leave(gone: () => void): void } }).live;
    live.leave = (gone) => (end = gone);
    old.requestClose();
    fixture.detectChanges();
    return () => {
      end();
      fixture.detectChanges();
    };
  }

  it.each([
    ['Lançar', () => fixture.componentInstance.sheet().openCreate('INCOME')],
    ['uma linha', () => fixture.componentInstance.sheet().openEdit(income({ amount: 9900 }))],
  ])('tocar em %s abre um popup novo, e o fim do antigo não o fecha', (_, open) => {
    const old = sheet();
    const finish = leaving();
    open();
    fixture.detectChanges();
    expect(sheet() === old).toBe(false);
    finish();
    expect(!!popup()).toBe(true);
    expect(amount()).not.toBeNull();
  });

  it('sem tocar em nada, ele sai e fica fechado', () => {
    leaving()();
    expect(!!popup()).toBe(false);
    fixture.componentInstance.sheet().openCreate('INCOME');
    fixture.detectChanges();
    expect(!!popup()).toBe(true);
  });
});
