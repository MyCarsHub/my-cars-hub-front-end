import { describe, expect, it } from 'vitest';

import { type CarBody, type CarColor, carLook } from './car-look';

const bodyOf = (model: string) => carLook({ type: 'CAR', model })?.body ?? null;
const colorOf = (color: string) => carLook({ type: 'CAR', color })?.color;

/** Mostra de uma vez todos os nomes que saíram errados, e como saíram. */
function wrong<T>(names: string[], look: (name: string) => T, expected: T) {
  return names.map((name) => [name, look(name)] as const).filter(([, got]) => got !== expected);
}

describe('carLook', () => {
  it('sem dado nenhum é o sedã branco', () => {
    const standard = { body: 'sedan', color: 'white' };
    expect(carLook({})).toEqual(standard);
    expect(carLook({ type: 'CAR', model: null, color: null })).toEqual(standard);
    expect(carLook({ type: 'CAR', model: '  ', color: '' })).toEqual(standard);
    expect(carLook({ type: 'CAR', model: 'Modelo que não existe', color: '?' })).toEqual(standard);
  });

  it('moto não tem desenho: `null`, e a tela fica com o ícone', () => {
    expect(carLook({ type: 'MOTORCYCLE', model: 'CG 160', color: 'Azul' })).toBeNull();
  });

  it.each<[CarColor, string[]]>([
    ['white', ['Branco', 'BRANCA', 'Branco perolado', 'White']],
    ['silver', ['Prata', 'prateado', 'Prateada', 'Prata metalizado', 'Cinza', 'Cinza médio']],
    ['graphite', ['Preto', 'PRETA', 'Preto Ninja', 'Preto perolado', 'Preto metálico', 'Negro']],
    ['graphite', ['Black', 'Grafite', 'Graphite', 'Chumbo', 'cinza grafite', 'Cinza Graphite']],
    ['graphite', ['CINZA CHUMBO', 'Cinza-escuro', 'Cinza escura', 'Cinza esc.']],
    ['graphite', ['Cinza metálico escuro', 'Cinza muito escuro', 'Preto Ouro Negro']],
    ['orange', ['LARANJA', 'Laranja metálico']],
    ['blue', ['Azul', 'Azul royal', 'Azul petróleo', 'Azul metalizado', ' azul  claro ']],
    ['blue', ['Azul escuro', 'Azul-marinho', 'Azul turquesa']],
  ])('é %s a cor de %j', (expected, colors) => {
    expect(wrong(colors, colorOf, expected)).toEqual([]);
  });

  it.each([
    ['cor que não temos', ['Vermelho', 'VERMELHA', 'Vinho', 'Verde', 'Amarelo', 'Bege', 'Marrom']],
    ['duas cores', ['Preto e branco', 'Preto e prata', 'Prata/Preto', 'Azul e preto']],
    ['duas cores', ['Cinza e preto', 'Cinza e azul escuro', 'Black/White']],
    ['uma que não temos', ['Vermelho e preto', 'Preta/amarela', 'Bordô e preto', 'Bronze/preto']],
    ['uma que não temos', ['Champagne e preto', 'Cobre/Preto', 'Creme/Preto', 'Violeta e preto']],
    ['uma que não temos', ['Turquesa e preto', 'Champanhe e prata', 'Lilás/preto']],
    [
      'uma que não temos',
      ['Pérola e preto', 'Preto e pérola', 'Bordeaux e preto', 'Preto/dourado'],
    ],
    ['texto que não é cor', ['Fantasia', 'não sei', 'Azulejo', 'Fresco']],
  ])('fica branco, nunca uma cor errada: %s', (_, colors) => {
    expect(wrong(colors, colorOf, 'white')).toEqual([]);
  });

  /** O formulário grava o nome da FIPE em `model`: esta é a grafia que mais chega aqui. */
  it.each<[string, CarBody | null, string[]]>([
    [
      'sedã abreviado',
      'sedan',
      [
        'ONIX SED. Plus PREM. 1.0 12V TB Flex Aut',
        'ONIX SD. P. PR. MIDNIGHT 1.0 TB Flex Aut',
        'YARIS XL Plus Con. Sed. 1.5 Flex 16V Aut',
        'YARIS XL Plus T. Sed. 1.5 Flex 16V Aut.',
        'YARIS XLS Connect Sed. 1.5 Flex 16V Aut.',
        'ETIOS PLATINUM Sed. 1.5 Flex 16V 4p Aut.',
        'ETIOS PLATINUM Sed. 1.5 Flex 16V 4p Mec.',
        'ETIOS XS Sedan1.5 Flex 16V 4p Mec.',
        'Polo Sed. COMFORT. 1.6 Mi Tot. Flex 8v',
        'Polo Sed./Sed. COMF. 2.0/2.0 Flex 8V 4p',
        'Polo Sed.COMFORT. I MOTION 1.6 T.Flex 4p',
        'Fiesta Sed. 1.6 8V Flex 4p',
        'Fiesta Sed. Personnalité 1.0 8V 4p',
        'Fiesta Sed. Supercharger 1.0 8V 4p',
        'Fiesta Sed. TI./TI.Plus1.6 16V Flex Aut.',
        'Focus Ghia Sed. 2.0 16V/ 2.0 16V Flex 4p',
        'Focus Ghia Sed. 2.0 16V/2.0 16V Flex Aut',
        'Focus Sed. TI./TI.Plus 2.0 16V Flex  Aut',
        'Clio Sed RT/ Privilège/ Botic 1.6 16V 4p',
        'Clio Sed. Alizé 1.6/ 1.6 Hi-Flex 16v 4p',
        'Clio Sed. Authentique Hi-Flex 1.0 16V 4p',
        'Clio Sed. Authentique Hi-Flex 1.6 16V 4p',
        'Clio Sed. Expression Hi-Flex 1.0 16V 4p',
        'Clio Sed. Hi-Flex/Exp.Hi-Flex 1.6 16V 4p',
        'Clio Sed. Privilège Hi-Flex 1.0 16V 4p',
        'Clio Sed. Privilège Hi-Flex 1.6 16V 4p',
        'Clio Sed.RL/Auth.1.0/1.0 Hi-Power 16V 4p',
        'Clio Sed.RN/Alizé/Botic./Exp.1.0 Hi-Pow.',
        'Clio Sed.RT/Privil.1.0/1.0 Hi-Pow.16V 4p',
      ],
    ],
    [
      'sedã com nome de hatch na versão',
      'sedan',
      [
        'Ka+ Sedan 1.0 SE/SE PLUS TiVCT Flex 4p',
        'JOY Plus Black Ed.1.0 8V 4p Flex Mec.',
        'Focus Fastback SE/SE PLUS 2.0 Flex Aut.',
        'Polo Classic 1.0 Mi 16v  65cv 4p',
        'LOGAN Expres./Exp. UP Hi-Flex 1.0 16V 4p',
        'VOYAGE C/CL/Fox 1.6',
        'CRUZE LT 1.4 16V Turbo Flex 4p Aut.',
      ],
    ],
    [
      'hatch',
      'hatch',
      [
        'Ka 1.0 SE/SE Plus TiVCT Flex 5p',
        'Fiesta SE Plus 1.6 16V Flex Aut. 5p',
        'Dolphin Plus (Elétrico)',
        'HB20 Comfort Plus 1.0 TB Flex 12V Aut.',
        'JOY Hatch 1.0 8V Flex 5p Mec.',
        'Corsa Hat. Joy 1.0/ 1.0 FlexPower 8V 5p',
        'CRUZE HB Sport LT 1.8 16V FlexP. 5p Aut',
        'CRUZE Sport LT 1.4 16V TB Flex 5p Aut.',
        'up! cross 1.0 T. Flex 12V 5p',
        'ETIOS CROSS 1.5 Flex 16V 5p Aut.',
        'e-208 GT 5p Aut. (Elétrico)',
      ],
    ],
    [
      'SUV',
      'suv',
      [
        '2008 Allure 1.6 Flex 16V 5p Aut.',
        '3008 Roland Garros 1.6 Turbo 16V 5p',
        '5008 Griffe Pack 1.6 Turbo 16V 5p Aut.',
        'e-2008 GT 5p Aut. ( Elétrico)',
        'Hilux SW4 SRX 2.8 TB 4x4 Diesel Aut.',
        'AIRCROSS7 Shine 1.0 Turbo Flex Aut.',
        'C4 CACTUS FEEL 1.6 16V Flex Aut.',
        'EcoSport FREESTYLE PLUS 1.5 Flex 5p Aut.',
        'Tiggo 5X PRO 1.5 Turbo Flex Aut.',
        'Creta Pulse Plus 1.6 16V Flex Aut.',
        'Fastback Audace 1.0 200 T. Flex Aut',
        'Eclipse Cross HPE 1.5 16V TB 165cv Aut.',
        'ZR-V Touring 2.0 16V Aut.',
      ],
    ],
    [
      'picape e furgão',
      null,
      [
        'S10 P-Up Advantage 2.4 MPFI F.Power CS',
        'Strada Freedom 1.3 Flex 8V  CS Plus',
        'DUSTER OROCH Express 1.6 Flex 16V Mec.',
        'Saveiro CROSS 1.6 T.Flex 16V CD',
        'Corsa Pick-Up Sport 1.6 MPFI',
        '1500 Laramie 5.7 V8 4x4 Aut.',
        '2500 Laramie 6.7 TDI CD 4x4 Diesel',
        '3500 Laramie 6.7 TDI CD 4x4 Diesel',
        'CLASSIC LARAMIE 5.7 CD V8 4X4 Aut.',
        'Titano Volcano 2.2 16V 4x4 TB Die. Aut.',
        'SHARK GS 1.5 16V 4x4 Aut. (Híbrido)',
        'Gladiator Rubicon 3.6 V6 284 cv',
        'Uno Furgão 1.3 mpi Fire/ Fire Flex 8V',
        'Kombi Furgão 1.4 Mi Total Flex 8V',
        'HR 2.5 TCI Diesel (RS/ RD)',
      ],
    ],
  ])('na grafia da FIPE: %s', (_, expected, models) => {
    expect(wrong(models, bodyOf, expected)).toEqual([]);
  });

  /** Quem digita: separador opcional, nome comprido antes do curto, ano solto no meio. */
  it.each<[CarBody | null, string[]]>([
    ['suv', ['T-Cross Sense', 'TCROSS', 'HR-V EX', 'HRV', 'CR-V', 'CRV', 'WR-V', 'WRV EXL']],
    ['suv', ['Corolla Cross XRE', 'Yaris Cross', 'C3 Aircross', 'C4 Cactus', 'C4-CACTUS']],
    ['suv', ['2008', '3008 GT', 'Peugeot 2008', 'I/PEUGEOT 2008 GRIFFE', 'E-2008', 'e 2008']],
    ['suv', ['Tera', 'Equinox', 'Song Plus', 'Yuan', 'RAV-4', 'RAV4', 'Eco Sport', 'Ecosport']],
    ['suv', ['IX 35', 'ix35', 'TIGGO5X', 'Tiggo 7', 'SW4', 'Hilux SW4', 'Hilux SW-4']],
    ['hatch', ['Fiesta 1.6', 'Focus', 'Clio', 'Dolphin Mini', 'City Hatch EXL', 'YARIS HB XL']],
    ['hatch', ['HB20 Sense', 'HB20X', 'HB 20', 'Up! TSI', 'C3 Live', 'Ka SE Plus', 'Onix 2008']],
    ['suv', ['2008 THP', '2008 Feline', '2008 Turbo', '2008 1.6', 'Forester 2.0 e-Boxer']],
    ['suv', ['XV 2.0 AWD e-Boxer']],
    ['hatch', ['Gol 2008', '2008 Gol', 'Palio 2008', '2008/2009 Palio', 'Cruze Sport6']],
    ['hatch', ['Onix LT + kit gás', 'Onix hatch + GNV']],
    ['sedan', ['Ka Plus', 'Ford Ka Plus 2020', 'Ka+1.5', 'Onix+1.0']],
    [null, ['2020 S10', 'Boxer 2.3', 'I/PEUGEOT BOXER']],
    ['sedan', ['Onix Plus', 'Onix+', 'Onix LT Plus', 'Onix Turbo Plus', 'Onix Premier 2 Plus']],
    ['sedan', ['Ka+', 'Ka Sed', 'KA SEDAN', 'FORD/KA SE SD', 'ETIOS SD XS', 'Yaris Sedã XL']],
    ['sedan', ['HB20S', 'HB20 S', 'HB20-S', 'HB 20S', 'HB20 S 10 Vision', 'Fiesta Sedan']],
    ['sedan', ['Cronos', 'Logan', 'King', 'Joy Plus', 'Corolla 2008', '2008 Corolla']],
    [null, ['Strada', 'Saveiro', 'Toro', 'Montana', 'S10', 'S-10', 'Hilux', 'Ranger', 'L200']],
    [null, ['Duster Oroch', 'Amarok', 'Frontier', 'Maverick', 'Rampage', 'Pick-up', 'GM/PICK UP']],
    [null, ['Titano', 'RAM 1500', 'RAM 2500', 'RAM 3500', 'L200 Triton', 'Triton', 'Silverado']],
    [null, ['F-150', 'F150', 'BYD Shark', 'Gladiator', 'Fiorino', 'Kombi']],
  ])('é %s a carroceria de %j', (expected, models) => {
    expect(wrong(models, bodyOf, expected)).toEqual([]);
  });

  /** Como os clientes escrevem de verdade: o texto do documento, abreviado, ou de cabeça. */
  it.each<[string, string, CarBody, CarColor]>([
    ['CHEV/ONIX 10MT LT2', 'BRANCA', 'hatch', 'white'],
    ['I/FIAT CRONOS PREC 1.3AT', 'Prata', 'sedan', 'silver'],
    ['CHEV/TRACKER T A LT', 'PRETA', 'suv', 'graphite'],
    ['I/BYD DOLPHIN GS 180EV', 'Cinza', 'hatch', 'silver'],
    ['VW/POLO TRACK MA', 'Vermelho', 'hatch', 'white'],
    ['FIAT/MOBI LIKE', 'Branco', 'hatch', 'white'],
    ['nivus hl tsi', 'Preto', 'suv', 'graphite'],
    ['Tcross', '', 'suv', 'white'],
    ['Hb20 10M Confort', 'Prata', 'hatch', 'silver'],
    ['Hyundai HB20S 1.0 Vision', 'Branco', 'sedan', 'white'],
    ['ONIX.', 'Preto', 'hatch', 'graphite'],
    ['Chevrolet Onix Plus 1.0 Turbo automático', 'Cinza', 'sedan', 'silver'],
    ['Creta 16a Action', 'Branco', 'suv', 'white'],
    ['KWID ZEN 10MT', 'BRANCA', 'hatch', 'white'],
    ['GOL MPI', 'Prata', 'hatch', 'silver'],
    ['Uno', 'Vermelho', 'hatch', 'white'],
    ['IONIQ', 'Cinza', 'sedan', 'silver'],
    ['King GL DM', 'Preto', 'sedan', 'graphite'],
    ['Etios 1.5', 'Prata', 'hatch', 'silver'],
    ['208', 'Branco', 'hatch', 'white'],
    ['Corolla', 'PRETA', 'sedan', 'graphite'],
    ['Logan', '', 'sedan', 'white'],
    ['Kicks Active CVT', 'Cinza', 'suv', 'silver'],
  ])('na produção: "%s" + "%s" = %s %s', (model, color, body, paint) => {
    expect(carLook({ type: 'CAR', model, color })).toEqual({ body, color: paint });
  });
});
