import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NoteLoadGate } from './note-load-gate';

describe('NoteLoadGate', () => {
  let first: ReturnType<typeof vi.fn<() => void>>;
  let more: ReturnType<typeof vi.fn<() => void>>;
  let gate: NoteLoadGate;

  beforeEach(() => {
    first = vi.fn<() => void>();
    more = vi.fn<() => void>();
    gate = new NoteLoadGate({ first: () => first(), more: () => more() });
  });

  it('só a resposta do pedido mais novo escreve a lista', () => {
    const old = gate.start(0) as number;
    const fresh = gate.start(0) as number;
    expect(gate.accept(old)).toBe(false);
    expect(gate.accept(fresh)).toBe(true);
  });

  it('mudança otimista no meio de um pedido: a resposta é descartada e a lista volta depois', () => {
    const ticket = gate.start(0) as number;
    gate.begin();
    expect(gate.accept(ticket)).toBe(false);
    expect(first).not.toHaveBeenCalled();
    gate.settle();
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('pedido durante uma mudança espera ela terminar; duas mudanças, um pedido só', () => {
    gate.begin();
    gate.begin();
    expect(gate.start(0)).toBeNull();
    gate.settle();
    expect(first).not.toHaveBeenCalled();
    gate.settle();
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('mudança sem pedido em voo não recarrega nada', () => {
    gate.begin();
    gate.settle();
    expect(first).not.toHaveBeenCalled();
    expect(more).not.toHaveBeenCalled();
  });

  it('"Carregar mais" durante uma mudança não se perde: sai quando ela termina', () => {
    gate.begin();
    expect(gate.start(1)).toBeNull();
    gate.settle();
    expect(more).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('"Carregar mais" espera a lista inteira em voo, sem descartá-la', () => {
    const ticket = gate.start(0) as number;
    expect(gate.start(1)).toBeNull();
    expect(gate.accept(ticket)).toBe(true);
    expect(more).not.toHaveBeenCalled();
    gate.landed();
    expect(more).toHaveBeenCalledTimes(1);
  });

  it('mudança com a lista e o "Carregar mais" esperando: primeiro a lista, depois a página', () => {
    // Como a tela: o `first` pede a página 0 de novo na mesma hora.
    let ticket: number | null = null;
    first.mockImplementation(() => {
      ticket = gate.start(0, true);
    });
    gate.start(0);
    gate.begin();
    expect(gate.start(1)).toBeNull();
    gate.settle();
    expect(first).toHaveBeenCalledTimes(1);
    expect(more).not.toHaveBeenCalled();
    expect(gate.accept(ticket as unknown as number)).toBe(true);
    gate.landed();
    expect(more).toHaveBeenCalledTimes(1);
  });

  it('filtro novo descarta o "Carregar mais" que esperava pela lista antiga', () => {
    gate.start(0);
    gate.start(1);
    const fresh = gate.start(0) as number;
    gate.accept(fresh);
    gate.landed();
    expect(more).not.toHaveBeenCalled();
  });

  it('filtro novo durante uma mudança descarta o "Carregar mais" em espera', () => {
    let ticket: number | null = null;
    first.mockImplementation(() => {
      ticket = gate.start(0, true);
    });
    gate.begin();
    expect(gate.start(1)).toBeNull();
    // O filtro muda com a mudança ainda em voo: lista inteira nova, sem `keepMore`.
    expect(gate.start(0)).toBeNull();
    gate.settle();
    expect(first).toHaveBeenCalledTimes(1);
    gate.accept(ticket as unknown as number);
    gate.landed();
    expect(more).not.toHaveBeenCalled();
  });
});
