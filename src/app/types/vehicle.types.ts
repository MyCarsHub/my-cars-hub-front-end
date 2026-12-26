import type { OpenRental } from './driver.types';

export type VehicleType = 'CAR' | 'MOTORCYCLE';
export type FinancingStatus = 'ACTIVE' | 'PAID_OFF';
export type IpvaStatus = 'PAID' | 'PENDING' | 'OVERDUE';
/** `SINISTRO`: carro fora da frota por fogo, roubo ou batida; só sai pela troca manual de status. */
export type VehicleStatus = 'AVAILABLE' | 'RENTED' | 'MAINTENANCE' | 'INACTIVE' | 'SINISTRO';
/** V31: combustível do veículo. Nullable — legado pode não ter valor. */
export type VehicleFuel =
  | 'GASOLINA'
  | 'ETANOL'
  | 'DIESEL'
  | 'FLEX'
  | 'GNV'
  | 'ELETRICO'
  | 'HIBRIDO';

export const VEHICLE_FUEL_OPTIONS: ReadonlyArray<{ value: VehicleFuel; label: string }> = [
  { value: 'GASOLINA', label: 'Gasolina' },
  { value: 'ETANOL', label: 'Etanol' },
  { value: 'DIESEL', label: 'Diesel' },
  { value: 'FLEX', label: 'Flex' },
  { value: 'GNV', label: 'GNV' },
  { value: 'ELETRICO', label: 'Elétrico' },
  { value: 'HIBRIDO', label: 'Híbrido' },
];

/** FEAT-0695 (V212): câmbio do veículo. Nullable — veículo antigo lê `null` até ser editado. */
export type VehicleTransmission = 'MANUAL' | 'AUTOMATIC' | 'CVT' | 'AUTOMATED';

export const VEHICLE_TRANSMISSION_OPTIONS: ReadonlyArray<{
  value: VehicleTransmission;
  label: string;
}> = [
  { value: 'MANUAL', label: 'Manual' },
  { value: 'AUTOMATIC', label: 'Automático' },
  { value: 'CVT', label: 'CVT' },
  { value: 'AUTOMATED', label: 'Automatizado' },
];

/**
 * FEAT-0085: o retrato FIPE do veículo, SOMENTE LEITURA. O valor vem do servidor
 * (`POST /v1/vehicles/{id}/fipe`), nunca de digitação: preço de mercado digitado não é FIPE.
 * `price` em centavos; `null` com `checkedAt` = consultado e a tabela não tem este carro.
 */
export interface VehicleFipe {
  code: string | null;
  price: number | null;
  referenceMonth: string | null;
  checkedAt: string;
}

/** Coordenadas do catálogo FIPE para a primeira consulta; depois o servidor reusa as gravadas. */
export interface RefreshFipeRequest {
  brandCode: string;
  modelCode: string;
  yearCode: string;
}

import { IPVA_STATUS_OPTIONS as _IPVA_STATUS_OPTIONS } from '../utils/status-maps';

/**
 * @deprecated Import `IPVA_STATUS_OPTIONS` from `utils/status-maps.ts` instead.
 */
export const IPVA_STATUS_OPTIONS = _IPVA_STATUS_OPTIONS;

export const VEHICLE_TYPE_OPTIONS = [
  { value: 'CAR', label: 'Carro' },
  { value: 'MOTORCYCLE', label: 'Moto' },
] as const;

export const VEHICLE_SORT_OPTIONS = [
  { value: 'plate_asc', label: 'Placa (A→Z)' },
  { value: 'plate_desc', label: 'Placa (Z→A)' },
  { value: 'licensing_expiration_asc', label: 'Licenciamento (mais próximo)' },
  { value: 'licensing_expiration_desc', label: 'Licenciamento (mais distante)' },
  { value: 'created_desc', label: 'Cadastro (mais recente)' },
  { value: 'created_asc', label: 'Cadastro (mais antigo)' },
] as const;

