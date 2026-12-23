import { Component, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { renderNext } from '../../services/ui-next.testing';
import { SwitchRow } from '../access-row/switch-row';
import { CalendarInline } from '../calendar-field/calendar-inline';
import { CheckRow } from '../check-row/check-row';
import { StickyActionBar } from '../core/sticky-action-bar/sticky-action-bar';
import { DocumentPreviewService } from '../document-preview/document-preview.service';
import { AttachmentTile } from '../documents/attachment-tile';
import { DocumentsCard } from '../documents/documents-card';
import { OptionCard, OptionGroup } from '../option-group/option-group';
import { SearchSelect } from '../search-select/search-select';
import { SegmentedToggle } from '../segmented-toggle/segmented-toggle';
import { VehicleThumb } from '../vehicles/vehicle-thumb/vehicle-thumb';
import { FieldBox } from './field-box';
import { FieldControl, FormField } from './form-field';

const all = <T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string): T[] =>
  Array.from(root.querySelectorAll<T>(selector));
const q = <T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string): T =>
  root.querySelector(selector) as T;
const byId = (root: HTMLElement, id: string | null) => q(root, `[id="${id}"]`);

const OPTIONS: readonly OptionCard[] = [
  { value: 'full', label: 'Valor cheio', hint: 'Uma cobrança.' },
  { value: 'off', label: 'Dar desconto', tip: 'A cobrança sai com o desconto.' },
  { value: 'split', label: 'Parcelar' },
  { value: 'none', label: 'Sem caução', disabled: true },
];

@Component({
  imports: [FormField, FieldControl, FieldBox],
  template: `
    <app-form-field label="Valor" tip="Volta no fim." [required]="true">
      <app-field-box prefix="R$"><input appFieldControl /></app-field-box>
    </app-form-field>
    <app-field-box select><select aria-label="Tipo"></select></app-field-box>
  `,
})
class BoxHost {}

@Component({
  imports: [CheckRow],
  template: `<app-check-row required [(checked)]="on" [error]="error()" [disabled]="off()"
    >Aceito o <a href="#">termo</a></app-check-row
  >`,
})
class CheckHost {
  readonly on = signal(false);
  readonly off = signal(false);
  readonly error = signal<string | null>('Marque para continuar.');
}

