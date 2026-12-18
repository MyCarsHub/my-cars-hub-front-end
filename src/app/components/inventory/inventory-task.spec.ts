import { describe, expect, it } from 'vitest';

import { inventoryIconKey } from './inventory-icon';
import { hasOpenTask, openTaskLine, restockTask, restockTaskLabel } from './inventory-task';
import { invItem } from './inventory.testing';

describe('tarefa de repor (Anotações)', () => {
  const items = [
    invItem({ itemId: 'a', name: 'Estepe' }),
    invItem({ itemId: 'b', name: 'Macaco' }),
    invItem({ itemId: 'c', name: 'Tapetes' }),
  ];
  const ok = { status: 'PRESENT' as const, quantity: 1, note: '' };

  it('nada faltando nem avariado: sem caixinha e sem tarefa', () => {
    const draft = { a: ok, b: ok, c: ok };
    expect(restockTaskLabel(items, draft)).toBeNull();
    expect(restockTask(items, draft, 'v1', 'MANUAL')).toBeNull();
  });

  it('um item faltando: «repor «Macaco»», vinculada ao carro, com a observação', () => {
    const draft = { a: ok, b: { status: 'MISSING' as const, quantity: 0, note: 'Não estava no porta-malas' }, c: ok };
    expect(restockTaskLabel(items, draft)).toBe('Criar uma tarefa em Anotações para repor «Macaco»');
    expect(restockTask(items, draft, 'v1', 'CHECKOUT')).toEqual({
      title: 'Repor «Macaco»',
      body: '• Macaco: faltando. Não estava no porta-malas\n\nCriada na conferência do inventário (Devolução).',
      kind: 'TASK',
      dueDate: null,
      linkType: 'VEHICLE',
      linkId: 'v1',
    });
  });

  it('faltando e avariado juntos: «repor ou consertar 2 itens»', () => {
    const draft = {
      a: ok,
      b: { status: 'MISSING' as const, quantity: 0, note: '' },
      c: { status: 'DAMAGED' as const, quantity: 4, note: 'rasgado' },
    };
    expect(restockTaskLabel(items, draft)).toBe(
      'Criar uma tarefa em Anotações para repor ou consertar 2 itens: «Macaco» e «Tapetes»',
    );
    expect(restockTask(items, draft, 'v1', 'MANUAL')!.body).toContain('• Tapetes: avariado. rasgado');
  });

  it('tarefa aberta que já cita o item: reconhece e avisa em vez de oferecer outra', () => {
    const draft = {
      a: { status: 'MISSING' as const, quantity: 0, note: '' },
      b: { status: 'MISSING' as const, quantity: 0, note: '' },
      c: ok,
    };
    const titles = ['Repor ou consertar 2 itens: «Estepe» e «Tapetes»', 'Revisar freio'];
    expect(hasOpenTask(items[0], titles)).toBe(true);
    expect(hasOpenTask(items[1], titles)).toBe(false);
    expect(openTaskLine(items, draft, titles)).toBe('Já existe uma tarefa aberta em Anotações para «Estepe».');
    expect(openTaskLine(items, draft, [])).toBeNull();
  });

  it('tarefa com o título cortado: o item que ficou fora do título é achado pelo corpo', () => {
    const many = Array.from({ length: 40 }, (_, n) => invItem({ itemId: `x${n}`, name: `Acessório número ${n}` }));
    const draft = Object.fromEntries(many.map((i) => [i.itemId, { status: 'MISSING' as const, quantity: 0, note: '' }]));
    const note = restockTask(many, draft, 'v1', 'MANUAL')!;
    const last = many[many.length - 1];
    expect(note.title).not.toContain(`«${last.name}»`);
    expect(hasOpenTask(last, [`${note.title}\n${note.body}`])).toBe(true);
    expect(hasOpenTask(invItem({ name: 'Outro' }), [`${note.title}\n${note.body}`])).toBe(false);
  });

  it('ícone: o código manda; sem código, a palavra do nome; senão a caixa', () => {
    expect(inventoryIconKey('JACK', 'Qualquer')).toBe('jack');
    expect(inventoryIconKey(null, 'Triângulo de sinalização')).toBe('triangle');
    expect(inventoryIconKey(null, 'Chave de roda')).toBe('wrench');
    expect(inventoryIconKey(null, 'Chave reserva')).toBe('key');
    expect(inventoryIconKey(null, 'Cadeirinha')).toBe('box');
  });
});
