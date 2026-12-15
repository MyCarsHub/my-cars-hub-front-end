import type { FineLookupBatchCar } from '../../../services/fine-lookup-batch-runner.service';
import { brlFromCents } from '../../../utils/fine-display';

/** O carro escolhido na folha de seleção: o lote leva placa, modelo e a última conferência. */
export interface PickedCar extends FineLookupBatchCar {
  /** `yyyy-MM-dd` da última conferência; `null` = nunca conferido (vem primeiro). */
  readonly lastRunDate: string | null;
}

/**
 * Estados da confirmação (canvas "Buscar agora em lote (15/12)", prancha 40):
 * `ok` cabe; `over` cabem só alguns; `zero` sobra dinheiro mas nenhum carro cabe; `hit` o
 * limite acabou; `admin` "Ver como" do admin, pago pela plataforma.
 */
export type BatchConfirmMode = 'ok' | 'over' | 'zero' | 'hit' | 'admin' | 'platform';

export interface BatchConfirmInput {
  readonly count: number;
  readonly priceCents: number;
  readonly spentCents: number;
  readonly capCents: number;
  readonly isOwner: boolean;
  readonly platformPaid: boolean;
  /** O `fits` do 400 do servidor: vence a conta do cliente. */
  readonly serverFits: number | null;
  /** "Ver como" do admin: o 400 de limite da plataforma (do mês ou da sessão de suporte). */
  readonly platformLimit?: PlatformLimit | null;
}

export interface PlatformLimit {
  readonly scope: 'month' | 'session';
  readonly fits: number;
}

export interface BatchConfirm {
  readonly mode: BatchConfirmMode;
  readonly title: string;
  readonly total: string;
  readonly line: string;
  /** Quantos carros o "Buscar" leva (em `over`, só os que cabem). */
  readonly runCount: number;
  readonly runLabel: string;
  /** "Aumentar o limite" como link (zero) ou botão (hit): só o dono. */
  readonly raiseLink: boolean;
  readonly raiseButton: boolean;
  /** "Buscar" aparece (desligado em `zero`). */
  readonly showRun: boolean;
  readonly runDisabled: boolean;
}

export function carsLabel(n: number): string {
  return n === 1 ? '1 carro' : `${n} carros`;
}

export function batchConfirm(i: BatchConfirmInput): BatchConfirm {
  const n = i.count;
  const total = brlFromCents(n * i.priceCents);
  const title = `Buscar multas de ${carsLabel(n)}?`;
  const left = Math.max(0, i.capCents - i.spentCents);
  const clientFits = i.priceCents > 0 ? Math.floor(left / i.priceCents) : n;
  const fits = i.serverFits ?? clientFits;

  const platform = i.platformPaid ? (i.platformLimit ?? null) : null;
  if (platform) return platformConfirm(n, title, total, platform);

  let mode: BatchConfirmMode;
  if (i.platformPaid) mode = 'admin';
  else if (i.serverFits === null && i.spentCents >= i.capCents) mode = 'hit';
  else if (fits >= n) mode = 'ok';
  else if (fits > 0) mode = 'over';
  else mode = 'zero';

  const line = lineFor(mode, {
    n,
    fits,
    left,
    price: i.priceCents,
    cap: i.capCents,
    owner: i.isOwner,
  });
  const runCount = mode === 'over' ? fits : n;
  return {
    mode,
    title,
    total,
    line,
    runCount,
    runLabel: mode === 'over' ? `Buscar só ${fits}` : 'Buscar',
    raiseLink: mode === 'zero' && i.isOwner,
    raiseButton: mode === 'hit' && i.isOwner,
    showRun: mode !== 'hit',
    runDisabled: mode === 'zero',
  };
}

/** O admin bateu no limite da plataforma: a mesma linha única, e "Buscar só N" se ainda cabe. */
function platformConfirm(n: number, title: string, total: string, p: PlatformLimit): BatchConfirm {
  const fits = Math.min(p.fits, n);
  return {
    mode: 'platform',
    title,
    total,
    line:
      p.scope === 'month'
        ? 'A plataforma atingiu o limite de buscas do mês'
        : 'Limite desta sessão de suporte',
    runCount: fits,
    runLabel: fits > 0 && fits < n ? `Buscar só ${fits}` : 'Buscar',
    raiseLink: false,
    raiseButton: false,
    showRun: true,
    runDisabled: fits === 0,
  };
}

function lineFor(
  mode: BatchConfirmMode,
  v: { n: number; fits: number; left: number; price: number; cap: number; owner: boolean },
): string {
  switch (mode) {
    case 'admin':
    case 'platform': // a linha do limite da plataforma vem de `platformConfirm`
      return 'Pago pela plataforma · não usa o limite da locadora';
    case 'ok':
      return `Sobra ${brlFromCents(Math.max(0, v.left - v.n * v.price))} do seu limite este mês`;
    case 'over':
      return `O limite deste mês só cobre ${v.fits} destes ${v.n} carros`;
    case 'zero':
      return `Sobra ${brlFromCents(v.left)} do limite: não cabe nenhuma busca`;
    case 'hit':
      return v.owner
        ? `Você já usou os ${brlFromCents(v.cap)} do limite deste mês`
        : 'O limite deste mês acabou. Só o dono pode aumentar';
  }
}

/**
 * "Buscar só N": os N carros há mais tempo sem conferência primeiro (nunca conferido antes de
 * todos); empate fica na ordem da escolha.
 */
export function oldestFirst(cars: readonly PickedCar[], count: number): PickedCar[] {
  return cars
    .map((car, index) => ({ car, index }))
    .sort((a, b) => {
      const da = a.car.lastRunDate;
      const db = b.car.lastRunDate;
      if (da !== db) {
        if (da === null) return -1;
        if (db === null) return 1;
        return da < db ? -1 : 1;
      }
      return a.index - b.index;
    })
    .slice(0, Math.max(0, count))
    .map((x) => x.car);
}

/** "2 multas novas" / "1 multa nova" / "Nenhuma multa nova". */
export function foundText(n: number): string {
  if (n <= 0) return 'Nenhuma multa nova';
  return n === 1 ? '1 multa nova' : `${n} multas novas`;
}
