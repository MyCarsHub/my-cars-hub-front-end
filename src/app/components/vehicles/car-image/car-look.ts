import type { VehicleType } from '../../../types/vehicle.types';

export type CarBody = 'sedan' | 'hatch' | 'suv';
export type CarColor = 'white' | 'silver' | 'graphite' | 'orange' | 'blue';

/** Qual dos nossos carros desenhados representa um veículo. */
export interface CarLook {
  readonly body: CarBody;
  readonly color: CarColor;
}

/** O que o app sabe do veículo. A lista não traz a cor, e aí o carro sai branco. */
export interface CarLookSource {
  readonly type?: VehicleType | null;
  readonly model?: string | null;
  readonly color?: string | null;
}

/** Acabamento de pintura: não muda a cor. */
const FINISH = /\b(metalic[oa]|perolizad[oa]|solid[oa]|fosc[oa]|brilhante)\b/g;

/**
 * A cor do cadastro na cor desenhada mais próxima: preto usa o grafite, que na tela se lê como
 * preto, e todo azul usa o nosso azul. O que não está aqui (sem cor, vermelho, verde, amarelo,
 * duas cores no mesmo campo) fica branco: melhor o carro padrão do que uma cor errada.
 */
const COLORS: ReadonlyMap<string, CarColor> = new Map<string, CarColor>([
  ['prata', 'silver'],
  ['prateado', 'silver'],
  ['prateada', 'silver'],
  ['cinza', 'silver'],
  ['cinza claro', 'silver'],
  ['cinza prata', 'silver'],
  ['preto', 'graphite'],
  ['preta', 'graphite'],
  ['grafite', 'graphite'],
  ['chumbo', 'graphite'],
  ['cinza escuro', 'graphite'],
  ['cinza grafite', 'graphite'],
  ['cinza chumbo', 'graphite'],
  ['laranja', 'orange'],
  ['azul', 'blue'],
  ['azul claro', 'blue'],
  ['azul celeste', 'blue'],
  ['azul escuro', 'blue'],
  ['azul marinho', 'blue'],
]);

/**
 * O cadastro não guarda a carroceria; o modelo diz. A primeira regra que casa vence, então a
 * palavra escrita ("Sedan", "Hatch") e os nomes compostos vêm antes do nome curto. Sedã é o
 * padrão, por isso só aparece aqui quando divide o nome com um hatch.
 */
const BODIES: readonly (readonly [CarBody, RegExp])[] = [
  ['sedan', /\b(sedan?|onix plus)\b/],
  ['hatch', /\b(hatch|hatchback)\b/],
  [
    'suv',
    /\b(suv|creta|tracker|kicks|t cross|hr v|wr v|cr v|nivus|taos|tiguan|renegade|compass|commander|duster|captur|kardian|pulse|fastback|ecosport|territory|tucson|ix35|sportage|corolla cross|tiggo|aircross|basalt|rav4)\b/,
  ],
  [
    'hatch',
    /\b(onix|hb20|hb20x|argo|mobi|kwid|gol|polo|fox|up|sandero|stepway|ka|uno|palio|punto|celta|agile|etios|yaris|fit|march|c3|208|picanto|i30|golf|dolphin)\b/,
  ],
];

/** Sem acento, minúsculas e um espaço entre palavras: "T-Cross" vira "t cross". */
function plain(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * O carro desenhado que representa o veículo, para `app-car-image`.
 *
 * `null` = não há desenho (moto) e a tela fica com o ícone de hoje. A foto que o dono enviou
 * vem ANTES disto: só chame quando não há foto para mostrar.
 */
export function carLook(vehicle: CarLookSource): CarLook | null {
  if (vehicle.type === 'MOTORCYCLE') return null;
  const model = plain(vehicle.model);
  const color = plain(vehicle.color).replace(FINISH, '').replace(/ +/g, ' ').trim();
  return {
    body: BODIES.find(([, names]) => names.test(model))?.[0] ?? 'sedan',
    color: COLORS.get(color) ?? 'white',
  };
}
