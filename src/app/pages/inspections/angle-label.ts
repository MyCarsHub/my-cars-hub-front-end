import {
  carPhotoAnglesFor,
  MOTORCYCLE_OPTIONAL_PHOTO_ANGLES,
  MOTORCYCLE_PHOTO_ANGLES,
  RENTAL_PHOTO_ANGLES,
} from '../../types/rental.types';

/**
 * Rótulo do ângulo EM PORTUGUÊS — o backend manda a chave, a pessoa lê o nome.
 *
 * ## Por que em português, e por que isto não é preferência de estilo
 *
 * Quem usa esta tela tem 35+ e quer facilidade; quem fotografa está de pé na
 * rua, com o celular na mão. "Front" e "Rear" numa tela brasileira obrigam a
 * pessoa a traduzir antes de saber qual lado do carro fotografar — e quem
 * aprova precisa reconhecer a foto sem decifrar o rótulo.
 *
 * ## A fonte é a lista que já existia
 *
 * Os nomes NÃO foram inventados aqui: vêm de `RENTAL_PHOTO_ANGLES`
 * (`types/rental.types.ts`), a lista canônica dos ângulos de carro que o produto já
 * mostrava no fluxo de aluguel. Vistoria e aluguel usam o MESMO vocabulário —
 * o `InspectionService` do backend importa o mesmo `RentalPhotoAngleEnum` —,
 * então inventar uma segunda tradução daria dois nomes ao mesmo ângulo em
 * telas vizinhas, que é exatamente o defeito que centralizar este helper
 * evitou.
 *
 * ## O que trafega NÃO muda
 *
 * Só o rótulo EXIBIDO é traduzido. A chave (`FRONT`, `BACK`, …) continua sendo
 * o que vai e volta da API, e é por ela que as fotos são indexadas.
 */
const LABELS: ReadonlyMap<string, string> = new Map([
  ...RENTAL_PHOTO_ANGLES.map(({ value, label }) => [value, label] as const),
  // Moto: as chaves que a moto divide com o carro (FRONT, ENGINE…) têm o MESMO nome nas
  // duas listas, então só as exclusivas da moto entram de fato aqui.
  ...MOTORCYCLE_PHOTO_ANGLES.map(({ value, label }) => [value, label] as const),
  ...MOTORCYCLE_OPTIONAL_PHOTO_ANGLES.map(({ value, label }) => [value, label] as const),
  /*
   * Apelidos LEGADOS: linhas gravadas antes das migrações V62/V63 ainda trazem
   * `*_PANEL` onde hoje se grava `*_TIRE` (o backend resolve os dois em
   * `RentalPhotoAngleEnum.LEGACY_ALIASES`). Uma vistoria antiga tem de mostrar
   * "Pneu dianteiro esquerdo", e não a chave crua.
   */
  ['FRONT_LEFT_PANEL', 'Pneu dianteiro esquerdo'] as const,
  ['FRONT_RIGHT_PANEL', 'Pneu dianteiro direito'] as const,
  ['REAR_LEFT_PANEL', 'Pneu traseiro esquerdo'] as const,
  ['REAR_RIGHT_PANEL', 'Pneu traseiro direito'] as const,
]);

/**
 * Ângulo desconhecido NÃO vira texto vazio nem quebra a tela: cai no
 * embelezamento da chave, que é o que esta função fazia para todos antes.
 *
 * O roteiro é configurável por empresa (`checklist/{companyId}`), então uma
 * chave fora da lista é possível — e nesse caso mostrar "Custom angle" é
 * melhor que mostrar nada ou adivinhar uma tradução errada.
 */
