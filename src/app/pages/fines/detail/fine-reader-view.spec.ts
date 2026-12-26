import { describe, expect, it } from 'vitest';

import type { Fine } from '../../../types/fine.types';
import type { FineRights } from '../fine-rights';
import type { FineHeroView } from './fine-board-model';
import { readerHero, readerStep, readerWhoTile } from './fine-reader-view';

const rights = (over: Partial<Record<keyof FineRights, boolean>> = {}): FineRights => {
  const is = (key: keyof FineRights) => () => over[key] ?? false;
  return {
    change: is('change'),
    remove: is('remove'),
    pay: is('pay'),
    decide: is('decide'),
    seesCharges: is('seesCharges'),
    any: is('any'),
  };
};
const ALL = rights({ change: true, remove: true, pay: true, decide: true, seesCharges: true });
const fine = (over: Partial<Fine> = {}) =>
  ({ status: 'PENDING', dueDate: '2027-01-10', paidBy: 'COMPANY', ...over }) as unknown as Fine;
const hero = {
  tone: 'orange',
  label: 'Agora',
  big: 'Pague até 10/01',
  line: 'x',
  action: 'pay',
  button: 'Marcar como paga',
} as unknown as FineHeroView;

describe('the next step of a fine for who only reads', () => {
  it('becomes the fact, with no button', () => {
    const step = { text: 'Pague a multa.', action: 'pay' as const, button: 'Marcar como paga' };
    expect(readerStep(fine(), step, rights())).toEqual({
      text: 'Falta pagar a multa. O vencimento é 10/01.',
      action: null,
      button: '',
    });
    expect(readerStep(fine(), step, ALL)).toBe(step);
    expect(readerHero(fine(), hero, rights())).toMatchObject({
      tone: 'white',
      big: 'Falta pagar a multa',
      action: null,
      button: '',
    });
    expect(readerHero(fine(), hero, ALL)).toBe(hero);
  });

  it('a charge the server hides is never told as "to be created"', () => {
    const charge = { ...hero, action: 'charge' } as unknown as FineHeroView;
    expect(readerHero(fine(), charge, rights()).line).toBe('Seu acesso não mostra as cobranças.');
    expect(readerHero(fine(), charge, rights({ seesCharges: true })).line).toBe(
      'Falta gerar a cobrança.',
    );
  });

  it('who pays: the driver by name, without the amount of the charge', () => {
    const tile = { label: 'Falta receber', value: 'R$ 0,00', detail: 'de R$ 0,00', progress: 0 };
    const byDriver = fine({ paidBy: 'DRIVER' });
    expect(readerWhoTile(byDriver, 'ANA SOUZA', tile, rights())).toEqual({
      label: 'Quem paga',
      value: 'Motorista',
      detail: 'Ana Souza',
      progress: null,
    });
    expect(readerWhoTile(byDriver, 'ANA SOUZA', tile, rights({ seesCharges: true }))).toBe(tile);
  });
});
