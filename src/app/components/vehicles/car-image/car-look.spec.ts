import { describe, expect, it } from 'vitest';

import { type CarBody, type CarColor, carLook } from './car-look';

describe('carLook', () => {
  it('sem dado nenhum é o sedã branco', () => {
    expect(carLook({})).toEqual({ body: 'sedan', color: 'white' });
    expect(carLook({ type: 'CAR', model: null, color: null })).toEqual({
      body: 'sedan',
      color: 'white',
    });
    expect(carLook({ type: 'CAR', model: '  ', color: '' })).toEqual({
      body: 'sedan',
      color: 'white',
    });
  });

  it('moto não tem desenho: `null`, e a tela fica com o ícone', () => {
    expect(carLook({ type: 'MOTORCYCLE', model: 'CG 160', color: 'Azul' })).toBeNull();
  });

  it.each<[CarColor, string[]]>([
    ['white', ['Branco', 'BRANCA', 'Branco perolado']],
    ['silver', ['Prata', 'prateado', 'Prateada', 'Prata metalizado', 'Cinza', 'Cinza médio']],
    ['graphite', ['Preto', 'PRETA', 'Preto Ninja', 'Preto perolado', 'Preto metálico', 'Grafite']],
    ['graphite', ['Cinza-escuro', 'Cinza escura', 'cinza grafite', 'CINZA CHUMBO', 'Chumbo']],
    ['orange', ['LARANJA', 'Laranja metálico']],
    ['blue', ['Azul', 'Azul royal', 'Azul petróleo', 'Azul metalizado', ' azul  claro ']],
    ['blue', ['Azul escuro', 'Azul-marinho']],
  ])('é %s a cor de %j', (expected, colors) => {
    for (const color of colors) {
      expect(carLook({ type: 'CAR', color })?.color, color).toBe(expected);
    }
  });

  it.each([
    ['cor que não temos', ['Vermelho', 'VERMELHA', 'Vinho', 'Verde', 'Amarelo', 'Bege', 'Marrom']],
    ['duas cores', ['Preto e branco', 'Preto e prata', 'Prata/Preto', 'Azul e preto']],
    ['uma que temos com uma que não temos', ['Vermelho e preto', 'Preta/amarela']],
    ['texto que não é cor', ['Fantasia', 'não sei', 'Azulejo']],
  ])('fica branco, nunca uma cor errada: %s', (_, colors) => {
    for (const color of colors) {
      expect(carLook({ type: 'CAR', color })?.color, color).toBe('white');
    }
  });

  /** Os nomes que se parecem: separador opcional, e o comprido antes do curto. */
  it.each<[CarBody, string[]]>([
    ['suv', ['T-Cross Sense', 'TCROSS', 'HR-V EX', 'HRV', 'CR-V', 'CRV', 'WR-V', 'WRV EXL']],
    ['suv', ['Corolla Cross XRE', 'Yaris Cross', 'C3 Aircross', 'C4 Cactus', 'C4-CACTUS']],
    ['suv', ['2008', '3008 GT', 'Peugeot 2008 Allure', 'Tera', 'Equinox', 'Song Plus', 'Yuan']],
    ['hatch', ['Fiesta 1.6', 'Focus', 'Clio', 'Dolphin Mini', 'City Hatch EXL', 'YARIS HB XL']],
    ['hatch', ['HB20 Sense', 'HB20X', 'Up! TSI', 'Gol 2008', 'C3 Live']],
    ['sedan', ['Onix Plus', 'ONIX SEDAN Plus LTZ', 'Onix+', 'Ka+', 'KA SEDAN', 'FORD/KA SE SD']],
    ['sedan', ['HB20S', 'HB20 S', 'HB20-S', 'HB 20S', 'HB20 S 10 Vision', 'ETIOS SD XS']],
    ['sedan', ['Yaris Sedã XL', 'Fiesta Sedan', 'Cronos', 'Logan', 'King', 'Focus Fastback']],
    ['sedan', ['Corolla 2008', 'Civic 2008', 'Joy Plus']],
  ])('é %s a carroceria de %j', (expected, models) => {
    for (const model of models) {
      expect(carLook({ type: 'CAR', model })?.body, model).toBe(expected);
    }
  });

  it.each([
    ...['Strada', 'Saveiro', 'Toro', 'Montana', 'S10', 'S-10', 'Hilux', 'Ranger', 'Duster Oroch'],
    ...['Amarok', 'Frontier', 'L200 Triton', 'Maverick', 'Rampage', 'Pick-up', 'GM/PICK UP'],
  ])('picape não tem desenho: "%s" é `null`, como a moto', (model) => {
    expect(carLook({ type: 'CAR', model, color: 'Prata' })).toBeNull();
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
