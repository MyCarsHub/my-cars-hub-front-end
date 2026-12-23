import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DetailDialog } from './detail-dialog';

@Component({
  imports: [DetailDialog],
  template: `
    <button type="button" id="opener">abrir</button>
    <app-detail-dialog
      [open]="open()"
      title="Sugestão longa"
      subtitle="de ontem"
      [showCloseAction]="closeAction()"
      (closed)="open.set(false)"
    >
      <p id="text">texto inteiro</p>
      <button type="button" dialogActions id="mine">Copiar</button>
    </app-detail-dialog>
  `,
})
class Host {
  readonly open = signal(false);
  readonly closeAction = signal(true);
}

describe('DetailDialog no visual novo', () => {
  let fixture: ComponentFixture<Host>;
  const root = (): HTMLElement => fixture.nativeElement;
  const footer = (): string[] =>
    [...root().querySelectorAll('footer button')].map((b) => b.textContent!.trim());

  beforeEach(() => {
    // A trava devolve o que achou: cada teste parte de uma página sem `overflow` próprio.
    document.body.style.overflow = '';
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    root().querySelector<HTMLElement>('#opener')!.focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
  });

  it('abre no motor da folha, com o texto de quem usa e as ações dele antes do Fechar', () => {
    const dialog = root().querySelector('app-bottom-sheet [role="dialog"]')!;
    expect(dialog.querySelector('#text')).not.toBeNull();
    expect(footer()).toEqual(['Copiar', 'Fechar']);
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('showCloseAction=false deixa só as ações de quem usa', () => {
    fixture.componentInstance.closeAction.set(false);
    fixture.detectChanges();
    expect(footer()).toEqual(['Copiar']);
  });

  it('Fechar avisa depois da saída e o foco volta para quem abriu', async () => {
    root().querySelectorAll<HTMLButtonElement>('footer button')[1].click();
    expect(fixture.componentInstance.open()).toBe(true);
    await vi.waitFor(() => expect(fixture.componentInstance.open()).toBe(false));
    fixture.detectChanges();
    expect(root().querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(root().querySelector('#opener'));
    expect(document.body.style.overflow).toBe('');
  });
});