export interface VehicleListItem {
  id: string;
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearModel: number;
  licensingExpiration: string | null;
  status: VehicleStatus;
  createdDate: string;
  /** FEAT-0774: a cor do cadastro, texto livre. Ausente em back anterior: o desenho sai branco. */
  color?: string | null;
  /** FIX-0263/0264: o backend deriva na própria query da listagem — nunca null. */
  sold: boolean;
  ipvaStatus?: IpvaStatus | null;
  ipvaExpired?: boolean;
  /**
   * URL ASSINADA da miniatura do card (só vem quando a lista pede
   * `includePhoto`). Foto do veículo; senão a frente da última vistoria
   * aprovada; `null` = sem foto, o card mostra o placeholder. Reassinada a cada
   * carga: nunca use como chave de `@for`.
   */
  photoUrl?: string | null;
  /** De onde a miniatura veio. `null` quando não há foto. */
  photoSource?: VehiclePhotoSource | null;
  /** "Bloquear sempre" (dono, 21/11): o aluguel RESERVED/ACTIVE que prende o carro; `null` = livre. */
  openRental?: OpenRental | null;
  /**
   * Detran passo 1: falta RENAVAM, UF ou (documento em nome de terceiro) o documento do
   * dono. Acende o chip "Falta dado para consultar". Opcional para a janela de deploy em
   * que o front novo fala com um back anterior ao campo.
   */
  missingDetranData?: boolean;
}

/** Espelha `VehicleListItemDto.PHOTO_SOURCE_*`. */
export type VehiclePhotoSource = 'VEHICLE' | 'INSPECTION';

export interface Financing {
  id: string;
  vehicleId: string;
  contractDate: string;
  purchasePrice: number;
  downPayment: number | null;
  totalFinanced: number | null;
  installments: number | null;
  installmentAmount: number | null;
  status: FinancingStatus;
  paidOffDate: string | null;
  createdDate: string;
  modifyDate: string | null;
}

/**
 * Venda de um veículo (FEAT-0072, STORY-VEHICLE-SALE) — espelha o
 * `VehicleSaleDto` do backend.
 *
 * OS NOMES SÃO O CONTRATO: o backend não tem `PropertyNamingStrategy` nem
 * `@JsonAlias`, então `saleDate`/`saleValueCents` não podem virar
 * `soldAt`/`amount` "porque lê melhor" — a serialização é por nome exato e o
 * POST voltaria 400 (ou, pior no GET, campos `undefined` renderizados).
 */
export interface VehicleSale {
  id: string;
  buyerName: string;
  /** `yyyy-MM-dd` (LocalDate). */
  saleDate: string;
  /** CENTAVOS (Long `*_cents`), como `purchasePrice`/`ipvaAmount`. */
  saleValueCents: number;
  /** `LocalDateTime` do registro da venda — quando foi lançada, não quando ocorreu. */
  createdDate: string;
}

/** Corpo do `POST /v1/vehicles/{id}/sale` — espelha `SellVehicleRequestDto`. */
export interface CreateVehicleSaleRequest {
  /** `@NotBlank @Size(max=180)`. */
  buyerName: string;
  /** `@NotNull @PastOrPresent`, `yyyy-MM-dd`. */
  saleDate: string;
  /** `@NotNull @Min(0)`, CENTAVOS. Nunca reais. */
  saleValueCents: number;
}

