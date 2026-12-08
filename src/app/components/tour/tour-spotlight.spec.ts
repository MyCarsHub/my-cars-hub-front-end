import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TourSpotlight } from './tour-spotlight';
import { TourService } from './tour.service';
import { TOUR_TIPS, TipAction, TourTip } from './tour.types';

/**
 * Dublê do `TourService` com a superfície EXATA que o balão consome: a dica aberta, a ação
 * resolvida e as três saídas.
 */
function makeTourStub(tip: TourTip) {
  return {
    target: signal<HTMLElement | null>(null),
    active: signal(true),
    tip: signal<TourTip | null>(tip),
    action: signal<TipAction | null>(tip.anchors[0].action),
    act: vi.fn(),
    later: vi.fn(),
    never: vi.fn(),
    // Consumidos fora do template: `abandon` no `onDestroy` e `revalidateTarget` no `resize`.
    abandon: vi.fn(),
    revalidateTarget: vi.fn(),
  };
}

const RENTALS = TOUR_TIPS.find((t) => t.id === 'rentals')!;

describe('TourSpotlight', () => {
  let fixture: ComponentFixture<TourSpotlight>;
  let tour: ReturnType<typeof makeTourStub>;
  let anchorEl: HTMLElement;

  beforeEach(async () => {
    anchorEl = document.createElement('button');
    anchorEl.textContent = 'Dashboard';
    document.body.appendChild(anchorEl);

    tour = makeTourStub(RENTALS);

    await TestBed.configureTestingModule({
      imports: [TourSpotlight],
      providers: [{ provide: TourService, useValue: tour }],
    }).compileComponents();

    fixture = TestBed.createComponent(TourSpotlight);
    fixture.detectChanges();
  });

  function dialog(): HTMLElement | null {
    return fixture.debugElement.query(By.css('[role="dialog"]'))?.nativeElement ?? null;
  }

  it('não monta nada enquanto o alvo não foi resolvido', () => {
    expect(dialog()).toBeNull();
  });

  it('monta um diálogo modal rotulado pelo título e descrito pelo corpo da dica', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    const panel = dialog();
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('aria-modal')).toBe('true');

    const titleId = panel?.getAttribute('aria-labelledby');
    const bodyId = panel?.getAttribute('aria-describedby');
    expect(document.getElementById(titleId ?? '')?.textContent?.trim()).toBe(RENTALS.title);
    expect(document.getElementById(bodyId ?? '')?.textContent?.trim()).toBe(RENTALS.body);
  });

  it('leva o foco para o balão, para o leitor de tela anunciar o texto antes dos botões', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(dialog());
  });

  /**
   * O balão toma o foco a cada passo. Sem devolvê-lo ao fechar, quem chegou
   * pelo teclado é largado no `<body>` e precisa percorrer a página inteira de
   * `Tab` para voltar de onde estava — o overlay some, a orientação também.
   */
  it('devolve o foco a quem o tinha antes, ao fechar', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(dialog());

    // Ação, "Lembrar depois", "Não mostrar mais" e `Esc` desembocam todos aqui.
    tour.active.set(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('sem contador: a ação da dica e as duas saídas, nada de "Pular", "Voltar" ou "Próximo"', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    const labels = () =>
      fixture.debugElement
        .queryAll(By.css('[role="dialog"] button'))
        .map((b) => (b.nativeElement as HTMLElement).textContent?.trim());

    expect(labels()).toEqual(['Criar aluguel', 'Lembrar depois', 'Não mostrar mais']);
    expect(dialog()?.textContent).not.toMatch(/\d+ de \d+/);

    tour.action.set(null);
    fixture.detectChanges();
    expect(labels()).toEqual(['Lembrar depois', 'Não mostrar mais']);
  });

  it('cada botão chama a sua saída', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    const button = (attr: string) =>
      fixture.debugElement.query(By.css(`[${attr}]`)).nativeElement as HTMLButtonElement;
    button('data-tip-action').click();
    button('data-tip-later').click();
    button('data-tip-never').click();

    expect(tour.act).toHaveBeenCalledOnce();
    expect(tour.later).toHaveBeenCalledOnce();
    expect(tour.never).toHaveBeenCalledOnce();
  });

  it('Escape vale "Lembrar depois"', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    dialog()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );

    expect(tour.later).toHaveBeenCalledOnce();
    expect(tour.never).not.toHaveBeenCalled();
  });

  /**
   * Uma rotação de celular é UM `resize`, não uma rajada. O evento chega antes
   * da detecção de mudanças, quando o `<aside>` condenado ainda está no DOM: se
   * a re-resolução for pedida nesse instante, ela vê o alvo "vivo", desiste, e
   * ninguém mais pergunta — o holofote fica preso ao nó destruído. No desktop
   * arrastar a janela mascara isso com dezenas de eventos; no celular, não.
   */
  it('re-resolve o alvo DEPOIS da troca do DOM, com um ÚNICO evento de resize', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    let connectedAoPerguntar: boolean | null = null;
    tour.revalidateTarget.mockImplementation(() => {
      connectedAoPerguntar = anchorEl.isConnected;
    });

    window.dispatchEvent(new Event('resize'));
    // A troca do `@if` da barra lateral só acontece na passada de detecção que
    // vem DEPOIS do evento — é exatamente essa a ordem que derruba o alvo.
    anchorEl.remove();
    await fixture.whenStable();

    expect(tour.revalidateTarget).toHaveBeenCalledOnce();
    expect(connectedAoPerguntar).toBe(false);
  });

  it('Tab a partir do último botão volta para o primeiro — o foco não escapa para o fundo', async () => {
    tour.target.set(anchorEl);
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = fixture.debugElement
      .queryAll(By.css('[role="dialog"] button'))
      .map((b) => b.nativeElement as HTMLElement);

    buttons[buttons.length - 1].focus();
    buttons[buttons.length - 1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );

    expect(document.activeElement).toBe(buttons[0]);
  });
});
