export type DriverStatus = 'AVAILABLE' | 'WORKING' | 'SUSPENDED';

export type LicenseCategory =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'AB' | 'AC' | 'AD' | 'AE';

export type MaritalStatus =
  | 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED' | 'STABLE_UNION' | 'SEPARATED';

/** Opções do estado civil, na ordem de exibição; rótulos únicos para form e detalhe. */
export const MARITAL_STATUS_OPTIONS: ReadonlyArray<{ value: MaritalStatus; label: string }> = [
  { value: 'SINGLE', label: 'Solteiro(a)' },
  { value: 'MARRIED', label: 'Casado(a)' },
  { value: 'DIVORCED', label: 'Divorciado(a)' },
  { value: 'WIDOWED', label: 'Viúvo(a)' },
  { value: 'STABLE_UNION', label: 'União estável' },
  { value: 'SEPARATED', label: 'Separado(a)' },
];

export const MARITAL_STATUS_LABELS: Readonly<Record<MaritalStatus, string>> = Object.fromEntries(
  MARITAL_STATUS_OPTIONS.map((o) => [o.value, o.label]),
) as Record<MaritalStatus, string>;

/** Máx. de caracteres da nacionalidade (texto livre) no servidor. */
export const MAX_NATIONALITY_LENGTH = 60;

export type DocumentType = 'CPF' | 'CNPJ';

export interface AddressPayload {
  street: string;
  number: string | null;
  complement: string | null;
  district: string;
  cep: string;
  city: string;
  uf: string;
}

export interface ContactPayload {
  email: string;
  phone: string;
}

export interface DocumentInputPayload {
  type: DocumentType;
  value: string;
}

/**
 * Contato de terceiro do motorista (FEAT-0066/0067) — referência de emergência
 * ou aval, não é o contato do próprio motorista.
 *
 * Contrato do backend: no cadastro viaja DENTRO do POST /drivers; depois do cadastro,
 * `/drivers/{driverId}/contacts` acrescenta, edita e remove. Máximo 3 por motorista (o servidor devolve 400 no 4º) e a ordem de exibição
 * É a ordem do array — o servidor preserva a ordem enviada.
 */
export interface ThirdPartyContact {
  /** Id da linha — só na resposta; é a chave do editar/remover no detalhe. */
  id?: string | null;
  fullName: string;
  phone: string;
  /**
   * Grau de parentesco (código). Nulo nos contatos cadastrados antes do campo existir; obrigatório
   * na tela para contato novo ou editado.
   */
  relationship?: ContactRelationship | null;
}

/** Corpo do POST/PUT de `/drivers/{driverId}/contacts` — parentesco obrigatório. */
export interface ThirdPartyContactPayload {
  fullName: string;
  phone: string;
  relationship: ContactRelationship;
}

export type ContactRelationship =
  | 'FATHER' | 'MOTHER' | 'SON' | 'DAUGHTER' | 'GRANDFATHER' | 'GRANDMOTHER'
  | 'BROTHER' | 'SISTER' | 'MALE_COUSIN' | 'FEMALE_COUSIN' | 'AUNT' | 'UNCLE'
  | 'MALE_FRIEND' | 'FEMALE_FRIEND' | 'OTHER';

/** Graus de parentesco, na ordem aprovada pelo dono (16/11); rótulos únicos para form e detalhe. */
export const CONTACT_RELATIONSHIP_OPTIONS: ReadonlyArray<{ value: ContactRelationship; label: string }> = [
  { value: 'FATHER', label: 'Pai' },
  { value: 'MOTHER', label: 'Mãe' },
  { value: 'SON', label: 'Filho' },
  { value: 'DAUGHTER', label: 'Filha' },
  { value: 'GRANDFATHER', label: 'Avô' },
  { value: 'GRANDMOTHER', label: 'Avó' },
  { value: 'BROTHER', label: 'Irmão' },
  { value: 'SISTER', label: 'Irmã' },
  { value: 'MALE_COUSIN', label: 'Primo' },
  { value: 'FEMALE_COUSIN', label: 'Prima' },
  { value: 'AUNT', label: 'Tia' },
  { value: 'UNCLE', label: 'Tio' },
  { value: 'MALE_FRIEND', label: 'Amigo' },
  { value: 'FEMALE_FRIEND', label: 'Amiga' },
  { value: 'OTHER', label: 'Outro' },
];

export const CONTACT_RELATIONSHIP_LABELS: Readonly<Record<ContactRelationship, string>> = Object.fromEntries(
  CONTACT_RELATIONSHIP_OPTIONS.map((o) => [o.value, o.label]),
) as Record<ContactRelationship, string>;