export interface Vehicle {
  id: string;
  companyId: string;
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearManufacture: number;
  yearModel: number;
  chassis: string | null;
  hodometer: number;
  licensingExpiration: string | null;
  renavam: string | null;
  color: string | null;
  purchaseDate: string | null;
  /**
   * Valor total pago pelo veículo, em CENTAVOS (V71, STORY-VEHICLE-ACQUISITION-COST).
   * É o custo de aquisição do VEÍCULO — não confundir com `Financing.purchasePrice`,
   * que é o preço do contrato de financiamento. A Gerência prefere este campo e
   * cai no financiamento quando ele é nulo (regra do backend; o FE só exibe).
   * Nulo = não informado; AUSENTE = o acesso da pessoa não mostra os gastos.
   */
  purchasePrice: number | null;
  ipvaAmount: number | null;
  ipvaDueDate: string | null;
  ipvaStatus: IpvaStatus | null;
  ipvaExpired: boolean;
  status: VehicleStatus;
  fuel: VehicleFuel | null;
  /** FEAT-0695 — câmbio; `null` = não informado. */
  transmission?: VehicleTransmission | null;
  /** FEAT-0085 — retrato FIPE; `null` = nunca consultado. */
  fipe?: VehicleFipe | null;
  activeFinancing: Financing | null;
  /**
   * Venda anexada (FEAT-0072). `null` enquanto o veículo é da frota; preenchida
   * quando foi vendido — e é ELA, não o `status`, que decide se a tela entra em
   * somente-leitura: o veículo vendido sai da operação por inteiro.
   */
  sale: VehicleSale | null;
  /**
   * URL ASSINADA da foto, pela mesma regra da lista: o anexo PHOTO, senão a
   * frente da última vistoria aprovada. Só vem em `getOne(id, { includePhoto: true })`.
   * Quem omite recebe `null`, e as respostas de venda e de status também: aqui
   * `null` NÃO quer dizer que o veículo não tem foto.
   */
  photoUrl?: string | null;
  /** De onde a foto veio. `null` quando não há URL. */
  photoSource?: VehiclePhotoSource | null;
  createdDate: string;
  modifyDate: string | null;
  /** Detran passo 1 — UF do emplacamento (sigla maiúscula) ou `null`. */
  plateUf?: string | null;
  /** `true` = documento do carro em nome da própria locadora ("Da minha empresa"). */
  documentOwnerIsCompany?: boolean;
  ownerDocumentType?: OwnerDocumentType | null;
  /**
   * Documento do dono, SEMPRE mascarado (ex.: `***.***.**X-25`). O valor inteiro nunca
   * sai da API — e por isso o formulário nunca o reenvia (o back responde 400).
   */
  ownerDocumentMasked?: string | null;
  /** V188 — proprietário cadastrado (Proprietários); `null` = sem proprietário cadastrado. */
  ownerId?: string | null;
  missingDetranData?: boolean;
}

/**
 * Resposta 200 de `GET /v1/vehicles/plate-lookup` (contrato congelado
 * FEAT-0081). `fuel` e `color` vêm como texto livre do provedor — o
 * formulário mapeia para os enums locais em melhor esforço, nunca exige.
 */
export interface PlateLookupResult {
  plate: string;
  brand: string | null;
  model: string | null;
  manufactureYear: number | null;
  modelYear: number | null;
  fuel: string | null;
  color: string | null;
}

/** Qual documento do proprietário o carro usa. */
export type OwnerDocumentType = 'CPF' | 'CNPJ';

export interface CreateVehicleRequest {
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearManufacture: number;
  yearModel: number;
  chassis?: string | null;
  /** Opcional (auditoria 15/12, #14): vazio vai `null`. */
  hodometer: number | null;
  licensingExpiration?: string | null;
  renavam?: string | null;
  color?: string | null;
  purchaseDate?: string | null;
  /** Centavos. Ver `Vehicle.purchasePrice`. */
  purchasePrice?: number | null;
  ipvaAmount?: number | null;
  ipvaDueDate?: string | null;
  ipvaStatus?: IpvaStatus | null;
  fuel?: VehicleFuel | null;
  /** FEAT-0695 — `null` = não informado. */
  transmission?: VehicleTransmission | null;
  /** Detran passo 1. Ausente ou `""` = sem UF. */
  plateUf?: string | null;
  /** Ausente = `true` ("Da minha empresa"). */
  documentOwnerIsCompany?: boolean;
  /** CPF ou CNPJ do dono; só vale com `documentOwnerIsCompany: false`. */
  ownerDocument?: string | null;
  /** V188 — proprietário cadastrado; vence o `ownerDocument`. */
  ownerId?: string | null;
  /** FIX-0984 — só quando ele tem os dois documentos. Ausente = o CPF, ou o único que houver. */
  ownerDocumentType?: OwnerDocumentType;
}

