import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { SearchSelect } from '../../search-select/search-select';
import { PageCard } from './page-card';

@Component({
  imports: [PageCard, SearchSelect],
  template: `
    <app-page-card title="Veículo" [collapsible]="true">
      <app-search-select label="Veículo" placeholder="Selecione" searchPlaceholder="Buscar"
        [foundWords]="['veículo', 'veículos']" [options]="[{ id: 'a', title: 'TST-0K20' }]" />
    </app-page-card>
  `,
})
class Host {}

/** `lg:has-[.x]:overflow-visible` → `.x`: o que solta o corte do cartão. */
function release(card: Element): string | undefined {
  return Array.from(card.classList, (name) => /^lg:has-\[(.+)\]:overflow-visible$/.exec(name)?.[1]).find(Boolean);
}

describe.each(LOOKS)('PageCard com uma lista de busca dentro ($look)', ({ next }) => {
  it('só deixa de cortar enquanto a lista está aberta', () => {
    TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const card = root.querySelector('section')!;
    const trigger = root.querySelector<HTMLButtonElement>('.ss-f')!;
    const selector = release(card);

    expect(selector).toBeDefined();
    expect(card.classList).toContain('overflow-hidden');
    expect(card.querySelector(selector!)).toBeNull();

    trigger.click();
    fixture.detectChanges();
    expect(card.querySelector(selector!)?.querySelector('[role="listbox"]')).toBeTruthy();

    trigger.click();
    fixture.detectChanges();
    expect(card.querySelector(selector!)).toBeNull();
  });
});
