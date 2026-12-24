import { ComponentFixture } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../../../services/ui-next.testing';
import { SendingScene } from './sending-scene';

const VIEW = {
  label: 'Criando o aluguel de Joana',
  steps: [
    { title: 'Separar o carro', doing: '', done: 'Logan' },
    { title: 'Montar o contrato', doing: '', done: '' },
    { title: 'Preparar as cobranças', doing: '2 semanas', done: '2 prontas' },
  ],
};

describe('SendingScene', () => {
  afterEach(() => vi.unstubAllGlobals());

  const el = (f: ComponentFixture<SendingScene>): HTMLElement => f.nativeElement;
  const by = (f: ComponentFixture<SendingScene>, id: string): HTMLElement | null => el(f).querySelector(`[data-testid="${id}"]`);
  const wait = async (f: ComponentFixture<SendingScene>, ms: number): Promise<void> => {
    await new Promise((r) => setTimeout(r, ms));
    f.detectChanges();
  };
  const reduce = (): void => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  };

  it('o carro se forma com o número, e o fantasma dele fica por baixo', async () => {
    const f = renderNext(SendingScene, { view: VIEW, answered: false });
    expect(el(f).querySelectorAll('app-car-image')).toHaveLength(2);
    const first = by(f, 'sending-car')!.style.maskImage;
    await wait(f, 900);
    expect(by(f, 'sending-car')!.style.maskImage).not.toBe(first);
    f.destroy();
  });

  it('nenhum aviso falado repete o número', async () => {
    const f = renderNext(SendingScene, { view: VIEW, answered: false });
    await wait(f, 500);
    expect(by(f, 'sending-percent')!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(by(f, 'sending-percent')!.closest('[aria-live],[role="status"]')).toBeNull();
    f.destroy();
  });

  it('um toque pula, só depois da resposta, e avisa uma vez', () => {
    const f = renderNext(SendingScene, { view: VIEW, answered: false });
    const finished = vi.fn();
    f.componentInstance.finished.subscribe(finished);
    expect(by(f, 'sending-skip')).toBeNull();
    f.componentRef.setInput('answered', true);
    f.detectChanges();
    by(f, 'sending-skip')!.click();
    f.detectChanges();
    expect(finished).toHaveBeenCalledTimes(1);
    expect(by(f, 'sending-skip')).toBeNull();
    f.destroy();
  });

  it('movimento reduzido: carro inteiro, sem máscara, e o último passo ainda espera a resposta', async () => {
    reduce();
    const f = renderNext(SendingScene, { view: VIEW, answered: false });
    const finished = vi.fn();
    f.componentInstance.finished.subscribe(finished);
    expect(by(f, 'sending-car')!.style.maskImage).toBe('');
    await wait(f, 1500);
    expect(el(f).querySelectorAll('[data-done="true"]')).toHaveLength(2);
    expect(by(f, 'sending-percent')!.textContent).not.toBe('100');
    f.componentRef.setInput('answered', true);
    await wait(f, 1500);
    expect(finished).toHaveBeenCalledTimes(1);
    f.destroy();
  });

  it('destruída no meio, nunca avisa que terminou', async () => {
    const f = renderNext(SendingScene, { view: VIEW, answered: true });
    const finished = vi.fn();
    f.componentInstance.finished.subscribe(finished);
    f.destroy();
    await new Promise((r) => setTimeout(r, 2700));
    expect(finished).not.toHaveBeenCalled();
  });
});
