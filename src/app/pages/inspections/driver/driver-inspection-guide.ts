import { InjectionToken } from '@angular/core';
import { INSPECTION_ODOMETER_MAX_KM } from '../../../types/inspection.types';
import { formatPtBrNumber } from '../../../utils/ptbr-number';
import type { CarCorner } from './car-corner-diagram';

/**
 * Where the inspection screens live. Production is always `/vistorias`; the local demo mounts
 * the same pages under another prefix and provides its own value, so every link the driver
 * screens build stays inside the tree that rendered them.
 */
export const INSPECTIONS_ROOT = new InjectionToken<string>('INSPECTIONS_ROOT', {
  providedIn: 'root',
  factory: () => '/vistorias',
});

/** What the guided capture tells the driver for one angle: what to frame and how. */
export interface AngleGuide {
  /** Completes "Enquadre … dentro das marcas". */
  readonly frame: string;
  readonly tip: string;
  /** Diagonal photos (V186): the corner the car-from-above drawing marks. */
  readonly corner?: CarCorner;
}

const TIRE: AngleGuide = {
  frame: 'o pneu e a roda',
  tip: 'Chegue perto até o pneu e a roda ocuparem o quadro.',
};

/** The owner's prototype copy, per angle code of the server's script. */
const GUIDES: Readonly<Record<string, AngleGuide>> = {
  FRONT: {
    frame: 'a frente do carro',
    tip: 'Fique a uns 3 metros, de frente, com o carro inteiro no quadro.',
  },
  BACK: {
    frame: 'a traseira do carro',
    tip: 'Fique a uns 3 metros, atrás do carro, com a placa visível.',
  },
  LEFT: {
    frame: 'a lateral esquerda',
    tip: 'Posicione-se de lado e enquadre do para-choque dianteiro ao traseiro.',
  },
  RIGHT: {
    frame: 'a lateral direita',
    tip: 'Posicione-se do outro lado e enquadre o carro inteiro.',
  },
  // Diagonais (V186): o canto entre a frente ou a traseira e uma lateral.
  FRONT_LEFT_CORNER: {
    frame: 'a frente e a lateral esquerda',
    tip: 'Fique no canto da frente, do lado esquerdo, a uns 3 metros. A frente e a lateral esquerda aparecem juntas na foto.',
    corner: 'FRONT_LEFT',
  },
  FRONT_RIGHT_CORNER: {
    frame: 'a frente e a lateral direita',
    tip: 'Fique no canto da frente, do lado direito, a uns 3 metros. A frente e a lateral direita aparecem juntas na foto.',
    corner: 'FRONT_RIGHT',
  },
  REAR_LEFT_CORNER: {
    frame: 'a traseira e a lateral esquerda',
    tip: 'Fique no canto de trás, do lado esquerdo, a uns 3 metros. A traseira e a lateral esquerda aparecem juntas na foto.',
    corner: 'REAR_LEFT',
  },
  REAR_RIGHT_CORNER: {
    frame: 'a traseira e a lateral direita',
    tip: 'Fique no canto de trás, do lado direito, a uns 3 metros. A traseira e a lateral direita aparecem juntas na foto.',
    corner: 'REAR_RIGHT',
  },
  FRONT_LEFT_TIRE: TIRE,
  FRONT_RIGHT_TIRE: TIRE,
  REAR_LEFT_TIRE: TIRE,
  REAR_RIGHT_TIRE: TIRE,
  ENGINE: { frame: 'o motor', tip: 'Abra o capô e fotografe o motor por cima, com boa luz.' },
  TRUNK: { frame: 'o porta-malas', tip: 'Abra o porta-malas e fotografe o interior inteiro.' },
  DASHBOARD: {
    frame: 'o painel',
    tip: 'Ligue o carro e fotografe o painel com os avisos visíveis.',
  },
  ODOMETER: {
    frame: 'os números do hodômetro',
    tip: 'Foto nítida dos quilômetros. Os números precisam estar legíveis.',
  },
  FRONT_SEAT: {
    frame: 'os bancos da frente',
    tip: 'Fotografe os bancos da frente pela porta aberta.',
  },
  REAR_SEAT: {
    frame: 'o banco de trás',
    tip: 'Fotografe o banco traseiro inteiro pela porta aberta.',
  },
};

/**
 * The motorcycle's copy (V175), per angle of its script. A car angle is never looked up here:
 * a motorcycle inspection only carries motorcycle angles, and an unknown one falls back to
 * the label sentence below like any other.
 */
