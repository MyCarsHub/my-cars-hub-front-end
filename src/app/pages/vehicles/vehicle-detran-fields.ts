import {
  CreateVehicleRequest,
  OwnerDocumentType,
  UpdateVehicleRequest,
} from '../../types/vehicle.types';

type OwnerFields = 'plateUf' | 'documentOwnerIsCompany' | 'ownerId' | 'ownerDocumentType';

/** O que o formulário do carro tem nos campos do Detran. `''` = vazio. */
export interface DetranFormFields {
  readonly plateUf: string;
  readonly documentOwnerIsCompany: boolean;
  readonly ownerId: string;
  /** Só tem valor quando a tela mostrou "Documento deste carro". */
  readonly ownerDocumentType: OwnerDocumentType | '';
}

/** O que o servidor tem gravado (edição). */
export interface StoredDetranFields {
  readonly plateUf: string;
  readonly documentOwnerIsCompany: boolean;
  readonly ownerId: string;
}

/** Cadastro: UF vazia e proprietário vazio ficam de fora (o carro salva com o chip). */
export function detranCreateFields(form: DetranFormFields): Pick<CreateVehicleRequest, OwnerFields> {
  return {
    ...(form.plateUf ? { plateUf: form.plateUf } : {}),
    documentOwnerIsCompany: form.documentOwnerIsCompany,
    ...(!form.documentOwnerIsCompany && form.ownerId ? { ownerId: form.ownerId } : {}),
    ...documentTypeField(form),
  };
}

/**
 * Edição, na convenção de chassi/RENAVAM: só vai o que mudou. A UF apagada vai como
 * `""` (limpa); o proprietário só vai quando foi TROCADO. Nenhum documento solto vai mais:
 * o avulso de antes fica gravado até alguém escolher um proprietário.
 */
export function detranUpdateFields(
  form: DetranFormFields,
  stored: StoredDetranFields,
): Pick<UpdateVehicleRequest, OwnerFields> {
  const isCompany = form.documentOwnerIsCompany;
  return {
    ...(form.plateUf !== stored.plateUf ? { plateUf: form.plateUf } : {}),
    ...(isCompany !== stored.documentOwnerIsCompany ? { documentOwnerIsCompany: isCompany } : {}),
    ...(!isCompany && form.ownerId && form.ownerId !== stored.ownerId ? { ownerId: form.ownerId } : {}),
    ...documentTypeField(form),
  };
}

function documentTypeField(form: DetranFormFields): { ownerDocumentType?: OwnerDocumentType } {
  return !form.documentOwnerIsCompany && form.ownerId && form.ownerDocumentType
    ? { ownerDocumentType: form.ownerDocumentType }
    : {};
}
