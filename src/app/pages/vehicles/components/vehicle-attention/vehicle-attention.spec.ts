import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import type { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import { VehicleAttention } from './vehicle-attention';
import { provideUiNextOn } from '../../../../services/ui-next.testing';

const pendencia = (id: string, over: Partial<VehiclePendencia> = {}): VehiclePendencia => ({
  type: 'FINE',
  id,
  targetId: `t-${id}`,
  description: 'Excesso de velocidade',
  dueDate: '2026-10-24',
  amountCents: 19_523,
  daysUntilDue: -6,
  urgency: 'OVERDUE',
  dueHodometer: null,
  ...over,
});

@Component({
  imports: [VehicleAttention],
  template: `
    <app-vehicle-attention
      vehicleId="veh-1"
      [items]="items()"
      [loaded]="loaded()"
      [error]="error()"
      [denied]="denied()"
      (retry)="retries = retries + 1"
    />
  `,
})
class Host {
  readonly items = signal<readonly VehiclePendencia[]>([]);
  readonly loaded = signal(true);
  readonly error = signal(false);
  readonly denied = signal(false);
  retries = 0;
}

describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleAttention ($look)', ({ on }) => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [...(on ? [provideUiNextOn()] : []), provideRouter([])],
    }),
  );

  function render(init: (h: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    init(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const rows = () => [...root.querySelectorAll<HTMLAnchorElement>('[data-attention-row]')];
    return { fixture, root, rows, all: () => root.querySelector('[data-attention-all]') };
  }

  it('no máximo 3 linhas; "Ver tudo" conta todas e leva à sub-página Pendências', () => {
    const { rows, all } = render((h) =>
      h.items.set(['a', 'b', 'c', 'd', 'e'].map((id) => pendencia(id))),
    );
    expect(rows()).toHaveLength(3);
    expect(all()?.textContent?.trim()).toBe(on ? 'Ver todas (5)' : 'Ver tudo · 5');
    expect(all()?.getAttribute('href')).toBe('/veiculos/veh-1/pendencias');
  });

  it('com 3 ou menos: hoje sem "Ver tudo"; no visual novo "Ver todas", sem a conta', () => {
    const { rows, all } = render((h) => h.items.set(['a', 'b', 'c'].map((id) => pendencia(id))));
    expect(rows()).toHaveLength(3);
    if (on) expect(all()?.textContent?.trim()).toBe('Ver todas');
    else expect(all()).toBeNull();
  });

  it('linha curta: nome, chip e valor, e leva a onde se resolve', () => {
    const { rows } = render((h) => h.items.set([pendencia('a')]));
    const row = rows()[0];
    expect(row.querySelector('b')?.textContent?.trim()).toBe('Multa');
    expect(row.querySelector('app-status-chip')?.textContent?.trim()).toBe('Atrasada há 6 dias');
    expect(row.textContent?.replace(/\s/g, ' ')).toContain('R$ 195,23');
    expect(row.getAttribute('href')).toBe('/multas/t-a');
  });

  if (on)
    it('o valor nunca encosta na etiqueta: sem espaço para os dois, ele desce, à direita', () => {
      const { rows } = render((h) => h.items.set([pendencia('a')]));
      const value = rows()[0].querySelector('.v')!;
      for (const c of ['flex-wrap', 'gap-x-2'])
        expect(value.parentElement!.classList, c).toContain(c);
      expect(value.classList).toContain('ml-auto');
      // A coluna do texto não fica menor que a etiqueta, que não quebra.
      expect(value.parentElement!.querySelector('.t')!.classList).toContain('min-w-min!');
    });

  it('sem valor, mostra a data; vencer depois (LATER) e sem data não pedem atenção', () => {
    const { rows } = render((h) =>
      h.items.set([
        pendencia('lic', {
          type: 'LICENSING',
          amountCents: null,
          dueDate: '2026-12-31',
          daysUntilDue: 12,
          urgency: 'DUE_SOON',
        }),
        pendencia('later', { urgency: 'LATER', daysUntilDue: 60 }),
        pendencia('nodate', { urgency: 'NO_DATE', dueDate: null, daysUntilDue: null }),
      ]),
    );
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Licenciamento');
    expect(rows()[0].textContent).toContain('31/12');
  });

  it('nada urgente diz "Nada a resolver", em dia', () => {
    const { root, rows } = render();
    expect(rows()).toHaveLength(0);
    expect(root.querySelector('[data-attention-empty]')?.textContent).toContain('Nada a resolver');
  });

  it('a falha aparece no lugar, nunca como "em dia", e tentar de novo avisa a página', () => {
    const { fixture, root } = render((h) => h.error.set(true));
    expect(root.querySelector('[data-attention-empty]')).toBeNull();
    expect(root.textContent).toContain('Não foi possível ler as pendências deste carro.');
    root.querySelector<HTMLButtonElement>('[data-pendencias-failed] button')!.click();
    expect(fixture.componentInstance.retries).toBe(1);
  });

  it('sem acesso diz só isso: nem falha, nem "Nada a resolver", nem esqueleto', () => {
    const { root } = render((h) => {
      h.loaded.set(false);
      h.denied.set(true);
    });
    expect(root.querySelector('[data-attention-denied]')?.textContent).toContain(
      'Seu acesso não mostra as pendências',
    );
    for (const mark of ['[data-pendencias-failed]', '[data-attention-empty]', '[role="status"]'])
      expect(root.querySelector(mark), mark).toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });

  it('carregando mostra o esqueleto, sem dizer que está em dia', () => {
    const { root } = render((h) => h.loaded.set(false));
    expect(root.querySelector('[role="status"]')).not.toBeNull();
    expect(root.querySelector('[data-attention-empty]')).toBeNull();
  });

  it('é um app-list-group com appListRow, como as outras listas da página', () => {
    const { root, rows } = render((h) => h.items.set([pendencia('a'), pendencia('b')]));
    const group = root.querySelector('app-list-group');
    expect(group?.querySelector('h2')?.textContent).toContain('Precisa de atenção');
    expect(rows()).toHaveLength(2);
    for (const row of rows()) {
      expect(row.closest('app-list-group')).toBe(group);
      expect(row.hasAttribute('appListRow')).toBe(true);
    }
  });
});
