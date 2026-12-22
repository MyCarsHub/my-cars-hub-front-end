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

  it.each<[string, CarColor]>([
    ['Branco', 'white'],
    ['BRANCA', 'white'],
    ['Prata', 'silver'],
    ['prateado', 'silver'],
    ['Cinza', 'silver'],
    ['cinza claro', 'silver'],
    ['Preto', 'graphite'],
    ['PRETA', 'graphite'],
    ['Preto metálico', 'graphite'],
    ['Cinza-escuro', 'graphite'],
    ['Grafite', 'graphite'],
    ['cinza chumbo', 'graphite'],
    ['LARANJA', 'orange'],
    ['Azul', 'blue'],
    ['  azul  claro ', 'blue'],
    ['Azul escuro', 'blue'],
    ['Azul-marinho', 'blue'],
    ['Prata metálico', 'silver'],
    ['Azul Metálica Perolizada', 'blue'],
  ])('cor "%s" vira %s', (color, expected) => {
    expect(carLook({ type: 'CAR', color })?.color).toBe(expected);
  });

  it.each([
    'Vermelho',
    'Vinho',
    'Verde',
    'Amarelo',
    'Bege',
    'Marrom',
    'Fantasia',
    'Preto e prata',
    'Prata/Preto',
    'Azul e preto',
    'não sei',
  ])('cor que não temos ("%s") fica branca, nunca uma cor errada', (color) => {
    expect(carLook({ type: 'CAR', color })?.color).toBe('white');
  });

  it.each<[string, CarBody]>([
    ['ONIX 1.0 MT LT', 'hatch'],
    ['Onix Plus Premier', 'sedan'],
    ['ONIX SEDAN Plus LTZ', 'sedan'],
    ['HB20 Comfort', 'hatch'],
    ['HB20S Comfort', 'sedan'],
    ['Argo Drive 1.0', 'hatch'],
    ['City Hatch EXL', 'hatch'],
    ['Yaris Sedã XL', 'sedan'],
    ['Logan Zen', 'sedan'],
    ['Creta Action', 'suv'],
    ['T-Cross Sense', 'suv'],
    ['HR-V EX', 'suv'],
    ['Corolla XEi', 'sedan'],
    ['Corolla Cross XRE', 'suv'],
    ['C3 Aircross', 'suv'],
    ['C3 Live', 'hatch'],
    ['Modelo que não existe', 'sedan'],
  ])('modelo "%s" é %s', (model, expected) => {
    expect(carLook({ type: 'CAR', model })?.body).toBe(expected);
  });
});
