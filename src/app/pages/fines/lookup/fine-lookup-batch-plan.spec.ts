import { describe, expect, it } from 'vitest';
import { PickedCar, batchConfirm, oldestFirst } from './fine-lookup-batch-plan';

const car = (id: string, lastRunDate: string | null): PickedCar => ({
  id,
  plate: id.toUpperCase(),
  model: 'Onix',
  lastRunDate,
});

const base = {
  count: 3,
  priceCents: 390,
  spentCents: 1450,
  capCents: 5000,
  isOwner: true,
  platformPaid: false,
  serverFits: null,
};

const plain = (s: string) => s.replace(/\s/g, ' ');

describe('fine-lookup-batch-plan', () => {
  it('oldestFirst: nunca conferido primeiro, depois a data mais antiga; empate na ordem da escolha', () => {
    const cars = [
      car('a', '2026-12-02'),
      car('b', null),
      car('c', '2026-11-10'),
      car('d', '2026-11-10'),
    ];
    expect(oldestFirst(cars, 3).map((c) => c.id)).toEqual(['b', 'c', 'd']);
    expect(oldestFirst(cars, 0)).toEqual([]);
  });

  it('cabe: "Sobra R$ Y" e Buscar todos', () => {
    const v = batchConfirm(base);
    expect(v.mode).toBe('ok');
    expect(plain(v.total)).toBe('R$ 11,70');
    expect(plain(v.line)).toBe('Sobra R$ 23,80 do seu limite este mês');
    expect(v.runCount).toBe(3);
    expect(v.runLabel).toBe('Buscar');
  });

  it('passa: "Buscar só N"', () => {
    const v = batchConfirm({ ...base, spentCents: 4100 });
    expect(v.mode).toBe('over');
    expect(v.runCount).toBe(2);
    expect(v.runLabel).toBe('Buscar só 2');
  });

  it('nenhum cabe: Buscar desligado; link só para o dono', () => {
    expect(batchConfirm({ ...base, spentCents: 4800 })).toMatchObject({
      mode: 'zero',
      runDisabled: true,
      raiseLink: true,
    });
    expect(batchConfirm({ ...base, spentCents: 4800, isOwner: false }).raiseLink).toBe(false);
  });

  it('acabou: dono tem "Aumentar o limite"; gerente lê que só o dono aumenta', () => {
    expect(batchConfirm({ ...base, spentCents: 5000 })).toMatchObject({
      mode: 'hit',
      showRun: false,
      raiseButton: true,
    });
    const mgr = batchConfirm({ ...base, spentCents: 5000, isOwner: false });
    expect(mgr.raiseButton).toBe(false);
    expect(mgr.line).toBe('O limite deste mês acabou. Só o dono pode aumentar');
  });

  it('"fits" do servidor vence a conta do cliente', () => {
    expect(batchConfirm({ ...base, serverFits: 1 })).toMatchObject({ mode: 'over', runCount: 1 });
    expect(batchConfirm({ ...base, serverFits: 0 }).mode).toBe('zero');
  });

  it('admin: pago pela plataforma, sempre liberado', () => {
    const v = batchConfirm({ ...base, spentCents: 5000, platformPaid: true });
    expect(v.mode).toBe('admin');
    expect(v.line).toBe('Pago pela plataforma · não usa o limite da locadora');
    expect(v.runDisabled).toBe(false);
    expect(v.runCount).toBe(3);
  });

  it('admin no limite da plataforma: a linha do mês ou da sessão e "Buscar só N"; nenhum cabe, desligado', () => {
    const month = batchConfirm({
      ...base,
      platformPaid: true,
      platformLimit: { scope: 'month', fits: 2 },
    });
    expect(month).toMatchObject({
      mode: 'platform',
      runCount: 2,
      runLabel: 'Buscar só 2',
      runDisabled: false,
    });
    expect(month.line).toBe('A plataforma atingiu o limite de buscas do mês');
    const session = batchConfirm({
      ...base,
      platformPaid: true,
      platformLimit: { scope: 'session', fits: 0 },
    });
    expect(session).toMatchObject({ mode: 'platform', runDisabled: true, raiseLink: false });
    expect(session.line).toBe('Limite desta sessão de suporte');
    // Fora do "Ver como", o limite da plataforma não vale.
    expect(batchConfirm({ ...base, platformLimit: { scope: 'month', fits: 0 } }).mode).toBe('ok');
  });
});
