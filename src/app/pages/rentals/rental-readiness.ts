import { HttpErrorResponse } from '@angular/common/http';
import { Params } from '@angular/router';

import { OPEN_BLOCK_PARAM } from '../../types/fleet-finance.types';
import { DriverStatus } from '../../types/driver.types';
import { RentalMissing, RentalMissingSubject, RentalPreflightItem } from '../../types/rental.types';
import { VehicleStatus } from '../../types/vehicle.types';
import { DOCUMENT_BLOCK } from '../drivers/driver-block-rules';

/**
 * "Trava no aluguel" (dono, 08/12; canvas "Novo aluguel: faltam dados", pranchas AlugFalta*).
 * The driver and vehicle records may stay incomplete: only creating the rental is blocked when
 * it lacks something it uses. The rule lives on the backend (`missing`); this file only turns
 * that list into words and into the "Completar" links.
 */

/** Query param of the driver/vehicle form: where to go back after saving. */
export const RETURN_PARAM = 'voltar';
/** The only place "Completar" comes back to (both the one-page and the legacy create live here). */
export const RENTAL_CREATE_URL = '/alugueis/novo';

/**
 * The `voltar` value, if it is a rental-create URL of this app; `null` otherwise. Only paths
 * starting with `/alugueis/novo` pass: no scheme, no `//host`, no backslash, no `..`, no
 * control characters — an outside or crafted value can never become a redirect.
 */
