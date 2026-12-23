import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderNext } from '../../../services/ui-next.testing';
import { stubMedia } from '../bottom-sheet/sheet.testing';
import { DateField, todayInSaoPaulo } from './date-field';

describe('DateField no visual novo, no computador: a data vazia não parece preenchida', () => {
  const HIDDEN = 'next:[&::-webkit-datetime-edit]:opacity-0';
  const INK = 'next:disabled:[-webkit-text-fill-color:var(--color-fg)]';

  beforeEach(() => stubMedia('64rem'));
  afterEach(() => vi.unstubAllGlobals());

  function open(inputs: Record<string, unknown> = {}) {
    const fixture = renderNext(DateField, { label: 'Data', ...inputs });
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('input')!;
    return {
      fixture,
      input,
      /** O navegador escondido e o "dd/mm/aaaa" no lugar andam juntos: nunca os dois, nunca nenhum. */
      blank: () => {
        const mask = el.querySelector('[data-date-blank]');
        expect(input.classList.contains(HIDDEN)).toBe(!!mask);
        return !!mask;
      },
      mask: () => el.querySelector('[data-date-blank]'),
      fire: (event: string, halfTyped = false) => {
        Object.defineProperty(input, 'validity', {
          configurable: true,
          value: { badInput: halfTyped },
        });
        input.dispatchEvent(new Event(event));
        fixture.detectChanges();
      },
    };
  }

  it('vazia e sem foco: "dd/mm/aaaa" por cima, fora do leitor de tela e do toque', () => {
    const { blank, mask } = open();
    expect(blank()).toBe(true);
    expect(mask()!.textContent!.trim()).toBe('dd/mm/aaaa');
    expect(mask()!.getAttribute('aria-hidden')).toBe('true');
    expect(mask()!.className).toContain('pointer-events-none');
  });

  it('com foco volta o campo do navegador; ao sair vazia, o "dd/mm/aaaa"', () => {
    const { blank, fire } = open();
    fire('focus');
    expect(blank()).toBe(false);
    fire('blur');
    expect(blank()).toBe(true);
  });

  it('digitada pela metade continua à vista ao sair', () => {
    const { blank, fire } = open();
    fire('focus');
    fire('blur', true);
    expect(blank()).toBe(false);
    fire('focus', true);
    fire('blur');
    expect(blank()).toBe(true);
  });

  it('preenchida mostra a data, e apagada por fora volta ao vazio', () => {
    const { fixture, input, blank } = open({ value: '2019-03-15' });
    expect(input.value).toBe('2019-03-15');
    expect(blank()).toBe(false);
    fixture.componentRef.setInput('value', '');
    fixture.detectChanges();
    expect(blank()).toBe(true);
  });

  it('meia data trocada por uma inteira e depois apagada por fora volta ao vazio', () => {
    const { fixture, blank, fire } = open();
    fire('input', true);
    expect(blank()).toBe(false);
    for (const value of ['2019-03-15', '']) {
      fixture.componentRef.setInput('value', value);
      fixture.detectChanges();
    }
    expect(blank()).toBe(true);
  });

  it('travada: vazia mostra "dd/mm/aaaa"; só a que tem data ganha a tinta de texto', () => {
    const empty = open({ disabled: true });
    expect(empty.blank()).toBe(true);
    expect(empty.input.classList.contains(INK)).toBe(false);
    TestBed.resetTestingModule();
    const filled = open({ disabled: true, value: '2019-03-15' });
    expect(filled.blank()).toBe(false);
    expect(filled.input.classList.contains(INK)).toBe(true);
  });

  it('travada enquanto tinha o foco, o navegador não avisa a saída: mostra o vazio', () => {
    const { fixture, blank, fire } = open();
    fire('focus');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(blank()).toBe(true);
  });
});

@Component({
  imports: [DateField],
  template: `<app-date-field label="Recebido em" hint="Dica" [max]="max()" [min]="min()" [(value)]="value" />`,
})
class Host {
  readonly max = signal<string | null>('2026-10-29');
  readonly min = signal<string | null>('2026-10-01');
  readonly value = signal('2026-10-28');
  readonly field = viewChild.required(DateField);
}

describe('DateField', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [Host] });
  });

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture;
  }

  it('no visual de hoje, vazia, o campo continua o do navegador', () => {
    const fixture = render();
    fixture.componentInstance.value.set('');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-date-blank]')).toBeNull();
  });

  it('input nativo de data, 16px, com min/max e rótulo associado', () => {
    const el: HTMLElement = render().nativeElement;
    const input = el.querySelector('[data-testid="date-field-input"]') as HTMLInputElement;

    expect(input.type).toBe('date');
    expect(input.className).toContain('text-base');
    expect(input.getAttribute('max')).toBe('2026-10-29');
    expect(input.getAttribute('min')).toBe('2026-10-01');
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('Recebido em');
    expect(el.querySelector('[data-testid="date-field-help"]')?.textContent).toContain('Dica');
  });

  it('digitar atualiza o pai; data futura vira erro em texto e valid=false', () => {
    const fixture = render();
    const input = fixture.nativeElement.querySelector('[data-testid="date-field-input"]') as HTMLInputElement;

    input.value = '2026-10-30';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value()).toBe('2026-10-30');
    expect(fixture.componentInstance.field().valid()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="date-field-help"]')?.textContent)
      .toContain('depois de 29/10/2026');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('antes do mínimo e vazio também são inválidos', () => {
    const fixture = render();
    fixture.componentInstance.value.set('2026-09-30');
    fixture.detectChanges();
    expect(fixture.componentInstance.field().valid()).toBe(false);

    fixture.componentInstance.value.set('');
    fixture.detectChanges();
    expect(fixture.componentInstance.field().error()).toBe('Informe a data.');
  });

  it('"hoje" é o dia de São Paulo, não o de UTC', () => {
    // 30/10 02:30 UTC ainda é 29/10 em São Paulo.
    expect(todayInSaoPaulo(new Date('2026-10-30T02:30:00Z'))).toBe('2026-10-29');
  });
});
