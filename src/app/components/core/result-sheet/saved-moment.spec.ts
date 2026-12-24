import { Component, EnvironmentInjector, ErrorHandler, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lookProviders } from '../../../services/ui-next.testing';
import { stubMedia } from '../bottom-sheet/sheet.testing';
import { MomentWays, RecordWays, SavedMoment, injectSavedMoment } from './saved-moment';

@Component({ template: '' })
class Blank {}

const MOMENT: SavedMoment = {
  lead: 'Multa salva', title: 'R$ 130,16', steps: [{ icon: 'fine', title: 'Avançar o sinal' }],
  actionLabel: 'Ver a multa', secondaryLabel: 'Voltar para Multas',
};

describe('injectSavedMoment', () => {
  afterEach(() => vi.unstubAllGlobals());

  function mount(next = true) {
    // Movimento reduzido: a folha fecha sem esperar a mola.
    stubMedia('(prefers-reduced-motion: reduce)');
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }]), ...lookProviders(next)],
    });
    const page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const show = runInInjectionContext(page, () => injectSavedMoment());
    const router = TestBed.inject(Router);
    const celebrate = (ways: MomentWays | RecordWays) => {
      const shown = show(() => MOMENT, ways);
      TestBed.tick();
      return shown;
    };
    return { page, router, celebrate };
  }
  const sheet = () => document.querySelector<HTMLElement>('app-saved-moment');
  const button = (label: string) =>
    [...(sheet()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => b.textContent?.trim() === label)!;
  const settle = async () => {
    await new Promise((done) => setTimeout(done, 0));
    TestBed.tick();
  };
  const RECORD = { page: ['/multas', 'f1'], list: ['/multas'] };

  it('visual de hoje: não mostra nada e quem chama segue como antes', () => {
    const { celebrate } = mount(false);
    expect(celebrate(RECORD)).toBe(false);
    expect(sheet()).toBeNull();
  });

  it('mostra o que o servidor respondeu e leva ao registro num toque só', async () => {
    const { celebrate, router } = mount();
    const go = vi.spyOn(router, 'navigate').mockReturnValue(new Promise(() => undefined));
    expect(celebrate(RECORD)).toBe(true);
    expect(sheet()!.textContent).toContain('Multa salva');
    expect(sheet()!.textContent).toContain('R$ 130,16');
    expect(sheet()!.textContent).toContain('O que ficou salvo');
    button('Ver a multa').click();
    TestBed.tick();
    // Enquanto a página abre, o mesmo toque não navega outra vez e a folha continua cobrindo o formulário.
    button('Ver a multa').click();
    await settle();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith(['/multas', 'f1'], undefined);
    expect(sheet()).not.toBeNull();
  });

  it('página lenta: a outra saída vale, e a primeira, cancelada, não derruba a folha', async () => {
    const { celebrate, router } = mount();
    let cancel!: (opened: boolean) => void;
    const go = vi.spyOn(router, 'navigate')
      .mockReturnValueOnce(new Promise((done) => (cancel = done)))
      .mockReturnValue(new Promise(() => undefined));
    const stayed = vi.fn();
    celebrate({ ...RECORD, stayed });
    button('Ver a multa').click();
    TestBed.tick();
    button('Voltar para Multas').click();
    expect(go).toHaveBeenLastCalledWith(['/multas']);
    cancel(false);
    await settle();
    expect(sheet()).not.toBeNull();
    expect(stayed).not.toHaveBeenCalled();
  });

  it('página lenta: o X fecha a folha, sem abrir a página outra vez', async () => {
    const { celebrate, router } = mount();
    const go = vi.spyOn(router, 'navigate').mockReturnValue(new Promise(() => undefined));
    celebrate(RECORD);
    button('Ver a multa').click();
    TestBed.tick();
    sheet()!.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    await vi.waitFor(() => expect(sheet()).toBeNull());
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('a segunda saída vai para a lista', () => {
    const { celebrate, router } = mount();
    const go = vi.spyOn(router, 'navigate').mockReturnValue(new Promise(() => undefined));
    celebrate(RECORD);
    button('Voltar para Multas').click();
    expect(go).toHaveBeenCalledWith(['/multas']);
  });

  it('some quando qualquer navegação termina, e quando a tela que a abriu sai', async () => {
    const { celebrate, router, page } = mount();
    celebrate(RECORD);
    await router.navigateByUrl('/outra');
    expect(sheet()).toBeNull();
    celebrate(RECORD);
    page.destroy();
    expect(sheet()).toBeNull();
    expect(celebrate(RECORD)).toBe(false);
  });

  it.each([
    ['recusada', () => Promise.resolve(false)],
    ['quebrada', () => Promise.reject(new Error('chunk'))],
  ])('a página não abriu (%s): a folha sai e o formulário volta já salvo', async (_, answer) => {
    const { celebrate, router } = mount();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(router, 'navigate').mockImplementation(answer);
    const stayed = vi.fn();
    celebrate({ ...RECORD, stayed });
    button('Ver a multa').click();
    await settle().catch(() => undefined);
    expect(sheet()).toBeNull();
    expect(stayed).toHaveBeenCalledTimes(1);
  });

  it('uma saída que só fecha roda depois que a folha saiu, uma vez', async () => {
    const { celebrate } = mount();
    const then = vi.fn(() => expect(sheet()).toBeNull());
    celebrate({ action: { then }, secondary: { then: vi.fn() } });
    const action = button('Ver a multa');
    action.click();
    action.click();
    await vi.waitFor(() => expect(then).toHaveBeenCalled());
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('`stay` roda no toque e a folha continua, com as outras saídas valendo', () => {
    const { celebrate } = mount();
    const [stay, then] = [vi.fn(), vi.fn()];
    celebrate({ action: { stay }, secondary: { then } });
    button('Ver a multa').click();
    button('Ver a multa').click();
    expect(stay).toHaveBeenCalledTimes(2);
    expect(sheet()).not.toBeNull();
    button('Voltar para Multas').click();
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('a resposta veio sem o que a cena conta: nada na tela, e quem chama segue com o aviso', () => {
    const { page } = mount();
    const told = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);
    const show = runInInjectionContext(page, () => injectSavedMoment());
    const broken = () => ({ ...MOMENT, title: (undefined as unknown as string).trim() });
    expect(show(broken, RECORD)).toBe(false);
    expect(sheet()).toBeNull();
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('fechar no X vale a ação', async () => {
    const { celebrate, router } = mount();
    const go = vi.spyOn(router, 'navigate').mockReturnValue(new Promise(() => undefined));
    celebrate(RECORD);
    sheet()!.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    await vi.waitFor(() => expect(go).toHaveBeenCalledWith(['/multas', 'f1'], undefined));
  });
});
