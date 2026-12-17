import { describe, expect, it } from 'vitest';

import { planMove, planStep } from './note-move';
import { noteFixture } from './notes.testing';

const high = (id: string) => noteFixture({ id, priority: 'HIGH' });
const normal = (id: string) => noteFixture({ id, priority: 'NORMAL' });
const done = (id: string) => noteFixture({ id, status: 'DONE', resolution: 'ok' });

describe('planMove', () => {
  const list = [high('h1'), high('h2'), normal('a'), normal('b'), normal('c'), done('d')];

  it('dentro do grupo: vizinho de cima e de baixo, sem prioridade', () => {
    const plan = planMove(list, 'c', { kind: 'card', id: 'b', place: 'before' });
    expect(plan?.request).toEqual({ beforeId: 'a', afterId: 'b', priority: null });
    expect(plan?.next.map((n) => n.id)).toEqual(['h1', 'h2', 'a', 'c', 'b', 'd']);
  });

  it('topo do grupo NORMAL: o último prioritário de cima não é vizinho (posição de outro bloco)', () => {
    const plan = planMove(list, 'c', { kind: 'card', id: 'a', place: 'before' });
    expect(plan?.request).toEqual({ beforeId: null, afterId: 'a', priority: null });
    expect(plan?.next.map((n) => n.id)).toEqual(['h1', 'h2', 'c', 'a', 'b', 'd']);
  });

  it('fim das abertas: a primeira feita embaixo não é vizinha', () => {
    const plan = planMove(list, 'a', { kind: 'card', id: 'c', place: 'after' });
    expect(plan?.request).toEqual({ beforeId: 'c', afterId: null, priority: null });
    expect(plan?.next.map((n) => n.id)).toEqual(['h1', 'h2', 'b', 'c', 'a', 'd']);
  });

  it('fim do grupo Prioridade: a primeira NORMAL embaixo não é vizinha', () => {
    const plan = planMove(list, 'b', { kind: 'card', id: 'h2', place: 'after' });
    expect(plan?.request).toEqual({ beforeId: 'h2', afterId: null, priority: 'HIGH' });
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

describe('planStep', () => {
  const list = [high('h1'), high('h2'), normal('a'), normal('b'), done('d')];

  it('sobe e desce uma posição dentro do grupo, com vizinhos do mesmo bloco', () => {
    expect(planStep(list, 'b', 'up')?.request).toEqual({ beforeId: null, afterId: 'a', priority: null });
    expect(planStep(list, 'a', 'down')?.request).toEqual({ beforeId: 'b', afterId: null, priority: null });
    expect(planStep(list, 'h2', 'up')?.request).toEqual({ beforeId: null, afterId: 'h1', priority: null });
  });

  it('na ponta do grupo, ou nota feita: nada', () => {
    expect(planStep(list, 'a', 'up')).toBeNull();
    expect(planStep(list, 'h2', 'down')).toBeNull();
    expect(planStep(list, 'b', 'down')).toBeNull();
    expect(planStep(list, 'd', 'up')).toBeNull();
  });
});
