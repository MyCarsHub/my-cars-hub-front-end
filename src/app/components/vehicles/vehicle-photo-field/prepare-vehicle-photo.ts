import {
  MAX_PHOTO_BYTES,
  MAX_PHOTO_LABEL,
  formatDocumentSize,
  isAllowedPhotoFile,
} from '../../documents/document-file-rules';

/**
 * O preparo da foto do veículo, ÚNICO para quem a escolhe: o campo do formulário
 * (`app-vehicle-photo-field`) e o herói do detalhe. Duas cópias divergiriam no primeiro
 * ajuste de formato, de teto ou de frase.
 */
export type PreparedVehiclePhoto =
  { readonly ok: true; readonly file: File } | { readonly ok: false; readonly error: string };

/** Formato recusado ANTES de comprimir: o servidor só aceita estas imagens no PHOTO. */
export function vehiclePhotoFormatError(file: File): string | null {
  return isAllowedPhotoFile(file)
    ? null
    : 'A foto precisa ser JPG, PNG ou WebP. Foto HEIC do iPhone: ' +
        'tire de novo em "Mais compatível" ou exporte como JPG.';
}

/**
 * Mede o arquivo JÁ comprimido: a compressão nunca lança (sem decodificar, devolve o original),
 * e é o teto `MAX_PHOTO_BYTES` que decide. Síncrono de propósito: quem chama faz o único
 * `await` (o da compressão), e o estado de "preparando" sai no mesmo passo.
 */
export function checkVehiclePhotoSize(prepared: File): PreparedVehiclePhoto {
  if (prepared.size > MAX_PHOTO_BYTES) {
    return {
      ok: false,
      error:
        `A foto tem ${formatDocumentSize(prepared.size)} e o limite é ${MAX_PHOTO_LABEL}. ` +
        'Escolha uma foto com menos resolução.',
    };
  }
  return { ok: true, file: prepared };
}
