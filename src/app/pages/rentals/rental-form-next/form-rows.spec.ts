import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import type { ChargeScheduleRow, ChargeScheduleSummary } from '../rental-preflight';
import { BillingRow, ContractRow } from './origin-rows';
import { ScheduleRows } from './schedule-rows';

function show<T>(type: Type<T>, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, links: () => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href')) };
}

describe('linhas do cadastro de aluguel', () => {
  it('sem modelo de contrato: o dono tem o atalho, o gerente só o aviso', () => {
    const owner = show(ContractRow, { on: true, isOwner: true });
    expect(owner.links()).toEqual(['/configuracoes/contratos']);
    owner.fixture.componentRef.setInput('isOwner', false);
    owner.fixture.detectChanges();
    expect(owner.links()).toEqual([]);
    expect(owner.root.textContent).toContain('Peça ao dono da conta');
  });

  it('Asaas desligado: aviso com a cobrança ligada, lembrete com ela desligada, nada para o gerente', () => {
    const { fixture, root, links } = show(BillingRow, { on: true, known: true, isOwner: true });
    expect(root.querySelector('[data-testid="billing-not-connected"]')).not.toBeNull();
    expect(links()).toEqual(['/configuracoes/integracoes/asaas']);
    fixture.componentRef.setInput('on', false);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="billing-connect-reminder"]')).not.toBeNull();
    fixture.componentRef.setInput('isOwner', false);
    fixture.detectChanges();
    expect(links()).toEqual([]);
  });

  it('cobranças previstas: a lista só existe aberta, com os valores que vieram prontos', () => {
    const summary = {
      headline: '2 cobranças', dates: null, charges: null, deposit: null, differences: ['Cobrança 1 (R$ 1.000,00)'], hasMore: true, total: 2,
    } as unknown as ChargeScheduleSummary;
    const rows = [
      { key: 'a', title: 'Semana 1', due: '23/12/2026', amount: 'R$ 600,00', fine: null, interest: null, destination: 'Asaas' },
    ] as unknown as ChargeScheduleRow[];
    const { fixture, root } = show(ScheduleRows, { summary, rows });
    const toggled = vi.fn();
    fixture.componentInstance.toggled.subscribe(toggled);
    expect(root.textContent).toContain('Cobrança 1 (R$ 1.000,00)');
    expect(root.querySelector('li')).toBeNull();
    root.querySelector('button')!.click();
    expect(toggled).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();
    expect(root.querySelector('li')!.textContent).toContain('R$ 600,00');
  });
});
