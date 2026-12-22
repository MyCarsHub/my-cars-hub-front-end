import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Spring } from './spring';

/** `matchMedia` falso: o JSDOM não tem um, e o teste precisa ditar o "reduzir movimento". */
function reducedMotion(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches }) });
}

describe('Spring', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    reducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('para exatamente no alvo, sem passar dele, e avisa uma vez', () => {
    const seen: number[] = [];
    const onRest = vi.fn();
    const spring = new Spring(0, (v) => seen.push(v));
    spring.to(300, { onRest });
    expect(spring.value).toBe(0);
    vi.advanceTimersByTime(2000);

    expect(spring.value).toBe(300);
    expect(spring.velocity).toBe(0);
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.at(-1)).toBe(300);
    expect(Math.max(...seen)).toBeLessThanOrEqual(300);
    expect(onRest).toHaveBeenCalledTimes(1);

    const frames = seen.length;
    vi.advanceTimersByTime(1000);
    expect(seen.length).toBe(frames);
  });

  it('com amortecimento abaixo de 1, passa do alvo e volta', () => {
    const seen: number[] = [];
    const spring = new Spring(0, (v) => seen.push(v));
    spring.to(100, { damping: 0.5 });
    vi.advanceTimersByTime(3000);
    expect(Math.max(...seen)).toBeGreaterThan(105);
    expect(spring.value).toBe(100);
  });

  it('interrompida no meio, guarda a velocidade e esquece o onRest antigo', () => {
    const first = vi.fn();
    const seen: number[] = [];
    const spring = new Spring(0, (v) => seen.push(v));
    spring.to(300, { onRest: first });
    vi.advanceTimersByTime(80);
    const { value, velocity } = spring;
    expect(velocity).toBeGreaterThan(0);

    spring.to(0);
    expect(spring.value).toBe(value);
    expect(spring.velocity).toBe(velocity);

    seen.length = 0;
    vi.advanceTimersByTime(17);
    // Ainda sobe: a volta parte da velocidade que tinha, não de zero.
    expect(seen[0]).toBeGreaterThan(value);

    vi.advanceTimersByTime(2000);
    expect(spring.value).toBe(0);
    expect(first).not.toHaveBeenCalled();
  });

  it('solta com a velocidade do dedo', () => {
    const spring = new Spring(0, () => undefined);
    spring.to(0, { velocity: 900 });
    vi.advanceTimersByTime(50);
    expect(spring.value).toBeGreaterThan(5);
    vi.advanceTimersByTime(2000);
    expect(spring.value).toBe(0);
  });

  it('jump e stop interrompem sem chamar onRest', () => {
    const onRest = vi.fn();
    const update = vi.fn();
    const spring = new Spring(0, update);
    spring.to(300, { onRest });
    vi.advanceTimersByTime(50);
    spring.jump(120);
    expect(spring.value).toBe(120);
    expect(update).toHaveBeenLastCalledWith(120);

    spring.to(300, { onRest });
    vi.advanceTimersByTime(50);
    spring.stop();
    const frozen = spring.value;
    update.mockClear();
    vi.advanceTimersByTime(1000);
    expect(spring.value).toBe(frozen);
    expect(update).not.toHaveBeenCalled();
    expect(onRest).not.toHaveBeenCalled();
  });

  it('uma mola que para a outra no mesmo quadro não a deixa andar mais', () => {
    const update = vi.fn();
    const backdrop = new Spring(0, update);
    const sheet = new Spring(0, () => backdrop.stop());
    sheet.to(100);
    backdrop.to(1);
    vi.advanceTimersByTime(17);
    expect(update).not.toHaveBeenCalled();
  });

  it('movimento reduzido: pula para o alvo e avisa na hora', () => {
    reducedMotion(true);
    const update = vi.fn();
    const onRest = vi.fn();
    const spring = new Spring(0, update);
    spring.to(300, { onRest });
    expect(spring.value).toBe(300);
    expect(update.mock.calls).toEqual([[300]]);
    expect(onRest).toHaveBeenCalledTimes(1);
  });

  it('sem `window` (servidor): pula para o alvo e não quebra', () => {
    vi.stubGlobal('window', undefined);
    const onRest = vi.fn();
    const spring = new Spring(0, () => undefined);
    expect(() => spring.to(300, { onRest })).not.toThrow();
    expect(spring.value).toBe(300);
    expect(onRest).toHaveBeenCalledTimes(1);
  });
});
