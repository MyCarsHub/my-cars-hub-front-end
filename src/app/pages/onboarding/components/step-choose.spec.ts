import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';

import { AccountKindChoice, StepChoose } from './step-choose';

/** Primeiro acesso com `INDEPENDENT_DRIVER`: "Dono de locadora" ou "Motorista". */
describe('StepChoose — dono de locadora ou motorista', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [StepChoose] });
  });

  function render() {
    const fixture = TestBed.createComponent(StepChoose);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const emitted: AccountKindChoice[] = [];
    fixture.componentInstance.choose.subscribe((c) => emitted.push(c));
    return { host, emitted };
  }

  it('pergunta como a pessoa vai usar, com heading focável e o aviso do convite', () => {
    const { host } = render();
    expect(host.querySelector('h2[tabindex="-1"]')?.textContent?.trim()).toBe(
      'Como você vai usar o MyCarsHub?',
    );
    expect(host.textContent).toContain('Foi convidado por uma locadora?');
  });

  it('cada cartão emite a sua escolha', () => {
    const { host, emitted } = render();
    host.querySelector<HTMLButtonElement>('[data-choose="driver"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-choose="rental"]')!.click();
    expect(emitted).toEqual(['driver', 'rental']);
  });
});