export function safeReturnUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 2000) return null;
  if (!/^\/alugueis\/novo(?:[/?#]|$)/.test(raw)) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw) || raw.includes('//') || raw.includes('..')) return null;
  return raw;
}

/** Status reasons: the driver or vehicle cannot be picked at all (greyed out in the list). */
export function isStatusBlock(m: RentalMissing): boolean {
  return m.reason === 'SUSPENDED' || m.reason === 'UNAVAILABLE';
}

function isExpired(m: RentalMissing): boolean {
  return m.reason === 'EXPIRED' || m.field === 'CNH_EXPIRED';
}

/** The document the record has but fails the check digit ("CPF inválido"); `detail` is the older form. */
function isInvalidDocument(m: RentalMissing): boolean {
  return (m.field === 'CPF' || m.field === 'CNPJ') && (m.reason === 'INVALID' || m.detail === 'INVALID');
}

/** "CPF" / "CNPJ" as the screen writes it. */
function documentLabel(m: RentalMissing): string {
  return m.field === 'CNPJ' ? 'CNPJ' : 'CPF';
}

/** The list rows (prancha AlugFaltaListaMotorista / AlugFaltaListaVeiculo). */
export function driverStatusReason(status: DriverStatus | null | undefined): string | null {
  return status === 'SUSPENDED' ? 'Suspenso' : null;
}

export function vehicleStatusReason(status: VehicleStatus | null | undefined): string | null {
  if (status === 'MAINTENANCE') return 'Em manutenção';
  if (status === 'INACTIVE') return 'Inativo';
  if (status === 'SINISTRO') return 'Sinistro';
  return null;
}

/** "está suspenso" / "está em manutenção": the phrase of a choice that fell for its status. */
export function driverLostPhrase(status: DriverStatus | null | undefined): string | null {
  return status === 'SUSPENDED' ? 'está suspenso' : null;
}

export function vehicleLostPhrase(status: string | null | undefined): string | null {
  if (status === 'MAINTENANCE') return 'está em manutenção';
  if (status === 'INACTIVE') return 'está inativo';
  if (status === 'SINISTRO') return 'está em sinistro';
  return null;
}

/** "O motorista escolhido está suspenso. Escolha outro." (default: not free on these dates). */
export function lostText(subject: RentalMissingSubject, phrase: string | null): string {
  const who = subject === 'DRIVER' ? 'O motorista escolhido' : 'O veículo escolhido';
  return `${who} ${phrase ?? 'não está livre nessas datas'}. Escolha outro.`;
}

interface FieldWords {
  /** As it reads inside a list: "endereço", "RENAVAM". */
  label: string;
  feminine: boolean;
}

const FIELD_WORDS: Readonly<Record<string, FieldWords>> = {
  CPF: { label: 'CPF', feminine: false },
  CNPJ: { label: 'CNPJ', feminine: false },
  NAME: { label: 'nome', feminine: false },
  CNH_NUMBER: { label: 'número da CNH', feminine: false },
  CNH_CATEGORY: { label: 'categoria da CNH', feminine: true },
  CNH_EXPIRY: { label: 'validade da CNH', feminine: true },
  CNH_EXPIRED: { label: 'validade da CNH', feminine: true },
  PLATE: { label: 'placa', feminine: true },
  BRAND: { label: 'marca', feminine: true },
  MODEL: { label: 'modelo', feminine: false },
  YEAR: { label: 'ano', feminine: false },
  ADDRESS: { label: 'endereço', feminine: false },
  RG: { label: 'RG', feminine: false },
  RENAVAM: { label: 'RENAVAM', feminine: false },
  CHASSIS: { label: 'chassi', feminine: false },
  COLOR: { label: 'cor', feminine: true },
  MARITAL_STATUS: { label: 'estado civil', feminine: false },
  NATIONALITY: { label: 'nacionalidade', feminine: true },
  EMAIL: { label: 'e-mail', feminine: false },
  PHONE: { label: 'telefone', feminine: false },
  MILEAGE: { label: 'quilometragem', feminine: true },
  FUEL: { label: 'combustível', feminine: false },
};

/** A field the screen does not know yet: generic words, never a broken line. */
const UNKNOWN_CARD_LABEL = 'outro dado do cadastro';

/**
 * The ISO date of the shared contract (`yyyy-MM-dd`, see `RentalMissing.detail`) → dd/MM/yyyy;
 * anything else → `null` (the sentence then reads without the date, never a wrong one).
 */
function brDay(iso: string | null): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

function usedSuffix(m: RentalMissing, feminine: boolean): string {
  return m.usedBy === 'CONTRACT' ? (feminine ? 'usada no contrato' : 'usado no contrato') : '';
}

/** One item inside the card warning: "CNH vencida em 10/11/2026", "endereço (usado no contrato)". */
function cardItem(m: RentalMissing): string {
  if (isExpired(m)) {
    const day = brDay(m.detail);
    return day ? `CNH vencida em ${day}` : 'CNH vencida';
  }
  if (isInvalidDocument(m)) return `${documentLabel(m)} inválido`;
  const words = FIELD_WORDS[m.field];
  const label = words?.label ?? UNKNOWN_CARD_LABEL;
  const used = usedSuffix(m, words?.feminine ?? false);
  return used ? `${label} (${used})` : label;
}

/** The items of one subject that "Completar" can fix (not a status block). */
export function completable(missing: readonly RentalMissing[], subject: RentalMissingSubject): RentalMissing[] {
  return missing.filter((m) => m.subject === subject && !isStatusBlock(m));
}

/**
 * The warning under the picker (prancha AlugFaltaCard):
 * "Faltam dados do motorista: CNH vencida em 10/11/2026, endereço (usado no contrato)".
 */
export function cardWarningText(missing: readonly RentalMissing[], subject: RentalMissingSubject): string | null {
  const items = [...new Set(completable(missing, subject).map(cardItem))];
  if (!items.length) return null;
  return `Faltam dados do ${subject === 'DRIVER' ? 'motorista' : 'veículo'}: ${items.join(', ')}`;
}

/** Where "Completar" goes: the form, opened on the block, coming back to the rental. */
export interface CompleteLink {
  commands: string[];
  queryParams: Params;
}

const DRIVER_BLOCK: Readonly<Record<string, string>> = {
  CPF: DOCUMENT_BLOCK,
  CNPJ: DOCUMENT_BLOCK,
  CNH_NUMBER: 'cnh',
  CNH_CATEGORY: 'cnh',
  CNH_EXPIRY: 'cnh',
  CNH_EXPIRED: 'cnh',
  ADDRESS: 'endereco',
};

const VEHICLE_BLOCK: Readonly<Record<string, string>> = {
  RENAVAM: 'renavam',
  CHASSIS: 'chassi',
  COLOR: 'cor',
  MILEAGE: 'quilometragem',
  FUEL: 'combustivel',
};

export function completeLink(m: RentalMissing, returnUrl: string | null): CompleteLink | null {
  if (isStatusBlock(m) || !m.id) return null;
  const block = (m.subject === 'DRIVER' ? DRIVER_BLOCK : VEHICLE_BLOCK)[m.field];
  const back = safeReturnUrl(returnUrl);
  const queryParams: Params = {
    ...(block ? { [OPEN_BLOCK_PARAM]: block } : {}),
    ...(back ? { [RETURN_PARAM]: back } : {}),
  };
  return {
    commands: m.subject === 'DRIVER' ? ['/motoristas', m.id, 'editar'] : ['/veiculos', m.id, 'editar'],
    queryParams,
  };
}

/** The card's single "Completar" of a subject: opens the first block that is missing. */
export function cardCompleteLink(
  missing: readonly RentalMissing[],
  subject: RentalMissingSubject,
  returnUrl: string | null,
): CompleteLink | null {
  const first = completable(missing, subject)[0];
  return first ? completeLink(first, returnUrl) : null;
}

/** One line of the "Não dá para criar ainda" sheet (prancha AlugFaltaCriar). */
export interface MissingSentence {
  /** Bold head ("Falta o endereço de João Pedro Alves"); empty for a plain sentence. */
  bold: string;
  /** What follows the bold part (", usado no contrato."). */
  text: string;
  /** "Completar o endereço de João Pedro Alves". */
  ariaLabel: string;
}

export interface MissingNames {
  driverName: (id: string) => string;
  plate: (id: string) => string;
}

function ownerOf(m: RentalMissing, names: MissingNames): string {
  if (m.subject === 'DRIVER') {
    const name = names.driverName(m.id);
    return name ? `de ${name}` : 'do motorista';
  }
  const plate = names.plate(m.id);
  return plate ? `do ${plate}` : 'do veículo';
}

export function missingSentence(m: RentalMissing, names: MissingNames, status?: string | null): MissingSentence {
  if (m.reason === 'SUSPENDED') {
    return { bold: '', text: lostText('DRIVER', driverLostPhrase('SUSPENDED')), ariaLabel: '' };
  }
  if (m.reason === 'UNAVAILABLE') {
    const phrase = vehicleLostPhrase(m.detail) ?? vehicleLostPhrase(status) ?? 'não está disponível';
    return { bold: '', text: lostText(m.subject, m.subject === 'DRIVER' ? 'não está disponível' : phrase), ariaLabel: '' };
  }
  const owner = ownerOf(m, names);
  if (isInvalidDocument(m)) {
    const label = documentLabel(m);
    return { bold: `${label} ${owner} inválido`, text: '.', ariaLabel: `Completar o ${label} ${owner}` };
  }
  if (isExpired(m)) {
    const day = brDay(m.detail);
    return {
      bold: `CNH ${owner} vencida`,
      text: day ? ` em ${day}.` : '.',
      ariaLabel: `Completar a CNH ${owner}`,
    };
  }
  const words = FIELD_WORDS[m.field];
  if (!words) {
    const used = usedSuffix(m, false);
    return {
      bold: `Falta um dado do cadastro ${owner}`,
      text: used ? `, ${used}.` : '.',
      ariaLabel: `Completar os dados ${owner}`,
    };
  }
  const article = words.feminine ? 'a' : 'o';
  const used = usedSuffix(m, words.feminine);
  return {
    bold: `Falta ${article} ${words.label} ${owner}`,
    text: used ? `, ${used}.` : '.',
    ariaLabel: `Completar ${article} ${words.label} ${owner}`,
  };
}

/** Same item twice (e.g. CNH_EXPIRY and CNH_EXPIRED of one driver) shows once. */
export function uniqueMissing(missing: readonly RentalMissing[]): RentalMissing[] {
  const seen = new Set<string>();
  return missing.filter((m) => {
    const key = `${m.subject}|${m.id}|${isExpired(m) ? 'CNH_EXPIRED' : m.field}|${isInvalidDocument(m) ? 'INVALID' : m.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const SUBJECTS: ReadonlySet<string> = new Set(['DRIVER', 'VEHICLE']);

/** Only well-formed items of a `missing` list from the server; anything else is dropped. */
export function readMissing(raw: unknown): RentalMissing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is RentalMissing => {
    if (!x || typeof x !== 'object') return false;
    const m = x as Record<string, unknown>;
    return typeof m['subject'] === 'string' && SUBJECTS.has(m['subject']) && typeof m['id'] === 'string' && typeof m['field'] === 'string';
  });
}

/** The `missing` list of a refused preflight/create (409), or `null` when the body has none. */
export function missingFromError(err: unknown): RentalMissing[] | null {
  return refusalFromError(err)?.missing ?? null;
}

/** Only well-formed preflight items (`code` and `message`), as the 400 reader does. */
function readIssues(raw: unknown): RentalPreflightItem[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<Partial<RentalPreflightItem> | null>)
    .filter((i) => typeof i?.code === 'string' && typeof i?.message === 'string')
    .map((i) => ({
      field: typeof i?.field === 'string' ? i.field : null,
      code: i?.code as string,
      message: i?.message as string,
      acceptedValue: typeof i?.acceptedValue === 'string' ? i.acceptedValue : null,
      severity: i?.severity === 'WARNING' ? ('WARNING' as const) : ('BLOCKING' as const),
    }));
}

/**
 * The 409 `RENTAL_DATA_MISSING` body: the `missing` items AND the other refusals (`issues`) that
 * came with them — both go to the screen, so completing the data never hides a second refusal
 * (review 08/12 M3). `null` when the body has no `missing`.
 */
export function refusalFromError(err: unknown): { missing: RentalMissing[]; issues: RentalPreflightItem[] } | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const body = err.error as { missing?: unknown; issues?: unknown } | null;
  const missing = readMissing(body?.missing);
  return missing.length ? { missing, issues: readIssues(body?.issues) } : null;
}
