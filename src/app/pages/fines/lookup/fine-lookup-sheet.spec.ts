import { Component, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSheet } from './fine-lookup-sheet';
import { lookupSettings } from './fine-lookup.testing';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';

@Component({
  imports: [FineLookupSheet],
  template: `
    @if (open()) {
      <app-fine-lookup-sheet
        [settings]="settings()"
        (saved)="saved = $event"
        (refreshed)="refreshed = $event"
        (closed)="open.set(false)"
      />
    }
  `,
})
class Host {
  readonly open = signal(true);
  readonly settings = signal<FineLookupSettings>(lookupSettings());
  saved: FineLookupSettings | null = null;
  refreshed: FineLookupSettings | null = null;
}

/** FEAT-0597 — folha "Frequência da consulta" (canvas 2). */
describe('FineLookupSheet', () => {
  let update: ReturnType<typeof vi.fn>;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    update = vi.fn((body: { frequency: string; manualCapCents: number }) =>
      of(lookupSettings({ ...body, effectiveFrequency: body.frequency } as Partial<FineLookupSettings>)),
    );
    get = vi.fn(() => of(lookupSettings({ paidFrequenciesAvailable: false, unavailableReason: 'PAST_DUE' })));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideNoopAnimations(), { provide: FineLookupSettingsService, useValue: { update, get } }],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render(settings?: FineLookupSettings) {
    const fixture = TestBed.createComponent(Host);
    if (settings) fixture.componentInstance.settings.set(settings);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radio = (v: string) =>
      el.querySelector<HTMLInputElement>(`[data-frequency-option="${v}"] input[type="radio"]`)!;
    const save = () => {
      el.querySelector<HTMLButtonElement>('[data-lookup-save]')!.click();
      fixture.detectChanges();
    };
    return { fixture, el, radio, save };
  }

  it('três opções com os preços do backend; sem campo de limite nem sigla (FEAT-0626)', () => {
    const { el } = render();
    expect(el.querySelector('[data-frequency-option="MONTHLY"]')?.textContent).toContain('Incluso no plano');
    expect(el.querySelector('[data-frequency-option="BIWEEKLY"]')?.textContent).toMatch(/\+ R\$\s2,90 por carro/);
    expect(el.querySelector('[data-frequency-option="WEEKLY"]')?.textContent).toMatch(/\+ R\$\s3,90 por carro/);
    expect(el.querySelector('#fine-lookup-cap')).toBeNull();
    expect(el.querySelector('input[inputmode="decimal"]')).toBeNull();
    expect(el.textContent).not.toMatch(/[Tt]eto|avulsa|SERPRO|limite por carro/);
    expect(el.querySelector('[data-replaces-paid]')).toBeNull();
  });

  it('salva a frequência escolhida e reenvia o limite gravado sem mostrá-lo', () => {
    const { fixture, radio, save } = render(lookupSettings({ manualCapCents: 8000 }));
    radio('WEEKLY').click();
    fixture.detectChanges();
    save();
    expect(update).toHaveBeenCalledWith({ frequency: 'WEEKLY', manualCapCents: 8000 });
    expect(fixture.componentInstance.saved?.frequency).toBe('WEEKLY');
  });

  it('extra indisponível: pagas apagadas, mensal marcado e o motivo para o dono', () => {
    const { el, radio } = render(
      lookupSettings({ frequency: 'WEEKLY', paidFrequenciesAvailable: false, unavailableReason: 'TRIAL' }),
    );
    expect(radio('BIWEEKLY').disabled).toBe(true);
    expect(radio('WEEKLY').disabled).toBe(true);
    expect(radio('MONTHLY').checked).toBe(true);
    expect(el.querySelector('[data-lookup-blocked]')?.textContent).toContain('teste grátis');
  });

  it('paga gravada e apagada: avisa que salvar volta para Mensal e manda MONTHLY', () => {
    const { el, save } = render(
      lookupSettings({ frequency: 'WEEKLY', paidFrequenciesAvailable: false, unavailableReason: 'PAST_DUE' }),
    );
    expect(el.querySelector('[data-replaces-paid]')?.textContent).toContain(
      'Ao salvar, a frequência volta para Mensal.',
    );
    save();
    expect(update).toHaveBeenCalledWith({ frequency: 'MONTHLY', manualCapCents: 5000 });
  });

  it('a releitura depois do 400 falha: mostra a mensagem de erro da folha', () => {
    update.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'Recusado.', code: 'FINES_LOOKUP_DISABLED', fieldErrors: {} },
          }),
      ),
    );
    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { fixture, el, radio, save } = render();
    radio('WEEKLY').click();
    fixture.detectChanges();
    save();
    expect(el.textContent).toContain('Não foi possível reler a consulta automática.');
    expect(fixture.componentInstance.refreshed).toBeNull();
  });

  it('sem motivo (gerente recebe null): apagadas, sem texto de motivo', () => {
    const { el, radio } = render(lookupSettings({ paidFrequenciesAvailable: false, unavailableReason: null }));
    expect(radio('WEEKLY').disabled).toBe(true);
    expect(el.querySelector('[data-lookup-blocked]')).toBeNull();
  });

  it('consulta desligada: pagas apagadas com o aviso de desligada', () => {
    const { el, radio } = render(lookupSettings({ lookupEnabled: false }));
    expect(radio('BIWEEKLY').disabled).toBe(true);
    expect(el.querySelector('[data-lookup-blocked]')?.textContent).toContain('ainda não está ligada');
  });

  it.each(['FINES_PAID_FREQUENCY_UNAVAILABLE', 'FINES_LOOKUP_DISABLED'])(
    '400 %s: mostra a frase, relê e volta ao mensal',
    (code) => {
      update.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { message: 'Recusado.', code, fieldErrors: { frequency: 'Só com a assinatura mensal.' } },
            }),
        ),
      );
      const { fixture, el, radio, save } = render();
      radio('WEEKLY').click();
      fixture.detectChanges();
      save();
      expect(el.querySelector('[data-frequency-error]')?.textContent).toContain('Só com a assinatura mensal.');
      expect(get).toHaveBeenCalled();
      expect(fixture.componentInstance.refreshed?.paidFrequenciesAvailable).toBe(false);
      expect(radio('MONTHLY').checked).toBe(true);
      expect(radio('WEEKLY').disabled).toBe(true);
    },
  );
});
