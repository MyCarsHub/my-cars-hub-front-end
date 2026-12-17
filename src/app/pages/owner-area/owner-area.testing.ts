import { Subject } from 'rxjs';

import { OwnerCar, OwnerFine, OwnerPayoutMonth, OwnerProfile } from '../../types/owner-area.types';

/**
 * `OwnerAreaService` falso para as specs das abas: cada chamada devolve um `Subject` que a spec
 * resolve ou derruba na hora que quiser, então dá para medir erro, nova tentativa e cancelamento.
 */
export function fakeOwnerArea() {
  const calls = {
    profile: [] as Subject<OwnerProfile>[],
    vehicles: [] as Subject<OwnerCar[]>[],
    fines: [] as Subject<OwnerFine[]>[],
    payouts: [] as { month: string | undefined; subject: Subject<OwnerPayoutMonth> }[],
  };
  const track = <T>(list: Subject<T>[]) => {
    const s = new Subject<T>();
    list.push(s);
    return s.asObservable();
  };
  const api = {
    profile: () => track(calls.profile),
    vehicles: () => track(calls.vehicles),
    fines: () => track(calls.fines),
    payouts: (month?: string) => {
      const subject = new Subject<OwnerPayoutMonth>();
      calls.payouts.push({ month, subject });
      return subject.asObservable();
    },
  };
  return { api, calls };
}

/** Resolve e fecha o Subject, como faz o HttpClient. */
export function resolve<T>(s: Subject<T>, value: T): void {
  s.next(value);
  s.complete();
}

export function fine(over: Partial<OwnerFine> = {}): OwnerFine {
  return {
    id: 'f1',
    plate: 'ABC1D23',
    description: 'Excesso de velocidade',
    infractionDate: '2026-11-10',
    dueDate: null,
    amountCents: 13016,
    status: 'PENDING',
    whoPays: 'OWNER',
    driver: null,
    ...over,
  };
}

export function car(over: Partial<OwnerCar> = {}): OwnerCar {
  return {
    id: 'c1',
    plate: 'ABC1D23',
    title: 'Fiat Mobi',
    status: 'AVAILABLE',
    rental: null,
    ...over,
  };
}

export function payoutMonth(over: Partial<OwnerPayoutMonth> = {}): OwnerPayoutMonth {
  return {
    month: '2026-11',
    status: 'PENDING',
    totalCents: 0,
    paidAt: null,
    cars: [],
    periods: [],
    ...over,
  };
}

/** `ApiErrorService` falso: conta quantos erros a tela assumiu (sem toast genérico). */
export function apiErrorsStub() {
  const claimed: unknown[] = [];
  return { claimed, claim: (e: unknown) => claimed.push(e), messageFor: () => 'erro' };
}
