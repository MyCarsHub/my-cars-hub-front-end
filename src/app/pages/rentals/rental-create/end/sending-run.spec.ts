import { describe, expect, it } from 'vitest';

import { SendingRun } from './sending-run';

const FRAME = 16;

/** Anda `ms`, quadro a quadro, e devolve o maior número que apareceu. */
function play(run: SendingRun, ms: number, answered: boolean): number {
  let top = 0;
  for (let t = 0; t < ms; t += FRAME) {
    run.advance(FRAME, answered);
    top = Math.max(top, run.percent);
  }
  return top;
}

/** Quanto falta, com a resposta já dada, até poder mostrar o resultado. */
function untilOver(run: SendingRun, answeredAt = 0): number {
  let t = 0;
  while (!run.over && t < 60_000) {
    run.advance(FRAME, t >= answeredAt);
    t += FRAME;
  }
  return t;
}

describe('SendingRun', () => {
  it.each([1, 2, 3])('com %s passos, nunca chega a 100 nem fecha o último sem a resposta', (steps) => {
    const run = new SendingRun(steps);
    expect(play(run, 60_000, false)).toBeLessThanOrEqual(92);
    expect(run.percent).toBeGreaterThanOrEqual(88);
    expect(run.finished).toBe(steps - 1);
    expect(run.waiting).toBe(true);
    expect(run.over).toBe(false);
  });

  it.each([1, 2, 3])('com %s passos e o servidor rápido, tudo cabe em 2,5 s', (steps) => {
    expect(untilOver(new SendingRun(steps))).toBeLessThanOrEqual(2500);
    expect(untilOver(new SendingRun(steps), 400)).toBeLessThanOrEqual(2500);
  });

  it('a resposta tardia fecha em menos de 1 s, com os três passos certos', () => {
    const run = new SendingRun(3);
    play(run, 12_000, false);
    const rest = untilOver(run);
    expect(rest).toBeGreaterThan(400);
    expect(rest).toBeLessThan(1000);
    expect(run.percent).toBe(100);
    expect(run.finished).toBe(3);
  });

  it.each([0, 400, 1500, 1800, 3000])('o número nunca volta (resposta aos %s ms)', (answeredAt) => {
    const run = new SendingRun(3);
    let last = 0;
    for (let t = 0; t < 6000; t += FRAME) {
      run.advance(FRAME, t >= answeredAt);
      expect(run.exact).toBeGreaterThanOrEqual(last);
      last = run.exact;
    }
    expect(last).toBe(100);
  });

  it('os passos fecham um por vez, nos marcos do desenho', () => {
    const run = new SendingRun(3);
    const closed: number[] = [];
    for (let t = 0; t < 4000; t += FRAME) {
      const before = run.finished;
      run.advance(FRAME, true);
      if (run.finished > before) closed.push(run.percent);
    }
    expect(closed).toEqual([30, 64, 100]);
  });

  it('pular só vale com a resposta', () => {
    const run = new SendingRun(3);
    run.skip(false);
    expect(run.over).toBe(false);
    run.skip(true);
    expect(run.over).toBe(true);
    expect(run.percent).toBe(100);
    expect(run.finished).toBe(3);
  });
});
