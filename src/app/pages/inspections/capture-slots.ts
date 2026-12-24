import type { AbstractControl, ValidationErrors } from '@angular/forms';

import { INSPECTION_ODOMETER_MAX_KM, InspectionStatus, PhotoCaptureMeta } from '../../types/inspection.types';
import { parsePtBrNumber } from '../../utils/ptbr-number';

/** Um quadro do roteiro na tela de captura. */
export interface AngleSlot {
  readonly angle: string;
  readonly label: string;
  readonly done: boolean;
  /** `objectURL` da foto que acabou de ser tirada — feedback imediato, antes do servidor. */
  readonly previewUrl: string | null;
  /** URL assinada vinda de `GET /inspections/{id}/photos`; curta e reassinada a cada carga. */
  readonly signedUrl: string | null;
  /** `true` so no quadro cuja foto esta subindo AGORA — o envio e um por vez. */
  readonly uploading: boolean;
  /** Em que passo esta a foto deste quadro; `null` = parada. */
  readonly phase: 'compressing' | 'uploading' | null;
  /** Por que a foto deste quadro nao subiu; `null` = nao falhou. */
  readonly failure: string | null;
  /** `true` quando reenviar o MESMO arquivo adianta (falha de rede, nao de tamanho). */
  readonly canRetry: boolean;
  /** Foto OPCIONAL (moto: banco, bau): aparece marcada e nunca segura o envio. */
  readonly optional: boolean;
}

/** Uma foto que nao subiu, guardada por angulo para reenviar sem refotografar. */
export interface FailedUpload {
  readonly file: File;
  readonly message: string;
  readonly retryable: boolean;
  /** Hora e local DO DISPARO: o reenvio manda os mesmos, nunca os da hora do reenvio. */
  readonly meta: PhotoCaptureMeta;
}

/**
 * O hodometro e TEXTO ate o envio: o campo aceita `82109` e `82.109` (a gramatica pt-BR do
 * app). Inteiro, de 1 ate o teto do servidor. Cada recusa tem a sua frase — "invalido" nao
 * diz a quem esta de pe na rua o que corrigir.
 */
export function odometerValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (raw === '') return { required: true };
  const parsed = parsePtBrNumber(raw, 0);
  if (parsed.scaled === null) return { pattern: true };
  if (parsed.scaled < 1) return { min: { min: 1 } };
  if (parsed.scaled > INSPECTION_ODOMETER_MAX_KM) return { max: { max: INSPECTION_ODOMETER_MAX_KM } };
  return null;
}

export const STATUS_TITLES: Readonly<Record<InspectionStatus, string>> = {
  PENDING: 'Fazer vistoria',
  SUBMITTED: 'Vistoria enviada',
  APPROVED: 'Vistoria aprovada',
  REJECTED: 'Vistoria recusada',
};