describe('escolhas de formulário no visual novo', () => {
  afterEach(() => vi.restoreAllMocks());

  it('blocos, uma só: rádios nativos do mesmo grupo, com o nome, e o apagado não muda', () => {
    const f = renderNext(OptionGroup, {
      label: 'Como cobrar',
      required: true,
      options: OPTIONS,
      value: ['full'],
    });
    const root = f.nativeElement as HTMLElement;
    expect(q(root, 'fieldset legend').textContent).toContain('Como cobrar');
    expect(q(root, 'fieldset').getAttribute('aria-required')).toBe('true');
    const radios = all<HTMLInputElement>(root, 'input[type="radio"]');
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radios.map((r) => r.checked)).toEqual([true, false, false, false]);
    radios[1].click();
    expect(f.componentInstance.value()).toEqual(['off']);
    radios[3].click();
    expect(f.componentInstance.value()).toEqual(['off']);
  });

  it('blocos, várias: caixas, na ordem das opções', () => {
    const f = renderNext(OptionGroup, { multiple: true, options: OPTIONS, ariaLabel: 'Caução' });
    const root = f.nativeElement as HTMLElement;
    expect(q(root, 'fieldset').getAttribute('aria-label')).toBe('Caução');
    const boxes = all<HTMLInputElement>(root, 'input[type="checkbox"]');
    boxes[2].click();
    boxes[1].click();
    expect(f.componentInstance.value()).toEqual(['off', 'split']);
    boxes[2].click();
    expect(f.componentInstance.value()).toEqual(['off']);
  });

  it('blocos: o "i" fica fora do rótulo, abre a explicação e não escolhe', () => {
    const f = renderNext(OptionGroup, { options: OPTIONS, value: ['full'] });
    const root = f.nativeElement as HTMLElement;
    const tip = q(root, '[aria-label="Explicar Dar desconto"]');
    expect(tip.closest('label')).toBeNull();
    const text = byId(root, tip.getAttribute('aria-controls'));
    expect(text.hidden).toBe(true);
    tip.click();
    f.detectChanges();
    expect(text.hidden).toBe(false);
    expect(tip.getAttribute('aria-expanded')).toBe('true');
    expect(f.componentInstance.value()).toEqual(['full']);
  });

  it('blocos: só o de uma linha centraliza; o que explica embaixo fica como estava', () => {
    const f = renderNext(OptionGroup, { options: OPTIONS, multiple: true, value: ['split'] });
    const root = f.nativeElement as HTMLElement;
    const centred = all(root, 'label').map((l) => l.classList.contains('next:content-center'));
    expect(centred).toEqual([false, true, true, true]);
    // O visto acompanha a caixa: mesma célula, sem posição fixa no cartão.
    const tick = q(root, 'app-icon[name="check"]');
    expect(tick.closest('label')).not.toBeNull();
    expect(tick.classList).not.toContain('absolute');
  });

  it('campo: o prefixo não é lido; o "i" do rótulo abre no fluxo', () => {
    const f = renderNext(BoxHost);
    const root = f.nativeElement as HTMLElement;
    const [money, kind] = all(root, 'app-field-box');
    expect(q(money, 'span').textContent).toBe('R$');
    expect(q(money, 'span').getAttribute('aria-hidden')).toBe('true');
    expect(money.className).toContain('next:[&>input]:pl-11!');
    expect(kind.className).toContain('next:[&>select]:appearance-none');
    expect(kind.querySelectorAll('svg')).toHaveLength(1);
    const input = q<HTMLInputElement>(money, 'input');
    expect(q(root, `label[for="${input.id}"]`).textContent).toContain('Valor');
    const tip = q(root, '[aria-label="Explicar Valor"]');
    expect(tip.closest('label')).toBeNull();
    tip.click();
    f.detectChanges();
    expect(byId(root, tip.getAttribute('aria-controls')).hidden).toBe(false);
  });

  it('caixa de marcar: checkbox de verdade, frase com link, erro ligado', () => {
    const f = renderNext(CheckHost);
    const root = f.nativeElement as HTMLElement;
    const box = q<HTMLInputElement>(root, 'input[type="checkbox"]');
    expect(box.getAttribute('aria-required')).toBe('true');
    expect(byId(root, box.getAttribute('aria-describedby')).textContent).toContain('Marque');
    box.click();
    expect(f.componentInstance.on()).toBe(true);
    f.componentInstance.error.set(null);
    f.detectChanges();
    expect(box.hasAttribute('aria-invalid')).toBe(false);
    expect(root.querySelector('label a')).not.toBeNull();
  });

  it('caixa de marcar desligada: o toque não muda a resposta, e volta a mudar depois', () => {
    const f = renderNext(CheckHost);
    const root = f.nativeElement as HTMLElement;
    const box = q<HTMLInputElement>(root, 'input[type="checkbox"]');
    expect(box.disabled).toBe(false);
    f.componentInstance.off.set(true);
    f.detectChanges();
    expect(box.disabled).toBe(true);
    q(root, 'label').click();
    expect(f.componentInstance.on()).toBe(false);
    f.componentInstance.off.set(false);
    f.detectChanges();
    box.click();
    expect(f.componentInstance.on()).toBe(true);
  });

  it('chave com explicação: o "i" não liga nem desliga', () => {
    const f = renderNext(SwitchRow, { label: 'Recebi por fora', tip: 'Já pagou.' });
    const root = f.nativeElement as HTMLElement;
    q(root, '[aria-label="Explicar Recebi por fora"]').click();
    f.detectChanges();
    expect(f.componentInstance.checked()).toBe(false);
    expect(root.querySelector('[role="switch"] app-info-tip')).toBeNull();
    q(root, '[role="switch"]').click();
    expect(f.componentInstance.checked()).toBe(true);
  });

  it('toggle como campo: canto de campo na opção e no marcador, partes iguais', () => {
    const f = renderNext(SegmentedToggle, {
      field: true,
      ariaLabel: 'Frequência',
      value: 'w',
      options: [
        { value: 'd', label: 'Por dia' },
        { value: 'w', label: 'Por semana' },
      ],
    });
    const root = f.nativeElement as HTMLElement;
    expect(q(root, '[role="radiogroup"]').className).toContain('rounded-field!');
    expect(q(root, '[data-thumb]').className).toContain('rounded-xl!');
    for (const radio of all(root, '[role="radio"]')) {
      expect(radio.className).toContain('flex-1');
      expect(radio.className).not.toContain('rounded-full!');
    }
  });

  it('lista com busca: a opção com carro mostra a figura no campo e na lista', () => {
    const f = renderNext(SearchSelect, {
      label: 'Veículo',
      value: 'a',
      options: [{ id: 'a', title: 'TST-0K20', subtitle: 'Logan', vehicle: { type: 'CAR' } }],
    });
    f.detectChanges();
    expect(f.debugElement.queryAll(By.directive(VehicleThumb))).toHaveLength(1);
    q(f.nativeElement as HTMLElement, '.ss-f').click();
    f.detectChanges();
    expect(f.debugElement.queryAll(By.directive(VehicleThumb))).toHaveLength(2);
  });

  it('rodapé: voltar à esquerda só quando a página dá o nome', () => {
    const f = renderNext(StickyActionBar, { actionLabel: 'Criar' });
    const root = f.nativeElement as HTMLElement;
    expect(root.querySelector('[data-back]')).toBeNull();
    f.componentRef.setInput('backLabel', 'Voltar para Aluguéis');
    f.detectChanges();
    const back = vi.fn();
    f.componentInstance.back.subscribe(back);
    q(root, '[data-back]').click();
    expect(back).toHaveBeenCalledOnce();
    expect(q(root, '[data-back]').getAttribute('aria-label')).toBe('Voltar para Aluguéis');
  });

  it('calendário aberto: a semana começa na segunda e o dia escolhido continua valendo', () => {
    const f = renderNext(CalendarInline, { mode: 'day', start: '2026-12-10' });
    const root = f.nativeElement as HTMLElement;
    expect(q(root, 'th').textContent?.trim().toLowerCase()).toMatch(/^seg/);
    q(root, '[data-day="2026-12-11"]').click();
    expect(f.componentInstance.start()).toBe('2026-12-11');
  });

  it('anexo: o "×" existe só durante o envio e fica fora do botão do quadro', () => {
    const f = renderNext(AttachmentTile, {
      state: 'sending',
      cancelable: true,
      label: 'CRLV',
      note: 'Enviando…',
      ariaLabel: 'Enviando CRLV',
      disabled: true,
    });
    const root = f.nativeElement as HTMLElement;
    const cancelled = vi.fn();
    f.componentInstance.cancelled.subscribe(cancelled);
    q(root, '[aria-label="Cancelar envio de CRLV"]').click();
    expect(cancelled).toHaveBeenCalledOnce();
    f.componentRef.setInput('state', 'filled');
    f.detectChanges();
    expect(all(root, 'button')).toHaveLength(1);
  });

  it('anexo que não foi: o quadro do tipo oferece tentar de novo e abre o seletor', () => {
    const f = renderNext(
      DocumentsCard,
      {
        description: 'Documentos.',
        slotDefs: [{ kind: 'CNH', label: 'CNH', hint: '', required: true }],
        ops: {
          list: () => throwError(() => ({ status: 500 })),
          upload: () => throwError(() => ({ status: 500 })),
          remove: vi.fn(),
          signedUrl: vi.fn(),
        },
      },
      [
        { provide: DocumentPreviewService, useValue: { open: vi.fn() } },
        { provide: NotificationService, useValue: { success: vi.fn(), info: vi.fn() } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: () => 'erro' } },
      ],
    );
    f.detectChanges();
    const root = f.nativeElement as HTMLElement;
    const picker = q<HTMLInputElement>(root, 'input[type="file"]');
    const open = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    q(root, '[data-kind="CNH"] button').click();
    Object.defineProperty(picker, 'files', {
      value: [new File(['x'], 'cnh.pdf', { type: 'application/pdf' })],
    });
    picker.dispatchEvent(new Event('change'));
    f.detectChanges();
    expect(q(root, '[data-testid="attachment-note"]').textContent).toContain('tentar de novo');
    q(root, '[data-kind="CNH"] button').click();
    expect(open).toHaveBeenCalledTimes(2);
  });
});
