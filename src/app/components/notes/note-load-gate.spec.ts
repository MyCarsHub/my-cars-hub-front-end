import { describe, expect, it, vi } from 'vitest';

import { NoteLoadGate } from './note-load-gate';

describe('NoteLoadGate', () => {
  it('só a resposta do pedido mais novo escreve a lista', () => {
    const gate = new NoteLoadGate(vi.fn());
    const old = gate.start() as number;
    const fresh = gate.start() as number;
    expect(gate.accept(old)).toBe(false);
    expect(gate.accept(fresh)).toBe(true);
  });

  it('mudança otimista no meio de um pedido: a resposta é descartada e a lista volta depois', () => {
    const reload = vi.fn();
    const gate = new NoteLoadGate(reload);
    const ticket = gate.start() as number;
    gate.begin();
    expect(gate.accept(ticket)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    gate.settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('pedido durante uma mudança espera ela terminar; duas mudanças, um pedido só', () => {
    const reload = vi.fn();
    const gate = new NoteLoadGate(reload);
    gate.begin();
    gate.begin();
    expect(gate.start()).toBeNull();
    gate.settle();
    expect(reload).not.toHaveBeenCalled();
    gate.settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('mudança sem pedido em voo não recarrega nada', () => {
    const reload = vi.fn();
    const gate = new NoteLoadGate(reload);
    gate.begin();
    gate.settle();
    expect(reload).not.toHaveBeenCalled();
  });
});
