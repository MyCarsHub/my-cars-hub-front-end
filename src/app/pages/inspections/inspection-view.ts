import { INSPECTION_KIND_LABELS } from '../../utils/status-maps';
import { formatPtBrNumber } from '../../utils/ptbr-number';
import { maskPhone } from '../../utils/phone-mask';
import { carPhotoAnglesFor, RENTAL_PHOTO_ANGLES } from '../../types/rental.types';
import type {
  Inspection,
  InspectionKind,
  InspectionListItem,
  InspectionPhoto,
} from '../../types/inspection.types';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import {
  angleLabel,
  catalogFor,
  isFinished,
  isMotorcycle,
  requiredTotalOf,
  slotLabel,
  sortByMotorcycleRoute,
} from './angle-label';
import { photoStamp } from './photo-stamp';
import { formatVehicleLabel, formatPlate } from '../../utils/display-format';

/**
 * A UNICA porta entre o que o servidor manda e o que as telas de vistoria desenham.
 *
 * Existe porque o backend das vistorias v2 foi construido EM PARALELO a esta tela: os
 * campos novos (hodometro, telefone, cor, ano, foto da frente) chegam opcionais, e quem os
 * le diretamente espalha `?? '—'` por cinco templates. Aqui a ausencia vira texto UMA vez.
 * Se o servidor renomear um campo, este e o unico arquivo a mudar.
 *
 * Nada aqui inventa dado: campo ausente vira `null` (e o template decide mostrar "—"), nunca
 * zero. Zero km e zero fotos sao afirmacoes.
 */

/**
 * Quantas fotos uma vistoria NOVA de carro pede: o tamanho de `RENTAL_PHOTO_ANGLES`. Vistoria
 * que ja existe conta pelo proprio roteiro — ver `photoProgress` e `requiredTotalOf`.
 */