const MOTORCYCLE_GUIDES: Readonly<Record<string, AngleGuide>> = {
  FRONT: {
    frame: 'a frente da moto',
    tip: 'Fique a uns 2 metros, de frente, com a moto inteira no quadro.',
  },
  BACK: {
    frame: 'a traseira da moto',
    tip: 'Fique a uns 2 metros, atrás da moto, com a placa visível.',
  },
  LEFT: {
    frame: 'a lateral esquerda',
    tip: 'Posicione-se de lado e enquadre a moto inteira, da roda da frente à de trás.',
  },
  RIGHT: {
    frame: 'a lateral direita',
    tip: 'Posicione-se do outro lado e enquadre a moto inteira.',
  },
  FRONT_WHEEL: {
    frame: 'o pneu dianteiro',
    tip: 'Chegue perto até o pneu e a roda da frente ocuparem o quadro.',
  },
  REAR_WHEEL: {
    frame: 'o pneu traseiro',
    tip: 'Chegue perto até o pneu e a roda de trás ocuparem o quadro.',
  },
  ENGINE: { frame: 'o motor', tip: 'Fotografe o motor pela lateral, com boa luz.' },
  CHAIN: {
    frame: 'a corrente e a relação',
    tip: 'Agache ao lado da roda de trás e fotografe a corrente e a coroa.',
  },
  EXHAUST: {
    frame: 'o escapamento',
    tip: 'Fotografe o escapamento inteiro, da saída do motor até a ponteira.',
  },
  HANDLEBAR: {
    frame: 'o guidão',
    tip: 'Fotografe o guidão de frente, com as manetes e os dois retrovisores.',
  },
  DASHBOARD: {
    frame: 'o painel',
    tip: 'Ligue a moto e fotografe o painel com os avisos visíveis.',
  },
  ODOMETER: GUIDES['ODOMETER'],
  SEAT: {
    frame: 'o banco',
    tip: 'Foto opcional. Fotografe o banco inteiro, de cima.',
  },
  TOP_CASE: {
    frame: 'o baú ou a bag',
    tip: 'Foto opcional. Fotografe o baú ou a bag de entrega, se a moto tiver.',
  },
};

/**
 * The guide for an angle. The script is configurable per company, so an angle the prototype
 * never named still gets a sentence built from its label instead of an empty hint.
 *
 * `vehicleType` picks the copy: `MOTORCYCLE` reads the motorcycle's; anything else (absent
 * included) is the car's, exactly as before.
 */
export function angleGuide(
  angle: string,
  label: string,
  vehicleType: string | null = null,
): AngleGuide {
  const guides = vehicleType === 'MOTORCYCLE' ? MOTORCYCLE_GUIDES : GUIDES;
  return (
    guides[angle] ?? {
      frame: label.toLowerCase(),
      tip: `Fotografe ${label.toLowerCase()} com boa luz e sem reflexo.`,
    }
  );
}

/**
 * Keeps only digits (at most 7) and writes them with the pt-BR thousands dot: `42.318`.
 * Whatever follows a decimal comma is dropped: a pasted `42.318,5` is 42.318 km, never 423.185.
 */
export function maskKm(raw: string): string {
  const digits = raw.split(',')[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);
  return digits === '' ? '' : formatPtBrNumber(Number(digits), 0);
}

/**
 * A pasted odometer reading: its decimal part is dropped, whichever separator it uses — a
 * comma anywhere, or a dot followed by 1 or 2 digits at the end ("42318.5", "42.318,50").
 * A dot followed by 3 digits is a thousands dot ("42.318") and stays a thousands dot.
 */
export function pastedKm(text: string): string {
  const whole = text.trim().split(',')[0].replace(/\.\d{1,2}$/, '');
  return maskKm(whole);
}

/** The masked text back to an integer; `null` when there is nothing to read. */
export function parseKm(masked: string): number | null {
  const digits = masked.replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
}

/**
 * Why an odometer reading cannot be sent, or `null` when it can. The lower bound is the
 * vehicle's last record (the prototype's rule); the upper bound is the server's ceiling.
 */
export function kmProblem(km: number | null, previousKm: number | null): string | null {
  if (km === null) return 'Informe a quilometragem do hodômetro.';
  if (km < 1) return 'O hodômetro precisa ser maior que zero.';
  if (km > INSPECTION_ODOMETER_MAX_KM) {
    return 'Esse valor passa do limite de 5.000.000 km. Confira o número.';
  }
  if (previousKm !== null && km < previousKm) {
    return (
      `O valor é menor que o último registro (${formatPtBrNumber(previousKm, 0)} km). ` +
      'Confira o número no painel.'
    );
  }
  return null;
}