export interface UpdateVehicleRequest {
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearManufacture: number;
  yearModel: number;
  /** Opcional (auditoria 15/12, #14): vazio vai `null`. */
  hodometer: number | null;
  licensingExpiration?: string | null;
  color?: string | null;
  purchaseDate?: string | null;
  /**
   * Centavos. O PUT é full-replace: omitir (ou mandar null) APAGA o valor no
   * backend — por isso o formulário de edição SEMPRE carrega e reenvia este
   * campo, no mesmo idioma de `ipvaAmount`.
   */
  purchasePrice?: number | null;
  ipvaAmount?: number | null;
  ipvaDueDate?: string | null;
  ipvaStatus?: IpvaStatus | null;
  fuel?: VehicleFuel | null;
  /** FEAT-0695 — ausente/`null` = mantém o gravado (o back não apaga câmbio), valor = troca. */
  transmission?: VehicleTransmission | null;
  /**
   * Ao contrário do resto do PUT, chassi e RENAVAM NÃO são full-replace:
   * ausente/null mantém o gravado, `""` apaga, valor é normalizado e validado
   * como no cadastro (duplicado na empresa → 409 no próprio campo).
   */
  chassis?: string | null;
  renavam?: string | null;
  /**
   * Detran passo 1, mesma convenção de chassi/RENAVAM: `null`/ausente = não mexe,
   * `""` = limpa, valor = troca.
   */
  plateUf?: string | null;
  /** `null`/ausente = não mexe. Voltar a `true` apaga o documento do terceiro. */
  documentOwnerIsCompany?: boolean | null;
  /**
   * `null`/ausente = mantém o gravado. Só vai quando a pessoa DIGITOU um documento novo:
   * o mascarado da leitura nunca volta (o back responde 400).
   */
  ownerDocument?: string | null;
  /** V188 — ausente = não mexe; valor = troca o proprietário cadastrado. */
  ownerId?: string | null;
  /** FIX-0984 — ausente = o carro fica no documento em que está. */
  ownerDocumentType?: OwnerDocumentType;
}

export interface CreateFinancingRequest {
  contractDate: string;
  purchasePrice: number;
  downPayment?: number | null;
  totalFinanced?: number | null;
  installments?: number | null;
  installmentAmount?: number | null;
}

export interface MarkPaidOffRequest {
  paidOffDate?: string;
}

export interface VehicleFilters {
  q?: string;
  /**
   * Pede a miniatura de cada item (`photoUrl`/`photoSource`). Opt-in porque
   * cada foto custa uma assinatura no storage: só a tela de veículos manda.
   */
  includePhoto?: boolean;
  /**
   * Recorte de vendidos (FEAT-0072). AUSENTE = listagem operacional, que
   * esconde os vendidos; `true` = só os vendidos. O default é ausência de
   * propósito: a tela do dia a dia não deve carregar carro que saiu da frota.
   */
  sold?: boolean;
  /**
   * Detran passo 1 — "Ver só esses": `true` traz só os carros com dado faltando para a
   * consulta (o back já deixa os vendidos de fora). Ausente = sem recorte.
   */
  missingDetranData?: boolean;
  type?: VehicleType | '';
  status?: VehicleStatus | '';
  sort?: string;
  page?: number;
  size?: number;
  /**
   * Filtro do picker de "novo aluguel": quando `true`, o backend exclui
   * veículos já vinculados a rentals RESERVED/ACTIVE do tenant.
   */
  availableForRental?: boolean;
  /**
   * Modo edição do rental: inclui o veículo do rental sendo editado mesmo
   * que ele esteja em uso (escape hatch para não sumir da lista).
   */
  includeCurrentRentalId?: string;
  /**
   * Período pretendido (`yyyy-MM-dd`) do aluguel sendo montado. Só tem efeito
   * junto de `availableForRental` — com ele, o backend esconde apenas os
   * veículos que COLIDEM com esse intervalo, liberando um carro alugado hoje
   * para uma reserva futura.
   *
   * Contrato do backend: mande os DOIS ou NENHUM — só uma das pontas é 400.
   * `periodEnd` é INCLUSIVO e não pode ser anterior a `periodStart`.
   */
  periodStart?: string;
  /** Fim do período pretendido, INCLUSIVO. Ver `periodStart`. */
  periodEnd?: string;
}

