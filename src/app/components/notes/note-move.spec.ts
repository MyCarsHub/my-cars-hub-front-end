import { describe, expect, it } from 'vitest';

import { planMove } from './note-move';
import { noteFixture } from './notes.testing';

const high = (id: string) => noteFixture({ id, priority: 'HIGH' });
const normal = (id: string) => noteFixture({ id, priority: 'NORMAL' });
const done = (id: string) => noteFixture({ id, status: 'DONE', resolution: 'ok' });

describe('planMove', () => {
  const list = [high('h1'), high('h2'), normal('a'), normal('b'), normal('c'), done('d')];

  it('dentro do grupo: vizinho de cima e de baixo, sem prioridade', () => {
    const plan = planMove(list, 'c', { kind: 'card', id: 'a', place: 'before' });
    expect(plan?.request).toEqual({ beforeId: 'h2', afterId: 'a', priority: null });
    expect(plan?.next.map((n) => n.id)).toEqual(['h1', 'h2', 'c', 'a', 'b', 'd']);
  });

  it('soltar sobre um prioritário leva a prioridade junto', () => {
    const plan = planMove(list, 'b', { kind: 'card', id: 'h1', place: 'after' });
    expect(plan?.request).toEqual({ beforeId: 'h1', afterId: 'h2', priority: 'HIGH' });
    expect(plan?.next[1]).toMatchObject({ id: 'b', priority: 'HIGH' });
  });

  it('zona "Prioridade": topo do grupo, HIGH', () => {
    const plan = planMove(list, 'b', { kind: 'priority' });
    expect(plan?.request).toEqual({ beforeId: null, afterId: 'h1', priority: 'HIGH' });
  });

  it('prioritário solto no resto perde a prioridade', () => {
    const plan = planMove(list, 'h1', { kind: 'card', id: 'b', place: 'after' });
    expect(plan?.request).toEqual({ beforeId: 'b', afterId: 'c', priority: 'NORMAL' });
  });

  it('mesmo lugar, nota feita ou alvo feito: nada a fazer', () => {
    expect(planMove(list, 'b', { kind: 'card', id: 'a', place: 'after' })).toBeNull();
    expect(planMove(list, 'd', { kind: 'card', id: 'a', place: 'before' })).toBeNull();
    expect(planMove(list, 'a', { kind: 'card', id: 'd', place: 'before' })).toBeNull();
    expect(planMove(list, 'a', { kind: 'archive' })).toBeNull();
  });

  it('lista só com ele: priorizar manda só a prioridade', () => {
    const plan = planMove([normal('a')], 'a', { kind: 'priority' });
    expect(plan?.request).toEqual({ beforeId: null, afterId: null, priority: 'HIGH' });
  });
});
