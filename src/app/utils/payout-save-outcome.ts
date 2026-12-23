import { HttpErrorResponse } from '@angular/common/http';

import { parseApiError } from '../services/api-error';

/**
 * O que fazer depois de um salvar que falhou, para a folha oferecer uma saída só:
 * - `stale`: o repasse ou o carro mudou enquanto a folha estava aberta; repetir dá o mesmo não.
 * - `refused`: o back recusou esta escolha; só outra escolha resolve.
 * - `retry`: falha de rede ou do servidor; tentar de novo pode dar certo.
 */
export type SaveOutcome = 'stale' | 'refused' | 'retry';

export function saveOutcome(err: unknown): SaveOutcome {
  if (!(err instanceof HttpErrorResponse)) return 'retry';
  if (err.status === 404) return 'stale';
  if (err.status !== 400 && err.status !== 409) return 'retry';
  const { fieldErrors } = parseApiError(err);
  // `period` no 400: o dia que abriu a folha não começa mais um período (as datas mudaram).
  return 'period' in fieldErrors || 'vehicleId' in fieldErrors ? 'stale' : 'refused';
}