/** Teto do servidor para `thirdPartyContacts` — o 4º é 400. */
export const MAX_THIRD_PARTY_CONTACTS = 3;

/**
 * `PENDING_ONBOARDING`: registered with name, CPF and contact only; the driver completes the CNH
 * and the address through the invite. Out of rentals until then. Absent on an older backend, which
 * means COMPLETE (fail open on the badge, the backend still guards the rental).
 */
export type DriverRegistrationStatus = 'PENDING_ONBOARDING' | 'COMPLETE';

/** Outcome of the invite sent together with `POST /drivers` (only on that response). */
export interface DriverInviteSummary {
  status: 'PENDING' | 'FAILED' | 'NOT_SENT';
  inviteId?: string;
  emailDelivery?: string;
  /** Domain code of a refused invite (INVITE_DUPLICATE, INVITE_ALREADY_MEMBER, ...). */
  code?: string;
  /**
   * Absolute accept link of the invite that just left with the registration. Present ONLY on
   * `POST /drivers` and only while `status` is PENDING; absent or null on an older backend and
   * on FAILED / NOT_SENT. It is a credential-like value: component state only, never stored,
   * never logged.
   */
  acceptUrl?: string | null;
}

export interface DriverListItem {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  licenseNumber: string | null;
  licenseCategory: LicenseCategory | null;
  licenseExpiry: string | null;
  status: DriverStatus;
  registrationStatus?: DriverRegistrationStatus;
  /**
   * "Bloquear sempre" (dono, 21/11): o aluguel RESERVED/ACTIVE que prende o motorista; `null` =
   * livre para um aluguel novo. Na edição (`includeCurrentRentalId`) o próprio aluguel não conta.
   */
  openRental?: OpenRental | null;
}

/** O aluguel em aberto de um motorista ou carro, nas listas dos formulários de aluguel. */
export interface OpenRental {
  status: 'RESERVED' | 'ACTIVE';
  startDate: string;
  endDate: string | null;
}

export interface DriverResponse {
  id: string;
  createdDate: string;
  modifyDate: string | null;
  companyId: string;
  userId: string | null;
  name: string;
  rg: string | null;
  nationality?: string | null;
  maritalStatus?: MaritalStatus | null;
  document: { type: DocumentType | null; value: string | null };
  /** `null` while the registration is PENDING_ONBOARDING. */
  address: AddressPayload | null;
  contact: ContactPayload;
  /** `null` while the registration is PENDING_ONBOARDING. */
  licenseNumber: string | null;
  licenseCategory: LicenseCategory | null;
  licenseExpiry: string | null;
  status: DriverStatus;
  registrationStatus?: DriverRegistrationStatus;
  /** Only on the `POST /drivers` response. */
  invite?: DriverInviteSummary;
  /**
   * Motorista de aplicativo (FEAT-0034, migration V69).
   *
   * A chave JSON é mesmo `isAppDriver`. O Jackson costuma comer o prefixo `is`
   * de acessor boolean, e um rename silencioso para `appDriver` faria todo
   * portão que lê este campo cair em `undefined` — o contrato está fixado por
   * teste de duas vias no backend.
   *
   * Tipado como `boolean` porque é o que um backend ATUAL devolve. Só que em
   * PRODUÇÃO o campo ainda não existe: o `main` do backend está congelado antes
   * da V69, então o JSON chega SEM a chave e o valor real é `undefined`, não
   * `false`. Quem lê este campo tem de falhar FECHADO — comparar com `=== true`,
   * nunca confiar na truthiness de um opcional.
   */
  isAppDriver: boolean;
  /**
   * Sempre uma LISTA, nunca `null` (contrato do backend, FEAT-0066), na ordem
   * em que foi enviada. Vazia quando o motorista não tem contatos de terceiros.
   */
  thirdPartyContacts: ThirdPartyContact[];
}

/**
 * `POST /drivers` registers the driver AND sends the invite. The contact e-mail is required;
 * RG, address and CNH (number + category + expiry) are optional: complete -> COMPLETE,
 * otherwise PENDING_ONBOARDING. There is no `userId`: the account link only comes from a path
 * that proves identity (the invite), never from the client.
 */
export interface CreateDriverRequest {
  name: string;
  rg?: string | null;
  /** "" limpa o valor guardado; null/omitido o preserva (PUT). No POST, "" vira null. */
  nationality?: string | null;
  maritalStatus?: MaritalStatus | '' | null;
  document: DocumentInputPayload;
  address?: AddressPayload;
  contact: ContactPayload;
  licenseNumber?: string;
  licenseCategory?: LicenseCategory;
  licenseExpiry?: string;
  status: DriverStatus;
  /** Máx. 3, na ordem de exibição. Ver `ThirdPartyContact`. Só no CREATE. */
  thirdPartyContacts: ThirdPartyContact[];
}

