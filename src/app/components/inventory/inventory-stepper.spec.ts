import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { InventoryStepper, InventoryStepperResult } from './inventory-stepper';
import { invItem, words } from './inventory.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const flush = () => new Promise((r) => setTimeout(r, 0));
const leave = () => new Promise((r) => setTimeout(r, 400));

describe('InventoryStepper (conferir um item por vez)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  async function mount(startAt: string | null = null) {
    const fixture = TestBed.createComponent(InventoryStepper);
    fixture.componentRef.setInput('items', [
      invItem({ itemId: 'a', name: 'Estepe' }),
      invItem({ itemId: 'b', name: 'Macaco', status: null, quantity: null }),
      invItem({ itemId: 'c', code: 'FLOOR_MATS', name: 'Tapetes', defaultQuantity: 4, quantity: 4 }),
    ]);
    fixture.componentRef.setInput('startAt', startAt);
    const confirmed: InventoryStepperResult[] = [];
    const closed: number[] = [];
    fixture.componentInstance.confirmed.subscribe((r) => confirmed.push(r));
    fixture.componentInstance.closed.subscribe(() => closed.push(1));
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const doc = document.body;
    const q = <T extends Element = HTMLElement>(s: string) => (host.querySelector(s) ?? doc.querySelector(s)) as T | null;
    const tap = async (s: string) => {
      q<HTMLElement>(s)!.click();
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
    };
    return { fixture, q, tap, confirmed, closed };
  }

  it('progresso «1/3» com barra; Voltar travado no primeiro; o último vira «Revisar»', async () => {
    const { q, tap } = await mount();
    expect(q('[data-inventory-position]')!.textContent).toContain('1/3');
    expect(q('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('1');
    expect(q<HTMLButtonElement>('[data-inventory-back]')!.disabled).toBe(true);
    await tap('[data-inventory-next]');
    await tap('[data-inventory-next]');
    expect(q('[data-inventory-position]')!.textContent).toContain('3/3');
    expect(q('[data-inventory-next]')!.textContent).toContain('Revisar');
    // Avançar desliza da direita; voltar, da esquerda.
    expect(q('[data-inventory-step]')!.className).toContain('step-next');
    await tap('[data-inventory-back]');
    expect(q('[data-inventory-step]')!.className).toContain('step-prev');
  });

  it('setas escolhem entre Presente, Faltando e Avariado; quantidade só para presente/avariado', async () => {
    const { fixture, q } = await mount('b');
    expect(q('[data-inventory-qty-row]')).toBeNull();
    const group = q('[role=radiogroup]')!;
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(q('[data-choice="MISSING"]')!.getAttribute('aria-checked')).toBe('true');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(q('[data-choice="DAMAGED"]')!.getAttribute('aria-checked')).toBe('true');
    expect(q('[data-inventory-qty]')!.textContent).toContain('1');
    q<HTMLButtonElement>('[data-inventory-qty-plus]')!.click();
    fixture.detectChanges();
    expect(q('[data-inventory-qty]')!.textContent).toContain('2');
  });

  it('resumo conta presentes, faltando, avariados e pulados, e conclui com a tarefa marcada', async () => {
    const { q, tap, confirmed } = await mount();
    await tap('[data-inventory-next]');
    await tap('[data-choice="MISSING"]');
    await tap('[data-inventory-next]');
    await tap('[data-inventory-next]');
    expect(words(q('[data-inventory-summary-counts]')!)).toBe('Presentes 2 Faltando 1 Avariados 0 Pulados 0');
    expect(q('[data-attention="MISSING"]')!.textContent).toContain('Macaco');
    await tap('[data-inventory-save]');
    expect(confirmed.length).toBe(1);
    expect(confirmed[0].createTask).toBe(true);
    expect(confirmed[0].draft['b'].status).toBe('MISSING');
  });

  it('Voltar e Próximo mantêm a escolha feita no item', async () => {
    const { q, tap } = await mount();
    await tap('[data-inventory-next]');
    await tap('[data-choice="DAMAGED"]');
    await tap('[data-inventory-next]');
    await tap('[data-inventory-back]');
    expect(q('app-inventory-step-item h2')!.textContent).toContain('Macaco');
    expect(q('[data-choice="DAMAGED"]')!.getAttribute('aria-checked')).toBe('true');
    await tap('[data-inventory-back]');
    await tap('[data-inventory-next]');
    expect(q('[data-choice="DAMAGED"]')!.getAttribute('aria-checked')).toBe('true');
  });

  it('fechar descarta: avisa em closed e não confirma nada', async () => {
    const { fixture, q, tap, closed, confirmed } = await mount('a');
    await tap('[data-choice="DAMAGED"]');
    expect(q('[data-inventory-close]')!.getAttribute('aria-label')).toBe('Fechar sem salvar');
    await tap('[data-inventory-cancel]');
    await leave();
    fixture.detectChanges();
    expect(closed.length).toBe(1);
    expect(confirmed.length).toBe(0);
  });
});
