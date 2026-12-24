import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { renderNext } from '../../../services/ui-next.testing';
import { clockText } from './countdown';
import { ResultSheet } from './result-sheet';

const PIX = {
  kind: 'pix',
  title: 'Pagar com Pix',
  amountCents: 62000,
  pixCode: '00020126580014br.gov.bcb.pix',
  qrSrc: 'data:image/png;base64,AAAA',
  secondsLeft: 581,
};

describe('ResultSheet', () => {
  afterEach(() => vi.unstubAllGlobals());

  const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const root = (f: ComponentFixture<ResultSheet>): HTMLElement => f.nativeElement;
  const main = (f: ComponentFixture<ResultSheet>): HTMLButtonElement =>
    root(f).querySelector('button[appButton]')!;
  const clipboard = (writeText: () => Promise<void>): void => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  };

  it('deu certo: o título nomeia o diálogo, os passos vêm de fora e a cor fica só na faixa', () => {
    const fixture = renderNext(ResultSheet, {
      kind: 'success',
      lead: 'Multa paga',
      title: 'com desconto',
      tone: 'green',
      stepsTitle: 'O que acontece agora',
      steps: [{ icon: 'bell', title: 'Os avisos param', detail: 'Venceria em 10/01' }],
      actionLabel: 'Ver a multa',
      secondaryLabel: 'Voltar para Multas',
    });
    const dialog = root(fixture).querySelector('[role="dialog"]')!;
    const name = root(fixture).querySelector('#' + dialog.getAttribute('aria-labelledby'));
    expect(text(name)).toBe('Multa paga com desconto');
    expect(text(root(fixture).querySelector('li b'))).toBe('Os avisos param');
    expect(text(root(fixture).querySelector('li small'))).toBe('Venceria em 10/01');
    expect(root(fixture).querySelector('[data-testid="result-colour"]')!.className).toContain('bg-emerald-600');
    expect(dialog.className).not.toContain('emerald');
  });

  it('a cena: a cor desce, e o retrato é a foto do carro, o desenho dele ou as iniciais da pessoa', () => {
    const success = { kind: 'success', title: 'x', actionLabel: 'Ver' };
    const photo = renderNext(ResultSheet, { ...success, vehicle: { photoUrl: 'https://exemplo.test/f.jpg', type: 'CAR' } });
    expect(root(photo).querySelector('[data-testid="result-colour"]')!.classList).toContain('drop-in');
    expect(root(photo).querySelector('app-vehicle-thumb')!.getAttribute('data-vehicle-picture')).toBe('photo');
    TestBed.resetTestingModule();
    const person = renderNext(ResultSheet, { ...success, person: 'HELENA EXEMPLO' });
    expect(text(root(person).querySelector('app-initials'))).toBe('HE');
    TestBed.resetTestingModule();
    const plain = renderNext(ResultSheet, success);
    expect(root(plain).querySelector('app-initials, app-vehicle-thumb')).toBeNull();
  });

  it('deu certo: tela inteira no celular, e os passos num cartão branco fora da cor', () => {
    const fixture = renderNext(ResultSheet, {
      kind: 'success',
      title: 'Aluguel criado',
      message: 'Aurora recebe o contrato por e-mail.',
      steps: [{ icon: 'bell', title: 'Os avisos param' }],
    });
    expect(root(fixture).querySelector('[role="dialog"]')!.className).not.toContain('rounded-sheet');
    const card = root(fixture).querySelector('ul')!.closest('.bg-white')!;
    expect(text(card)).toContain('Aurora recebe o contrato');
    expect(root(fixture).querySelector('header')!.contains(card)).toBe(false);
  });

  it('o X fecha, e o erro continua sendo a folha', () => {
    const fixture = renderNext(ResultSheet, { kind: 'success', title: 'Aluguel criado' });
    const close = root(fixture).querySelector<HTMLElement>('[data-testid="bottom-sheet-close"]')!;
    close.click();
    expect(root(fixture).querySelector('[inert]')).not.toBeNull();

    fixture.componentRef.setInput('kind', 'error');
    fixture.detectChanges();
    expect(root(fixture).querySelector('[role="dialog"]')!.className).toContain('rounded-sheet');
  });

  it('uma ação laranja só; a secundária é texto', () => {
    const fixture = renderNext(ResultSheet, {
      kind: 'success',
      title: 'Aluguel criado',
      actionLabel: 'Fazer a vistoria',
      secondaryLabel: 'Depois',
    });
    const done = vi.fn();
    const later = vi.fn();
    fixture.componentInstance.action.subscribe(done);
    fixture.componentInstance.secondary.subscribe(later);
    expect(root(fixture).querySelectorAll('.bg-primary-500')).toHaveLength(1);

    main(fixture).click();
    [...root(fixture).querySelectorAll('button')].at(-1)!.click();
    expect(done).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('erro: o anel mostra o tempo que quem usa conta; sem tempo, só o aviso', () => {
    const fixture = renderNext(ResultSheet, {
      kind: 'error',
      lead: 'A internet caiu.',
      title: 'Seu aluguel está salvo',
      secondsLeft: 8,
      secondsTotal: 10,
      actionLabel: 'Tentar agora',
    });
    expect(text(root(fixture).querySelector('[role="timer"]'))).toBe('8');

    fixture.componentRef.setInput('secondsLeft', null);
    fixture.detectChanges();
    expect(root(fixture).querySelector('[role="timer"]')).toBeNull();
    expect(text(main(fixture))).toBe('Tentar agora');
  });

  it('Pix: valor, QR, código e prazo; copiar copia o código inteiro e diz que copiou', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    clipboard(writeText);
    const fixture = renderNext(ResultSheet, PIX);
    const copied = vi.fn();
    fixture.componentInstance.copied.subscribe(copied);

    expect(text(root(fixture).querySelector('app-sheet-amount'))).toBe('R$ 620,00');
    expect(text(root(fixture).querySelector('[data-pix-clock]'))).toBe('Expira em 09:41');
    expect(root(fixture).querySelector('[data-pix-qr]')).not.toBeNull();

    expect(text(main(fixture))).toBe('Copiar código Pix');
    main(fixture).click();
    await vi.waitFor(() => expect(copied).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith(PIX.pixCode);
    expect(text(main(fixture))).toBe('Código copiado');

    fixture.componentRef.setInput('pixCode', 'outro-codigo');
    fixture.detectChanges();
    expect(text(main(fixture))).toBe('Copiar código Pix');
  });

  it('Pix: o código trocou enquanto copiava: não diz que o novo foi copiado', async () => {
    let finish = (): void => undefined;
    clipboard(() => new Promise<void>((resolve) => (finish = () => resolve())));
    const fixture = renderNext(ResultSheet, PIX);
    const copied = vi.fn();
    fixture.componentInstance.copied.subscribe(copied);
    main(fixture).click();
    fixture.componentRef.setInput('pixCode', 'outro-codigo');
    fixture.detectChanges();
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(copied).not.toHaveBeenCalled();
    expect(text(main(fixture))).toBe('Copiar código Pix');
  });

  it('Pix sem área de transferência: não finge que copiou, deixa o código selecionado', async () => {
    clipboard(() => Promise.reject(new Error('negado')));
    const fixture = renderNext(ResultSheet, PIX);
    main(fixture).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(text(root(fixture))).toContain('Toque e segure o código para copiar.');
    });
    expect(text(main(fixture))).toBe('Copiar código Pix');
    expect(String(getSelection())).toContain(PIX.pixCode);
  });

  it('Pix vencido: some o copiar e entra a ação de quem usa', () => {
    const fixture = renderNext(ResultSheet, {
      ...PIX,
      secondsLeft: 0,
      actionLabel: 'Gerar novo código',
    });
    expect(text(root(fixture).querySelector('[data-pix-clock]'))).toBe('Expirado');
    expect(text(main(fixture))).toBe('Gerar novo código');
    expect(root(fixture).querySelector('[data-pix-code]')).toBeNull();
  });

  it('clockText: minutos e segundos, e a hora só quando existe', () => {
    expect([0, 59.2, 581, 4181].map(clockText)).toEqual(['00:00', '01:00', '09:41', '1:09:41']);
  });

  it('esperando o servidor: sem título de sucesso, sem ações e sem fechar; depois, o resultado na mesma folha', () => {
    const fixture = renderNext(ResultSheet, {
      kind: 'success', title: 'Aluguel criado', actionLabel: 'Abrir', secondaryLabel: 'Criar outro', pending: true,
    });
    const dialog = root(fixture).querySelector('[role="dialog"]')!;
    expect(root(fixture).querySelector('app-result-success')).toBeNull();
    expect(root(fixture).querySelectorAll('button')).toHaveLength(0);
    expect(root(fixture).querySelector('#' + dialog.getAttribute('aria-labelledby'))).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root(fixture).querySelector('[inert]')).toBeNull();

    fixture.componentRef.setInput('pending', false);
    fixture.detectChanges();
    expect(root(fixture).querySelector('[role="dialog"]')).toBe(dialog);
    expect(text(root(fixture).querySelector('#' + dialog.getAttribute('aria-labelledby')))).toBe('Aluguel criado');
    expect(text(main(fixture))).toBe('Abrir');
  });

  it('o carro que já estava na tela não chega de fora outra vez', () => {
    const parked = renderNext(ResultSheet, { kind: 'success', title: 'Aluguel criado', car: true, carParked: true });
    expect(root(parked).querySelector('app-car-image')!.className).not.toContain('drive-in');
    expect(root(parked).querySelector('app-car-image')!.className).toContain('park-in');
  });
});