export const INSPECTION_ANGLE_TOTAL = RENTAL_PHOTO_ANGLES.length;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  // `yyyy-MM-dd` puro e lido como dia LOCAL: `new Date('2026-10-25')` e meia-noite UTC e
  // mostraria o dia anterior em qualquer fuso a oeste de Greenwich.
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `dd/MM/yyyy`, ou `null` quando nao ha data legivel. Montado a mao: independe de locale. */
export function formatDate(iso: string | null | undefined): string | null {
  const date = parse(iso);
  if (!date) return null;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** `dd/MM/yyyy HH:mm`, ou `null`. */
export function formatDateTime(iso: string | null | undefined): string | null {
  const date = parse(iso);
  if (!date) return null;
  return `${formatDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** `82.109 km`, ou `null` quando o valor nao e um numero. Mesma gramatica dos campos de km. */
export function formatKm(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return `${formatPtBrNumber(Math.round(value), 0)} km`;
}

/**
 * Telefone como o produto o escreve: `(11) 98123-4567`. O servidor manda o que o cadastro
 * tem (so digitos, ou texto livre): o que nao tem 10 ou 11 digitos passa como veio, em vez
 * de ser cortado pela mascara.
 */
export function formatPhone(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 10 || digits.length === 11 ? maskPhone(digits) : raw;
}

/** "1 vistoria" / "3 vistorias" — o plural sempre resolvido, nunca "vistoria(s)". */
export function pluralize(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Primeiro nome, para frases como "Carlos sera avisado". */
export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first ? first : null;
}

/** "Retirada" / "Devolução" / "Frota". */
export function kindLabel(kind: InspectionKind): string {
  return INSPECTION_KIND_LABELS[kind] ?? kind;
}

/** A palavra em minuscula, para "Vistoria de retirada" e o nome do PDF. */
export function kindWord(kind: InspectionKind): string {
  return kindLabel(kind).toLowerCase();
}

/** Marca + modelo ("Fiat Mobi Like 1.0"), ou `null` quando o servidor nao mandou nenhum. */
export function carName(item: {
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
}): string | null {
  const name = formatVehicleLabel(item.vehicleBrand, item.vehicleModel).trim();
  return name || null;
}

/** "2023 · Branco" — cada metade e opcional; `null` quando nao ha nenhuma. */
export function colorAndYear(item: {
  vehicleColor?: string | null;
  vehicleYear?: number | null;
}): string | null {
  const parts = [item.vehicleYear ? String(item.vehicleYear) : null, item.vehicleColor?.trim() || null]
    .filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Uma linha da lista, pronta para desenhar. */
export interface InspectionCardView {
  readonly id: string;
  readonly plate: string;
  readonly model: string | null;
  readonly driver: string | null;
  readonly kind: string;
  readonly date: string | null;
  /** `null` quando o servidor nao mandou a contagem — a linha omite, nao escreve zero. */
  readonly photos: { readonly got: number; readonly total: number; readonly incomplete: boolean } | null;
  readonly frontPhotoUrl: string | null;
  readonly status: InspectionListItem['status'];
  readonly rentalId: string | null;
  /** O veiculo e moto (V175); ausente/carro = `false`, o caminho de antes. */
  readonly motorcycle: boolean;
  /** A foto da frente; sem ela, o carro desenhado na cor e no modelo do veiculo. */
  readonly picture: VehicleThumbSource;
}

/**
 * "N de total" de uma linha.
 *
 * CARRO: `photoCount` sobre o roteiro da propria vistoria (`requiredTotalOf`): 14 numa de
 * antes das diagonais, 18 numa de hoje.
 *
 * MOTO: o total e a lista da propria vistoria (`requiredAngles`; sem ela, o catalogo da moto)
 * e o feito conta so as obrigatorias com foto — `photoCount` inclui as opcionais, e "14/12" ou
 * "completa" com a corrente faltando seriam mentira. Sem `capturedAngles`, `photoCount`
 * limitado ao total.
 */
export function photoProgress(
  item: Pick<
    InspectionListItem,
    'photoCount' | 'vehicleType' | 'requiredAngles' | 'capturedAngles'
  > &
    Partial<Pick<InspectionListItem, 'status'>>,
): { readonly got: number; readonly total: number; readonly incomplete: boolean } | null {
  if (typeof item.photoCount !== 'number') return null;
  if (!isMotorcycle(item.vehicleType)) {
    const carTotal = requiredTotalOf(item);
    return {
      got: item.photoCount,
      total: carTotal,
      incomplete: item.photoCount < carTotal,
    };
  }
  const total = requiredTotalOf(item);
  const required = item.requiredAngles?.length ? item.requiredAngles : catalogFor('MOTORCYCLE').required;
  const got = item.capturedAngles
    ? required.filter((angle) => item.capturedAngles?.includes(angle)).length
    : Math.min(item.photoCount, total);
  return { got, total, incomplete: got < total };
}

export function toCardView(item: InspectionListItem): InspectionCardView {
  const photos = photoProgress(item);
  return {
    id: item.id,
    plate: formatPlate(item.vehiclePlate?.trim(), { hyphen: false, empty: 'Veículo não identificado' }),
    model: carName(item),
    driver: item.driverName?.trim() || null,
    kind: kindLabel(item.kind),
    date: formatDate(item.performedAt),
    photos,
    frontPhotoUrl: item.frontPhotoUrl || null,
    status: item.status,
    rentalId: item.rentalId,
    motorcycle: isMotorcycle(item.vehicleType),
    picture: {
      photoUrl: item.frontPhotoUrl || null,
      type: item.vehicleType,
      model: item.vehicleModel,
      color: item.vehicleColor,
    },
  };
}

/** Um quadro da grade de 14: um angulo, com ou sem foto. */
export interface AngleFrame {
  readonly angle: string;
  readonly label: string;
  /** `true` quando o servidor tem uma foto deste angulo — com ou sem URL assinada. */
  readonly hasPhoto: boolean;
  /** `null` com `hasPhoto` = a foto existe e a assinatura dela falhou. */
  readonly signedUrl: string | null;
  /** Chave estavel da foto (nunca a URL). `null` sem foto. */
  readonly photoId: string | null;
  /** Quando a foto foi tirada, legivel (`dd/MM/yyyy HH:mm`). `null` sem foto ou sem data. */
  readonly takenAt: string | null;
  /** Linha da HORA sob a foto (`photo-stamp.ts`); `null` = foto antiga ou sem foto. */
  readonly when: string | null;
  /** Linha do LOCAL sob a foto; `null` = nao mostrar. */
  readonly where: string | null;
  /** O local falta: a linha vai em ambar, como no desenho. */
  readonly whereMissing: boolean;
  /** Link do mapa quando so ha a coordenada. */
  readonly mapUrl: string | null;
  /**
   * Foto OPCIONAL do roteiro (moto: banco, bau). Nao conta em "N de total" nem segura a
   * aprovacao sem foto; o rotulo ja vem marcado "(opcional)".
   */
  readonly optional: boolean;
}

/** O que diz qual roteiro desenhar. Ausente = carro, o caminho de antes. */
export interface FrameSet {
  readonly vehicleType?: string | null;
  readonly optionalAngles?: readonly string[] | null;
  /** O status da vistoria: decide o roteiro de carro quando ela nao tem retrato. */
  readonly status?: string | null;
}

/*
 * Apelidos legados: linhas gravadas antes das migracoes V62/V63 trazem `*_PANEL` onde hoje
 * se grava `*_TIRE`. Sem este mapa, uma vistoria antiga mostraria um quadro vazio de
 * "Pneu dianteiro esquerdo" e um quadro extra com o nome cru.
 */
const LEGACY: Readonly<Record<string, string>> = {
  FRONT_LEFT_PANEL: 'FRONT_LEFT_TIRE',
  FRONT_RIGHT_PANEL: 'FRONT_RIGHT_TIRE',
  REAR_LEFT_PANEL: 'REAR_LEFT_TIRE',
  REAR_RIGHT_PANEL: 'REAR_RIGHT_TIRE',
};

/**
 * Os quadros da vistoria: os angulos do roteiro, na ordem canonica, mais qualquer angulo
 * FORA da lista que tenha foto (o roteiro e configuravel por empresa) no fim.
 *
 * O roteiro que a vistoria retratou (`requiredAngles`) manda quando existe: uma empresa com
 * 12 angulos nao ve dois quadros vazios que ninguem pediu.
 */
export function buildFrames(
  photos: readonly InspectionPhoto[],
  requiredAngles: readonly string[] | null | undefined,
  locationEnabled = false,
  set: FrameSet = {},
): AngleFrame[] {
  const byAngle = new Map<string, InspectionPhoto>();
  for (const photo of photos) {
    byAngle.set(LEGACY[photo.angle] ?? photo.angle, photo);
  }

  if (isMotorcycle(set.vehicleType)) {
    return buildMotorcycleFrames(byAngle, requiredAngles, set.optionalAngles, locationEnabled);
  }

  const canonical = RENTAL_PHOTO_ANGLES.map((a) => a.value as string);
  // Sem retrato (a periodica de carro nasce sem): terminada antes das diagonais fica nos 14
  // de antes; em andamento, o roteiro de hoje.
  const required =
    requiredAngles && requiredAngles.length > 0
      ? requiredAngles.map((a) => LEGACY[a] ?? a)
      : carPhotoAnglesFor(byAngle.keys(), isFinished(set.status)).map((a) => a.value as string);
  const ordered = [...required].sort((a, b) => order(a, canonical) - order(b, canonical));
  const extras = [...byAngle.keys()].filter((a) => !ordered.includes(a));

  return [...ordered, ...extras].map((angle) => toFrame(angle, byAngle, locationEnabled, false));
}

/**
 * Os quadros da MOTO: as obrigatorias do retrato, as opcionais do tipo (sempre visiveis,
 * marcadas, com ou sem foto) e qualquer outro angulo com foto, tudo na ordem do roteiro.
 */
function buildMotorcycleFrames(
  byAngle: ReadonlyMap<string, InspectionPhoto>,
  requiredAngles: readonly string[] | null | undefined,
  optionalAngles: readonly string[] | null | undefined,
  locationEnabled: boolean,
): AngleFrame[] {
  // Reserva: moto sem lista usa o catalogo DA MOTO, nunca os 14 de carro.
  const catalog = catalogFor('MOTORCYCLE');
  const required = sortByMotorcycleRoute(
    requiredAngles && requiredAngles.length > 0 ? requiredAngles : catalog.required,
  );
  const optional = sortByMotorcycleRoute(
    (optionalAngles ?? catalog.optional).filter((a) => !required.includes(a)),
  );
  const extras = sortByMotorcycleRoute(
    [...byAngle.keys()].filter((a) => !required.includes(a) && !optional.includes(a)),
  );
  return [
    ...required.map((a) => toFrame(a, byAngle, locationEnabled, false)),
    ...optional.map((a) => toFrame(a, byAngle, locationEnabled, true)),
    ...extras.map((a) => toFrame(a, byAngle, locationEnabled, false)),
  ];
}

function toFrame(
  angle: string,
  byAngle: ReadonlyMap<string, InspectionPhoto>,
  locationEnabled: boolean,
  optional: boolean,
): AngleFrame {
  const photo = byAngle.get(angle) ?? null;
  const stamp = photoStamp(photo, locationEnabled);
  return {
    angle,
    label: optional ? slotLabel(angle, true) : angleLabel(angle),
    hasPhoto: photo !== null,
    signedUrl: photo?.signedUrl ?? null,
    photoId: photo?.id ?? null,
    takenAt: photo ? formatDateTime(photo.createdDate) : null,
    when: stamp.when,
    where: stamp.where,
    whereMissing: stamp.whereMissing,
    mapUrl: stamp.mapUrl,
    optional,
  };
}

function order(angle: string, canonical: readonly string[]): number {
  const index = canonical.indexOf(angle);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

/** A linha de apoio do hodometro, conforme o tipo e o que o servidor sabe. */
export interface OdometerView {
  /** `null` = o motorista ainda nao informou. */
  readonly value: string | null;
  readonly hint: string;
}

export function odometerView(detail: Inspection): OdometerView {
  const value = formatKm(detail.odometerKm);
  if (value === null) {
    return { value: null, hint: 'O motorista informa o hodômetro ao enviar as fotos.' };
  }

  const previous = formatKm(detail.previousOdometerKm);
  const driven = formatKm(detail.kmDriven);

  if (detail.kind === 'CHECKIN' && driven !== null && previous !== null) {
    return { value, hint: `${driven} rodados desde a retirada (${previous}).` };
  }
  if (previous !== null) {
    return { value, hint: `Último registro do veículo: ${previous}.` };
  }
  return { value, hint: '' };
}