export function angleLabel(angle: string): string {
  const known = LABELS.get(angle);
  if (known) return known;

  const text = angle.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Posição do ângulo na ORDEM CANÔNICA do roteiro — a mesma de
 * `RENTAL_PHOTO_ANGLES`, que casa com o grid do PDF gerado pelo backend.
 *
 * ## Por que a ordem é do roteiro e não da data
 *
 * Dentro de uma vistoria há no máximo UMA foto por ângulo (índice único no
 * backend): refotografar SUBSTITUI, não acrescenta. Então não existe par
 * "versão velha / versão nova" para a data desempatar, e ordenar por
 * `createdDate` não destaca correção nenhuma — só embaralha o roteiro, e
 * embaralha diferente a cada vistoria.
 *
 * Quem aprova olha 14 fotos em sequência. Ordem previsível — frente, traseira,
 * laterais, pneus, painel — deixa a pessoa criar ritmo e PERCEBER O QUE FALTA.
 * Ordem por data obriga a ler o rótulo de cada uma para saber onde está.
 *
 * Ângulo fora da lista (o roteiro é configurável por empresa) vai para o FIM,
 * depois dos conhecidos, em vez de se intercalar numa posição arbitrária.
 */
export function angleOrder(angle: string): number {
  const index = RENTAL_PHOTO_ANGLES.findIndex(({ value }) => value === angle);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

/**
 * O veículo é moto. Tipo ausente (servidor anterior à V175) é o veículo de antes: carro.
 * É o ÚNICO teste de tipo das telas de vistoria — carro segue exatamente o caminho de antes.
 */
export function isMotorcycle(vehicleType: string | null | undefined): boolean {
  return vehicleType === 'MOTORCYCLE';
}

/** Sufixo do rótulo de uma foto opcional: aparece em todo quadro, botão e leitor de tela. */
export const OPTIONAL_LABEL_SUFFIX = ' (opcional)';

/** O rótulo exibido: o nome do ângulo, marcado quando a foto é opcional. */
export function slotLabel(angle: string, optional: boolean): string {
  return optional ? `${angleLabel(angle)}${OPTIONAL_LABEL_SUFFIX}` : angleLabel(angle);
}

/** A ordem do roteiro da MOTO: obrigatórias e depois opcionais (`InspectionPhotoSetEnum`). */
const MOTORCYCLE_ROUTE: readonly string[] = [
  ...MOTORCYCLE_PHOTO_ANGLES.map(({ value }) => value),
  ...MOTORCYCLE_OPTIONAL_PHOTO_ANGLES.map(({ value }) => value),
];

/**
 * Ordena ângulos pelo roteiro da moto. `requiredAngles` chega em ordem ALFABÉTICA (é como
 * o servidor guarda o retrato); a moto foi desenhada para ser fotografada na ordem do
 * roteiro, como o laudo a imprime. Ângulo fora do roteiro vai para o fim, na ordem em que veio.
 */
export function sortByMotorcycleRoute(angles: readonly string[]): string[] {
  const position = (angle: string): number => {
    const index = MOTORCYCLE_ROUTE.indexOf(angle);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...angles].sort((a, b) => position(a) - position(b));
}

/**
 * O mesmo para o CARRO: o retrato tambem chega em ordem alfabetica, e o motorista fotografa
 * na ordem do roteiro (os 4 lados, as 4 diagonais, os pneus...), a mesma do laudo e do detalhe.
 */
export function sortByCarRoute(angles: readonly string[]): string[] {
  const route: readonly string[] = RENTAL_PHOTO_ANGLES.map(({ value }) => value);
  const position = (angle: string): number => {
    const index = route.indexOf(angle);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...angles].sort((a, b) => position(a) - position(b));
}

/** As chaves do CATALOGO do tipo, na ordem do roteiro. Espelho de `InspectionPhotoSetEnum`. */
export interface AngleCatalog {
  readonly required: readonly string[];
  readonly optional: readonly string[];
}

const CAR_CATALOG: AngleCatalog = {
  required: RENTAL_PHOTO_ANGLES.map(({ value }) => value),
  optional: [],
};

const MOTORCYCLE_CATALOG: AngleCatalog = {
  required: MOTORCYCLE_PHOTO_ANGLES.map(({ value }) => value),
  optional: MOTORCYCLE_OPTIONAL_PHOTO_ANGLES.map(({ value }) => value),
};

/**
 * O catalogo do tipo — so a RESERVA para quando a vistoria nao trouxe a propria lista.
 *
 * A regra de reserva e uma so: moto nunca cai no roteiro de carro. O de carro vale para
 * `CAR` e para a vistoria LEGADA, sem tipo nenhum.
 */
export function catalogFor(vehicleType: string | null | undefined): AngleCatalog {
  return isMotorcycle(vehicleType) ? MOTORCYCLE_CATALOG : CAR_CATALOG;
}

/**
 * Quantas fotos OBRIGATORIAS as FRASES e contagens dizem.
 *
 * A lista da propria vistoria manda quando existe: desde as diagonais (V186) o carro tem
 * vistorias de 14 e de 18, e um total fixo diria "14 de 18" numa vistoria completa de antes.
 * Sem lista, CARRO (e vistoria sem tipo) segue {@link carPhotoAnglesFor}: terminada antes das
 * diagonais, 14; MOTO, o catalogo da moto. Moto nunca le o total de carro.
 */
export function requiredTotalOf(inspection: {
  readonly vehicleType?: string | null;
  readonly requiredAngles?: readonly string[] | null;
  readonly capturedAngles?: readonly string[] | null;
  readonly status?: string | null;
}): number {
  const own = inspection.requiredAngles ?? [];
  if (own.length > 0) return own.length;
  if (!isMotorcycle(inspection.vehicleType)) {
    return carPhotoAnglesFor(inspection.capturedAngles ?? [], isFinished(inspection.status)).length;
  }
  return MOTORCYCLE_CATALOG.required.length;
}

/** A vistoria ja saiu das maos de quem fotografa (enviada, aprovada ou recusada). */
export function isFinished(status: string | null | undefined): boolean {
  return !!status && status !== 'PENDING';
}