/**
 * Item from the fleet-wide financings listing endpoint (`GET /v1/financings`).
 * Backend denormalizes plate/brand/model for direct rendering.
 */
export interface FinancingListItem {
  id: string;
  createdDate: string;
  vehicleId: string;
  vehiclePlate: string;
  vehicleBrand: string;
  vehicleModel: string;
  contractDate: string;
  purchasePrice: number;
  totalFinanced: number | null;
  installments: number | null;
  installmentAmount: number | null;
  status: FinancingStatus;
  paidOffDate: string | null;
  /**
   * Nº de parcelas em aberto vencidas — derivado no backend a partir de
   * `financing_installments`. `null` quando o financing ainda não tem
   * cronograma cadastrado (antigo, sem backfill).
   */
  overdueInstallments: number | null;
}

/**
 * Detailed financing view returned by `GET /v1/financings/{id}`.
 * Includes denormalized vehicle basics so the detail page renders in a single request.
 */
export interface FinancingDetail {
  id: string;
  createdDate: string;
  modifyDate: string | null;
  vehicleId: string;
  vehiclePlate: string;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleYearModel: number | null;
  contractDate: string;
  purchasePrice: number;
  downPayment: number | null;
  totalFinanced: number | null;
  installments: number | null;
  installmentAmount: number | null;
  status: FinancingStatus;
  paidOffDate: string | null;
  /**
   * Cronograma real vindo de `financing_installments` (V24). Vazio quando o
   * financing é antigo e não foi backfilleado — o UI deve tratar como "sem
   * cronograma disponível".
   */
  schedule: FinancingInstallment[];
}

export type FinancingInstallmentStatus = 'PAID' | 'OVERDUE' | 'PENDING';

/** Uma parcela real vinda de `financing_installments`. */
export interface FinancingInstallment {
  id: string;
  number: number;
  dueDate: string;
  amountCents: number;
  paidDate: string | null;
  paidAmountCents: number | null;
  status: FinancingInstallmentStatus;
}

export interface FinancingFilters {
  vehicleId?: string;
  status?: FinancingStatus | '';
  sort?: string;
  page?: number;
  size?: number;
}


// --------------------------------------------------------- anexos do veículo

/**
 * Espelha `VehicleDocumentKindEnum` (FEAT-0035, migration V68).
 *
 * São só DOIS tipos. A tabela aceita N linhas do mesmo kind: o CRLV é
 * reemitido a cada licenciamento, então o do ano passado e o deste ano
 * convivem. Não existe unicidade por tipo, e enviar um CRLV novo NÃO
 * substitui o anterior.
 */
export type VehicleDocumentKind = 'CRLV' | 'OTHER' | 'PHOTO';

/** Espelha `VehicleDocumentDto`. Sem `storagePath`: o bucket é privado. */
export interface VehicleDocument {
  id: string;
  vehicleId: string;
  kind: VehicleDocumentKind;
  kindLabel: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  createdDate: string;
}

/** Espelha `VehicleDocumentUrlDto` — URL assinada de TTL curto. */
export interface VehicleDocumentUrl {
  url: string;
  expiresInSeconds: number;
}

/** Rótulos do backend (`VehicleDocumentKindEnum.label`), em pt-BR. */
export const VEHICLE_DOCUMENT_KIND_META: Record<VehicleDocumentKind, string> = {
  CRLV: 'CRLV',
  OTHER: 'Outro',
  // V115 — a foto opcional do veículo, que vira a miniatura da lista. Só imagem.
  PHOTO: 'Foto do veículo',
};

export const VEHICLE_DOCUMENT_KIND_OPTIONS: ReadonlyArray<{
  value: VehicleDocumentKind;
  label: string;
}> = (Object.keys(VEHICLE_DOCUMENT_KIND_META) as VehicleDocumentKind[]).map((value) => ({
  value,
  label: VEHICLE_DOCUMENT_KIND_META[value],
}));