export interface UpdateDriverRequest {
  name: string;
  rg?: string | null;
  /** "" limpa o valor guardado; null/omitido o preserva (PUT). No POST, "" vira null. */
  nationality?: string | null;
  maritalStatus?: MaritalStatus | '' | null;
  /**
   * Only to correct a stored CPF/CNPJ that fails the check digit (review 08/12 H2); a valid
   * document is never sent and stays as created.
   */
  document?: { type: 'CPF' | 'CNPJ'; value: string };
  /**
   * Trava no aluguel (08/12), PUT contract for RG, address and CNH: omitted = keep the stored
   * value; explicit empty = clear it (`rg: ''`, `address: null`, `licenseNumber: ''` with
   * category and expiry `null`). The form sends only what the user changed.
   */
  address?: AddressPayload | null;
  contact: ContactPayload;
  licenseNumber?: string;
  licenseCategory?: LicenseCategory | null;
  licenseExpiry?: string | null;
  status: DriverStatus;
  /**
   * Mesmo nome do POST e da resposta. Ausente/null mantém o conjunto gravado; uma lista (até
   * vazia) SUBSTITUI o conjunto, na ordem enviada. Máx. 3.
   */
  thirdPartyContacts?: ThirdPartyContact[] | null;
}

export interface DriverFilters {
  name?: string;
  status?: DriverStatus;
  licenseCategory?: LicenseCategory;
  licenseExpiryBefore?: string;
  sort?: 'name_asc' | 'name_desc' | 'license_expiry_asc' | 'license_expiry_desc' | 'created_desc' | 'created_asc';
  page?: number;
  size?: number;
  /**
   * Filtro do picker de "novo aluguel": quando `true`, o backend exclui
   * motoristas já vinculados a rentals RESERVED/ACTIVE do tenant.
   */
  availableForRental?: boolean;
  /**
   * Modo edição do rental: inclui o motorista do rental sendo editado mesmo
   * que ele esteja em uso (escape hatch para não sumir da lista).
   */
  includeCurrentRentalId?: string;
  /**
   * Período pretendido (`yyyy-MM-dd`) do aluguel sendo montado. Só tem efeito
   * junto de `availableForRental` — com ele, o backend esconde apenas os
   * motoristas que COLIDEM com esse intervalo, liberando quem está dirigindo
   * hoje para uma reserva futura.
   *
   * Contrato do backend: mande os DOIS ou NENHUM — só uma das pontas é 400.
   * `periodEnd` é INCLUSIVO e não pode ser anterior a `periodStart`.
   */
  periodStart?: string;
  /** Fim do período pretendido, INCLUSIVO. Ver `periodStart`. */
  periodEnd?: string;
}

// ------------------------------------------------------- anexos do motorista

/**
 * Espelha `DriverDocumentKindEnum` (FEAT-0033).
 *
 * `CNH` é UM tipo, não FRENTE/VERSO: a tabela aceita N linhas do mesmo kind,
 * então frente e verso da CNH são simplesmente dois arquivos `CNH`. Não existe
 * unicidade por tipo.
 */
export type DriverDocumentKind =
  | 'CNH'
  | 'ADDRESS_PROOF'
  | 'INCOME_PROOF'
  | 'APP_RIDE_RECEIPT'
  | 'OTHER';

/** Espelha `DriverDocumentDto`. Sem `storagePath`: o bucket é privado. */
export interface DriverDocument {
  id: string;
  driverId: string;
  kind: DriverDocumentKind;
  kindLabel: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  createdDate: string;
}

/** Espelha `DriverDocumentUrlDto` — URL assinada de TTL curto. */
export interface DriverDocumentUrl {
  url: string;
  expiresInSeconds: number;
}

/** Rótulos do backend (`DriverDocumentKindEnum.label`), em pt-BR. */
export const DRIVER_DOCUMENT_KIND_META: Record<DriverDocumentKind, string> = {
  CNH: 'CNH',
  ADDRESS_PROOF: 'Comprovante de residência',
  INCOME_PROOF: 'Comprovante de renda',
  APP_RIDE_RECEIPT: 'Extrato de aplicativo',
  OTHER: 'Outro',
};

export const DRIVER_DOCUMENT_KIND_OPTIONS: ReadonlyArray<{
  value: DriverDocumentKind;
  label: string;
}> = (Object.keys(DRIVER_DOCUMENT_KIND_META) as DriverDocumentKind[]).map((value) => ({
  value,
  label: DRIVER_DOCUMENT_KIND_META[value],
}));
