import { Component, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSheet } from './fine-lookup-sheet';
import { lookupSettings } from './fine-lookup.testing';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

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

/** FEAT-0597 + FEAT-0617 — folha "Com que frequência buscar" (canvas Fase 2). */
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
      providers: [provideNoopAnimations(), provideRouter([]), { provide: FineLookupSettingsService, useValue: { update, get } }],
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
    /** Só o botão Salvar: abre a confirmação quando a frequência muda. */
    const saveOnly = () => {
      el.querySelector<HTMLButtonElement>('[data-lookup-save]')!.click();
      fixture.detectChanges();
    };
    /** Salvar de ponta a ponta: confirma na folha de confirmação, quando ela abre. */
    const save = () => {
      saveOnly();
      el.querySelector<HTMLButtonElement>('[data-confirm-activate]')?.click();
      fixture.detectChanges();
    };
    return { fixture, el, radio, save, saveOnly };
  }

  it('uma tela só (canvas 15/12): frequência, limite à vista e sem "Avançado"', () => {
    const { el } = render();
    expect(el.textContent).toContain('Configurar a busca de multas');
    expect(el.textContent).toContain('Tudo numa tela: quando buscar e quanto pode gastar.');
    expect(el.querySelector('legend')?.textContent?.trim()).toBe('Com que frequência');
    expect(el.querySelector('[data-lookup-advanced]')).toBeNull();
    expect(el.textContent).not.toContain('Avançado');
    const cap = el.querySelector<HTMLInputElement>('#fine-lookup-cap')!;
    expect(cap.value).toBe('50,00');
    expect(el.querySelector('label[for="fine-lookup-cap"]')?.textContent?.trim()).toBe('Limite de gasto por mês');
    expect(el.querySelector('[data-cap-hint]')?.textContent).toMatch(/^até R\$\s200,00\. Só conta busca cobrada\.$/);
  });

  it('três opções, todas pagas: preço por veículo e total da frota por mês, nunca o preço solto', () => {
    const { el } = render();
    const opt = (v: string) => el.querySelector(`[data-frequency-option="${v}"]`)?.textContent?.replace(/\s+/g, ' ');
    expect(opt('MONTHLY')).toMatch(/R\$\s5,36 por veículo × 12 veículos = R\$\s64,32 por mês/);
    expect(opt('BIWEEKLY')).toMatch(/R\$\s5,36 por veículo × 12 veículos × 2 buscas = R\$\s128,64 por mês/);
    expect(opt('WEEKLY')).toMatch(/R\$\s5,36 por veículo × 12 veículos × 4 a 5 buscas = R\$\s257,28 por mês/);
    expect(el.querySelector('[data-lookup-estimate]')?.textContent).toContain('Conta feita com 12 veículos.');
    expect(el.textContent).not.toMatch(/grátis|gratis|inclus|sem custo|Direct|SERPRO|RENAINF/i);
  });

  it('limite já preenchido; salva frequência e limite em centavos', () => {
    const { fixture, el, radio, save } = render();
    const cap = el.querySelector<HTMLInputElement>('#fine-lookup-cap')!;
    expect(cap.value).toBe('50,00');
    expect(cap.className).toContain('text-base');
    radio('WEEKLY').click();
    cap.value = '80,00';
    cap.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    save();
    expect(update).toHaveBeenCalledWith({ frequency: 'WEEKLY', manualCapCents: 8000, dayOfMonth: null, weekday: 1 });
  });

  it('trocar a frequência abre a confirmação: veículos, buscas, preço, total e quando cobra; só confirmar grava', () => {
    const { fixture, el, radio, saveOnly } = render();
    radio('BIWEEKLY').click();
    fixture.detectChanges();
    saveOnly();
    expect(update).not.toHaveBeenCalled();
    const rows = el.querySelector('[data-confirm-rows]')?.textContent?.replace(/\s+/g, ' ');
    expect(el.querySelector('[data-confirm-vehicles]')?.textContent?.trim()).toBe('12 veículos');
    expect(el.querySelector('[data-confirm-lookups]')?.textContent).toContain('2 buscas por veículo');
    expect(el.querySelector('[data-confirm-unit]')?.textContent).toMatch(/R\$\s5,36 por busca/);
    expect(el.querySelector('[data-confirm-total]')?.textContent).toMatch(/R\$\s128,64/);
    expect(el.querySelector('[data-confirm-billing]')?.textContent).toContain('fechamento do mês');
    expect(rows).toBeTruthy();
    el.querySelector<HTMLButtonElement>('[data-confirm-activate]')!.click();
    fixture.detectChanges();
    expect(update).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.saved?.frequency).toBe('BIWEEKLY');
  });

  it('mesma frequência já ativa: salva direto, sem confirmação', () => {
    const { el, saveOnly } = render();
    saveOnly();
    expect(el.querySelector('[data-confirm-activate]')).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('sem busca automática (NONE): ligar o mensal pede a confirmação', () => {
    const { fixture, el, radio, saveOnly } = render(lookupSettings({ effectiveFrequency: 'NONE' }));
    expect(radio('NONE').checked).toBe(true);
    radio('MONTHLY').click();
    fixture.detectChanges();
    saveOnly();
    expect(update).not.toHaveBeenCalled();
    expect(el.querySelector('[data-confirm-total]')?.textContent).toMatch(/R\$\s64,32/);
  });

  it('Sem busca automática: nota de sem cobrança, grava NONE direto, sem confirmação', () => {
    const { fixture, el, radio, saveOnly } = render();
    expect(el.querySelector('[data-frequency-option="NONE"]')?.textContent).toContain(
      'Nenhuma cobrança automática a partir de agora',
    );
    radio('NONE').click();
    fixture.detectChanges();
    expect(el.querySelector('[data-schedule-picker]')).toBeNull();
    saveOnly();
    expect(el.querySelector('[data-confirm-activate]')).toBeNull();
    expect(update).toHaveBeenCalledWith({ frequency: 'NONE', manualCapCents: 5000, dayOfMonth: null, weekday: null });
  });

  it('limite acima do máximo não sai do cliente; a frase fica no campo', () => {
    const { fixture, el, save } = render();
    const cap = el.querySelector<HTMLInputElement>('#fine-lookup-cap')!;
    cap.value = '250,00';
    cap.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    save();
    expect(update).not.toHaveBeenCalled();
    expect(el.querySelector('[data-cap-error]')?.textContent).toMatch(/no máximo R\$\s200,00/);
  });

  it('sem mexer no limite: reenvia o gravado', () => {
    const { fixture, radio, save } = render(lookupSettings({ manualCapCents: 8000 }));
    radio('WEEKLY').click();
    fixture.detectChanges();
    save();
    expect(update).toHaveBeenCalledWith({ frequency: 'WEEKLY', manualCapCents: 8000, dayOfMonth: null, weekday: 1 });
    expect(fixture.componentInstance.saved?.frequency).toBe('WEEKLY');
  });

  it('as 9 razões viram 2: atraso leva à Assinatura', () => {
    const { el } = render(lookupSettings({ paidFrequenciesAvailable: false, unavailableReason: 'PAST_DUE' }));
    const note = el.querySelector('[data-lookup-blocked]');
    expect(note?.textContent).toContain('A busca de multas fica disponível com a assinatura mensal no cartão em dia.');
    expect(note?.querySelector('[data-lookup-billing]')?.getAttribute('href')).toBe('/billing');
  });

  it('extra indisponível: todas apagadas e o motivo para o dono', () => {
    const { el, radio } = render(
      lookupSettings({ frequency: 'WEEKLY', paidFrequenciesAvailable: false, unavailableReason: 'TRIAL' }),
    );
    expect(radio('BIWEEKLY').disabled).toBe(true);
    expect(radio('WEEKLY').disabled).toBe(true);
    expect(radio('MONTHLY').disabled).toBe(true);
    expect(el.querySelector('[data-lookup-blocked]')?.textContent?.trim()).toBe(
      'No teste grátis ainda não há busca de multas.',
    );
    expect(el.querySelector('[data-lookup-billing]')).toBeNull();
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
    expect(el.textContent).toContain('Não foi possível reler a busca de multas.');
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
    '400 %s: mostra a frase e relê; a escolha fica apagada',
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
      expect(radio('MONTHLY').disabled).toBe(true);
      expect(radio('WEEKLY').disabled).toBe(true);
    },
  );

  describe('quando buscar (canvas "Frequência e Buscar agora", 14/12)', () => {
    const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();

    it('mensal: preço por veículo, "Todo dia" de 1 a 28 com o dia gravado e a próxima do servidor', () => {
      const { el } = render(lookupSettings({ dayOfMonth: 10, nextRunDate: '2027-01-10' }));
      expect(el.querySelector('[data-frequency-option="MONTHLY"]')?.textContent).toMatch(/R\$\s5,36 por veículo/);
      const select = el.querySelector<HTMLSelectElement>('[data-schedule-day]')!;
      expect(Array.from(select.options).map((o) => o.value)).toEqual(
        Array.from({ length: 28 }, (_, i) => String(i + 1)),
      );
      expect(select.value).toBe('10');
      expect(select.className).toContain('text-base');
      expect(select.className).toContain('min-h-[44px]');
      expect(text(el.querySelector('[data-schedule-picker="MONTHLY"] label'))).toMatch(/^Todo dia/);
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe(
        'Vai até o dia 28, que existe em todo mês. A busca sai de madrugada. Próxima: 10/01.',
      );
      expect(el.querySelector('[data-schedule-weekday]')).toBeNull();
    });

    it('quinzenal: chips de dia da semana, "A cada duas semanas, na segunda" e as duas próximas', () => {
      const { el } = render(
        lookupSettings({ frequency: 'BIWEEKLY', effectiveFrequency: 'BIWEEKLY', weekday: 1, nextRunDate: '2026-12-21' }),
      );
      expect(el.querySelector('[data-schedule-day]')).toBeNull();
      expect(text(el.querySelector('[data-schedule-label]'))).toBe('A cada duas semanas, na segunda');
      const chips = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-schedule-weekday] [role="radio"]'));
      expect(chips.map((c) => c.textContent?.trim())).toEqual([
        'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo',
      ]);
      expect(chips[0].getAttribute('aria-checked')).toBe('true');
      expect(chips[0].className).toContain('min-h-[44px]');
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe('Uma semana sim, outra não. Próximas: 21/12 e 04/01.');
    });

    it('semanal: "Toda segunda"; sábado vira "Todo sábado"; mudou o dia, a dica diz quando vale', () => {
      const { fixture, el, save } = render(
        lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'WEEKLY', weekday: 1, nextRunDate: '2026-12-21' }),
      );
      expect(text(el.querySelector('[data-schedule-label]'))).toBe('Toda segunda');
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe('Próxima: 21/12.');
      el.querySelectorAll<HTMLButtonElement>('[data-schedule-weekday] [role="radio"]')[5].click();
      fixture.detectChanges();
      expect(text(el.querySelector('[data-schedule-label]'))).toBe('Todo sábado');
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe('A mudança vale a partir da semana que vem.');
      save();
      expect(update).toHaveBeenCalledWith({ frequency: 'WEEKLY', manualCapCents: 5000, dayOfMonth: null, weekday: 6 });
    });

    it('trocar de frequência leva o "quando" para a opção nova e o PUT manda só o campo dela', () => {
      const { fixture, el, save } = render(lookupSettings({ dayOfMonth: 2, nextRunDate: '2027-01-02' }));
      const select = el.querySelector<HTMLSelectElement>('[data-schedule-day]')!;
      select.value = '15';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe(
        'Vai até o dia 28, que existe em todo mês. A busca sai de madrugada. A mudança vale a partir do mês que vem.',
      );
      save();
      expect(update).toHaveBeenLastCalledWith({ frequency: 'MONTHLY', manualCapCents: 5000, dayOfMonth: 15, weekday: null });

      const second = render(lookupSettings({ dayOfMonth: 2, nextRunDate: '2027-01-02' }));
      second.radio('BIWEEKLY').click();
      second.fixture.detectChanges();
      expect(second.el.querySelector('[data-schedule-picker="BIWEEKLY"]')).not.toBeNull();
      expect(second.el.querySelector('[data-schedule-picker="MONTHLY"]')).toBeNull();
      expect(text(second.el.querySelector('[data-schedule-hint]'))).toBe(
        'Uma semana sim, outra não. A mudança vale a partir da próxima quinzena.',
      );
      second.save();
      // 02/01/2027 é um sábado: o padrão do dia da semana sai da próxima busca.
      expect(update).toHaveBeenLastCalledWith({ frequency: 'BIWEEKLY', manualCapCents: 5000, dayOfMonth: null, weekday: 6 });
    });

    it('campos ainda nulos no servidor: seleção padrão a partir da próxima busca, e o salvar a manda', () => {
      const { el, save } = render(lookupSettings({ nextRunDate: '2027-01-02' }));
      expect(el.querySelector<HTMLSelectElement>('[data-schedule-day]')?.value).toBe('2');
      expect(text(el.querySelector('[data-schedule-hint]'))).toContain('Próxima: 02/01.');
      save();
      expect(update).toHaveBeenCalledWith({ frequency: 'MONTHLY', manualCapCents: 5000, dayOfMonth: 2, weekday: null });
    });

    it('sem nada do servidor (backend anterior ao campo): dia 1 e segunda, sem a próxima', () => {
      const { el, radio, fixture } = render();
      expect(el.querySelector<HTMLSelectElement>('[data-schedule-day]')?.value).toBe('1');
      expect(text(el.querySelector('[data-schedule-hint]'))).toBe(
        'Vai até o dia 28, que existe em todo mês. A busca sai de madrugada.',
      );
      radio('WEEKLY').click();
      fixture.detectChanges();
      expect(text(el.querySelector('[data-schedule-label]'))).toBe('Toda segunda');
    });

    it('salvando: o dia e os chips do dia da semana ficam desligados', () => {
      const pending = new Subject<FineLookupSettings>();
      update.mockReturnValueOnce(pending.asObservable());
      const monthly = render();
      monthly.save();
      expect(monthly.el.querySelector<HTMLSelectElement>('[data-schedule-day]')?.disabled).toBe(true);

      update.mockReturnValueOnce(new Subject<FineLookupSettings>().asObservable());
      const weekly = render(lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'WEEKLY', weekday: 1 }));
      weekly.save();
      const set = weekly.el.querySelector<HTMLFieldSetElement>('[data-schedule-weekday-set]')!;
      expect(set.disabled).toBe(true);
      expect(set.querySelector<HTMLButtonElement>('[role="radio"]')?.matches(':disabled')).toBe(true);
    });

    it('400 do campo que a frequência pede: a frase do servidor embaixo do "quando"; a folha fica', () => {
      update.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { message: 'Escolha o dia da semana.', fieldErrors: { weekday: 'Escolha o dia da semana.' } },
            }),
        ),
      );
      const { fixture, el, radio, save } = render();
      radio('WEEKLY').click();
      fixture.detectChanges();
      save();
      expect(el.querySelector('[data-schedule-error]')?.textContent).toContain('Escolha o dia da semana.');
      expect(fixture.componentInstance.open()).toBe(true);
      expect(fixture.componentInstance.saved).toBeNull();
    });
  });
});
