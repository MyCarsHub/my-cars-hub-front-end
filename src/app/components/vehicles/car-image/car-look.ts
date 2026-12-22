import type { VehicleType } from '../../../types/vehicle.types';

export type CarBody = 'sedan' | 'hatch' | 'suv';
export type CarColor = 'white' | 'silver' | 'graphite' | 'orange' | 'blue';

/** Qual dos nossos carros desenhados representa um veículo. */
export interface CarLook {
  readonly body: CarBody;
  readonly color: CarColor;
}

/** O que a tela sabe do veículo. O que faltar vira o carro padrão: sedã, branco. */
export interface CarLookSource {
  readonly type?: VehicleType | null;
  readonly model?: string | null;
  readonly color?: string | null;
}

/**
 * Qualquer um dos nomes da lista, como palavra inteira. Os nomes se separam só por vírgula MAIS
 * espaço (ou quebra de linha); vírgula colada faz parte da expressão. O espaço dentro do nome é um
 * separador opcional: `t cross` acha "T-Cross" e "TCROSS". Espaço obrigatório se escreve `\\s`.
 */
function anyOf(names: string): RegExp {
  return new RegExp(`\\b(${names.split(/,\s+/).join('|').replaceAll(' ', ' ?')})(?!\\w)`);
}

/**
 * O campo é livre ("Preto Ninja", "AZUL METALIZADO"): vale a PALAVRA da cor, na cor desenhada mais
 * próxima. Preto usa o grafite, que na tela se lê como preto. A linha `white` também guarda as
 * cores que não temos. Fica branco quem não casa com nenhuma linha ou casa com duas ("preto e
 * branco"): melhor o carro padrão do que uma cor errada.
 */
const COLORS: readonly (readonly [CarColor, RegExp])[] = [
  ['graphite', anyOf('pret[oa], negr[oa], black, gra(f|ph)ite, chumbo, cinza.*\\besc(ur[oa])?')],
  [
    'silver',
    anyOf('prata, pratead[oa], silver, cinza(?!.*\\b(esc(ur[oa])?|gra(f|ph)ite|chumbo)\\b)'),
  ],
  ['orange', anyOf('laranja, orange')],
  ['blue', anyOf('azul, blue')],
  [
    'white',
    anyOf(`branc[oa], white, vermelh[oa], red, vinho, bordo, bordeaux, grena, verde, amarel[oa], bege,
      creme, marrom, castanh[oa], dourad[oa], bronze, cobre, champagne, champanhe, rosa, pink,
      rox[oa], violeta, lilas, salmao, (?<!azul )turquesa, (^|e )perola, fantasia`),
  ],
];

/** 2008 também é ano: sem a marca, só é o Peugeot sozinho, com o motor ("1.6") ou com a versão. */
const PEUGEOT_TRIMS =
  'active|allure|crossway|feline|griffe|gt|roadtrip|roland|skywalker|style|thp|turbo';

/**
 * O cadastro não guarda a carroceria; o modelo diz, quase sempre na grafia da FIPE ("ONIX SED.
 * Plus"). A primeira linha que casa vence: `null` é picape ou furgão, que não tem desenho; depois
 * a carroceria escrita por extenso; por fim o nome do carro. Sedã é o padrão, então só entra aqui
 * o sedã que traz o nome de outro carro.
 */
const BODIES: readonly (readonly [CarBody | null, RegExp])[] = [
  [
    null,
    anyOf(`pick up, p up, picape, furg\\w*, strada, saveiro, toro, montana, (?<!hb 20 )s 10,
      hilux(?! sw), ranger, oroch, amarok, frontier, l 200, triton, maverick, rampage, titano, ram,
      ^[123]500, classic (laramie|r t), dakota, silverado, f (100|150|250|1000), courier, hoggar,
      shark, gladiator, poer, tasman, hunter, fiorino, kombi, doblo, kangoo, partner, berlingo,
      ducato, scudo, (?<!\\be\\s)boxer, expert, jumper, jumpy, master, trafic, transit, hiace,
      besta, bongo, h 100, hr(?! v)`),
  ],
  [
    'sedan',
    anyOf(`sed, seda, sedan\\w*, sd, onix.*\\bplus, (joy|ka) plus, (onix|ka)\\+\\d*, hb 20 s,
      focus fastback, polo classic, logan, voyage`),
  ],
  ['hatch', anyOf('hat, hatch, hatchback, hb, cruze sport\\d?')],
  [
    'suv',
    anyOf(`suv, (corolla|yaris|eclipse|t) cross, [chwz]r v, sw4, hilux sw 4, peugeot (e )?[235]008,
      ^(e )?[235]008(?=$|\\s\\d\\s\\d|\\s(${PEUGEOT_TRIMS})), creta, tracker, kicks, kait, nivus,
      taos, tiguan, tera, renegade, compass, commander, duster, captur, kardian, boreal, pulse,
      fastback, eco sport, territory, tucson, ix 35, sportage, sorento, santa fe, tiggo\\w*,
      aircross\\w*, cactus, basalt, rav 4, equinox, trailblazer, blazer, captiva, song, yuan, haval,
      asx, outlander, pajero, forester, xv`),
  ],
  [
    'hatch',
    anyOf(`onix, hb20, hb20x, argo, mobi, kwid, gol, polo, fox, up, sandero, stepway, ka, fiesta,
      focus, uno, palio, punto, celta, agile, etios, yaris, fit, march, clio, c3, 208, picanto, i30,
      golf, dolphin`),
  ],
];

/** Sem acento, minúsculas e um espaço entre palavras; só o "+" fica, porque separa "Ka+" de "Ka". */
function plain(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim();
}

/**
 * O carro desenhado que representa o veículo, para `app-car-image`.
 *
 * `null` = não há desenho (moto, picape, furgão): a tela mostra o ícone do veículo. A foto que o
 * dono enviou vem ANTES disto: só chame quando não há foto para mostrar.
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
