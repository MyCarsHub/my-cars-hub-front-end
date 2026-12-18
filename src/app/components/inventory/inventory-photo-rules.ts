import {
  formatDocumentSize,
  isAllowedPhotoFile,
} from '../documents/document-file-rules';
import { ImageCompressionService } from '../../services/image-compression.service';

/** Teto da foto do item, medido DEPOIS de comprimir (foto de câmera grande entra, reduz e sobe). */
export const INVENTORY_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const INVENTORY_PHOTO_MAX_LABEL = '8 MB';

export const INVENTORY_PHOTO_BAD_TYPE =
  'A foto precisa ser JPG, PNG ou WebP. Foto HEIC do iPhone: tire de novo em "Mais compatível" ou exporte como JPG.';

export type PreparedInventoryPhoto = { file: File; error: null } | { file: null; error: string };

/**
 * Mesma regra da foto do veículo (`vehicle-photo-field`): tipo pela allowlist, compressão e, só
 * então, o teto. Recusar aqui poupa os dados móveis de quem escolheu o arquivo no celular.
 */
export async function prepareInventoryPhoto(
  file: File,
  compression: ImageCompressionService,
): Promise<PreparedInventoryPhoto> {
  if (!isAllowedPhotoFile(file)) return { file: null, error: INVENTORY_PHOTO_BAD_TYPE };
  // Nunca lança: sem conseguir decodificar devolve o original, e o teto abaixo decide.
  const prepared = await compression.compress(file);
  if (prepared.size > INVENTORY_PHOTO_MAX_BYTES) {
    return {
      file: null,
      error:
        `A foto tem ${formatDocumentSize(prepared.size)} e o limite é ${INVENTORY_PHOTO_MAX_LABEL}. ` +
        'Escolha uma foto com menos resolução.',
    };
  }
  return { file: prepared, error: null };
}

/** Limite do backend (`VehicleInventoryPhotoService.MAX_PHOTOS_PER_ITEM`). */
export const INVENTORY_MAX_PHOTOS = 5;

export interface InventoryPhotoAdd {
  itemId: string;
  file: File;
}

export interface InventoryPhotoRemove {
  itemId: string;
  photoId: string;
}
