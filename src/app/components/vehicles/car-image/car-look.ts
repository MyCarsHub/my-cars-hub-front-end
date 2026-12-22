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

/**
 * O campo é livre ("Preto Ninja", "AZUL METALIZADO"): vale a PALAVRA da cor, na cor desenhada mais
 * próxima. Preto usa o grafite, que na tela se lê como preto. Fica branco o que não temos e o
 * campo que casa com duas linhas ("preto e branco"): melhor o carro padrão do que uma cor errada.
 */
const COLORS: readonly (readonly [CarColor, RegExp])[] = [
  ['silver', /\b(prata|pratead[oa]|cinza(?! (escur[oa]|grafite|chumbo)))\b/],
  ['graphite', /\b(pret[oa]|grafite|chumbo|cinza escur[oa])\b/],
  ['orange', /\blaranja\b/],
  ['blue', /\bazul\b/],
  [
    'white',
    /\b(branc[oa]|vermelh[oa]|vinho|grena|verde|amarel[oa]|bege|marrom|dourad[oa]|rosa|rox[oa]|fantasia)\b/,
  ],
];

/**
 * O cadastro não guarda a carroceria; o modelo diz. A primeira linha que casa vence, por isso o
 * nome comprido vem antes do curto. `null` = picape, que não tem desenho. Sedã é o padrão e só
 * aparece aqui quando divide o nome com outro carro.
 */
const BODIES: readonly (readonly [CarBody | null, RegExp])[] = [
  ['sedan', /\b(sedan?|sd|(onix|joy|ka) plus|hb ?20 ?s|focus fastback)\b/],
  [
    null,
    /\b(pick ?up|strada|saveiro|toro|montana|s ?10|hilux|ranger|oroch|amarok|frontier|l ?200|maverick|rampage)\b/,
  ],
  ['hatch', /\b(hatch|hatchback|hb)\b/],
  [
    'suv',
    /\b(suv|(corolla|yaris|t) ?cross|[chw]r ?v|(^|peugeot )[23]008|creta|tracker|kicks|nivus|taos|tiguan|tera|renegade|compass|commander|duster|captur|kardian|pulse|fastback|ecosport|territory|tucson|ix35|sportage|tiggo|aircross|cactus|basalt|rav4|equinox|song|yuan)\b/,
  ],
  [
    'hatch',
    /\b(onix|hb20|hb20x|argo|mobi|kwid|gol|polo|fox|up|sandero|stepway|ka|fiesta|focus|uno|palio|punto|celta|agile|etios|yaris|fit|march|clio|c3|208|picanto|i30|golf|dolphin)\b/,
  ],
];

/** Sem acento, minúsculas e um espaço entre palavras: "T-Cross" vira "t cross", "Ka+" "ka plus". */
function plain(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replaceAll('+', ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * O carro desenhado que representa o veículo, para `app-car-image`.
 *
 * `null` = não há desenho (moto, picape) e a tela fica com o ícone de hoje. A foto que o dono
 * enviou vem ANTES disto: só chame quando não há foto para mostrar.
 */
export function carLook(vehicle: CarLookSource): CarLook | null {
  if (vehicle.type === 'MOTORCYCLE') return null;
  const model = plain(vehicle.model);
  const color = plain(vehicle.color);
  const row = BODIES.find(([, names]) => names.test(model));
  const body = row ? row[0] : 'sedan';
  const [paint, another] = COLORS.filter(([, words]) => words.test(color));
  return body && { body, color: paint && !another ? paint[0] : 'white' };
}
