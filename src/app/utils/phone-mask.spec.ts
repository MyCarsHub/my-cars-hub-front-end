import { describe, it, expect } from 'vitest';
import { FormControl } from '@angular/forms';

import { PHONE_BACKSPACES, pressBackspace, putPhone, typePhone } from './phone-cases.testing';
import {
  applyMaskedPhoneInput, caretAfterDigits, formatPhoneDisplay, maskPhone, nationalPhone, phoneDigits, phoneFormatValidator, phoneToSave,
} from './phone-mask';

describe('phone-mask — telefone brasileiro', () => {
  describe('maskPhone', () => {
    it('formata progressivamente enquanto o usuário digita', () => {
      expect(maskPhone('')).toBe('');
      expect(maskPhone('1')).toBe('(1');
      expect(maskPhone('11')).toBe('(11');
      expect(maskPhone('119')).toBe('(11) 9');
      expect(maskPhone('119876')).toBe('(11) 9876');
      expect(maskPhone('1198765')).toBe('(11) 98765-');
    });

    it('formata o número completo', () => {
      expect(maskPhone('11987654321')).toBe('(11) 98765-4321');
      // Já mascarado entra e sai igual — a hidratação do Back reusa a mesma função.
      expect(maskPhone('(11) 98765-4321')).toBe('(11) 98765-4321');
    });

    it('ignora caracteres não numéricos', () => {
      expect(maskPhone('1a1b9c8765d4321')).toBe('(11) 98765-4321');
      expect(maskPhone('abc')).toBe('');
    });
  });

  describe('caretAfterDigits — conta dígitos, não caracteres', () => {
    it('devolve a posição logo após o n-ésimo dígito', () => {
      expect(caretAfterDigits('(11) 98765-4321', 0)).toBe(0);
      expect(caretAfterDigits('(11) 98765-4321', 1)).toBe(2);
      expect(caretAfterDigits('(11) 98765-4321', 2)).toBe(3);
      // O 3º dígito vem depois de ') ' — um índice cru erraria em dois caracteres.
      expect(caretAfterDigits('(11) 98765-4321', 3)).toBe(6);
      expect(caretAfterDigits('(11) 98765-4321', 7)).toBe(10);
      expect(caretAfterDigits('(11) 98765-4321', 8)).toBe(12);
      expect(caretAfterDigits('(11) 98765-4321', 99)).toBe(15);
    });
  });

  describe('applyMaskedPhoneInput', () => {
    it('formata o controle e mantém o cursor no dígito editado no meio do texto', () => {
      const input = document.createElement('input');
      const control = new FormControl('(11) 98765-432');
      input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));

      // Usuário posiciona o cursor depois do "8" e digita "1".
      input.value = '(11) 918765-432';
      input.setSelectionRange(7, 7);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '1' }));

      expect(control.value).toBe('(11) 91876-5432');
      expect(input.value).toBe('(11) 91876-5432');
      // 4 dígitos antes do cursor ("1","1","9","1") → logo após o 4º.
      expect(input.selectionStart).toBe(7);
      expect(input.selectionEnd).toBe(7);
    });

    it('no backspace de um dígito no meio, o cursor fica onde o dígito estava', () => {
      const input = document.createElement('input');
      const control = new FormControl('(11) 98765-4321');
      input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));

      // Apagou o "8" (3º dígito depois do DDD).
      input.value = '(11) 9765-4321';
      input.setSelectionRange(6, 6);
      input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward' }));

      // A máscara é posicional: com 10 dígitos o bloco de 5 puxa o resto para a esquerda.
      expect(control.value).toBe('(11) 97654-321');
      // O que importa é o cursor: continua logo depois de "(11) 9", onde o "8" estava.
      expect(input.selectionStart).toBe(6);
    });

    it('no backspace sobre um separador, apaga também o dígito anterior', () => {
      const input = document.createElement('input');
      const control = new FormControl('(11) 98765-4321');
      input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));

      // O navegador removeu só o "-"; sem tratamento a máscara o recolocaria e a tecla
      // pareceria morta.
      input.value = '(11) 987654321';
      input.setSelectionRange(10, 10);
      input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward' }));

      expect(phoneDigits(control.value)).toBe('1198764321');
      expect(control.value).toBe('(11) 98764-321');
    });

    it('ao colar um número inteiro, mascara e leva o cursor para o fim', () => {
      const input = document.createElement('input');
      const control = new FormControl('');
      input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));

      input.value = '11987654321';
      input.setSelectionRange(11, 11);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));

      expect(control.value).toBe('(11) 98765-4321');
      expect(input.selectionStart).toBe(15);
    });

    it('ao colar no meio, o cursor para logo depois do trecho colado', () => {
      const input = document.createElement('input');
      const control = new FormControl('(11) 4321');
      input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));

      // Colou "98765" logo após o DDD.
      input.value = '(11) 987654321';
      input.setSelectionRange(10, 10);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));

      expect(control.value).toBe('(11) 98765-4321');
      // 7 dígitos antes do cursor → logo após o 7º, antes do hífen.
      expect(input.selectionStart).toBe(10);
    });

    it('ignora alvos que não são input', () => {
      const control = new FormControl('x');
      applyMaskedPhoneInput({ target: null } as unknown as Event, control);
      expect(control.value).toBe('x');
    });
  });
});

describe('formatPhoneDisplay — telefone guardado, para leitura', () => {
  it('celular com 11 dígitos e fixo com 10, cada um no seu formato', () => {
    expect(formatPhoneDisplay('31987654321')).toBe('(31) 98765-4321');
    expect(formatPhoneDisplay('3133000003')).toBe('(31) 3300-0003');
    expect(formatPhoneDisplay('(31) 3300-0003')).toBe('(31) 3300-0003');
  });

  it('outro tamanho volta como veio; vazio é vazio', () => {
    expect(formatPhoneDisplay('+55 31 3300 0003 ramal 2')).toBe('+55 31 3300 0003 ramal 2');
    expect(formatPhoneDisplay(null)).toBe('');
    expect(formatPhoneDisplay('  ')).toBe('');
  });
});

describe('o 55: código do país ou DDD', () => {
  it.each([
    ['+55 11 98765-4321', '11987654321'],
    ['+551133000003', '1133000003'],
    ['5511987654321', '11987654321'],
    ['551133000003', '1133000003'],
    ['(55) 98765-4321', '55987654321'],
    ['55987654321', '55987654321'],
    ['5555987654321', '55987654321'],
    ['5532221234', '5532221234'],
    ['(55) 99999-99991', null],
    ['(55) 99999-999912', null],
    ['(55) 91 98412-3378', '91984123378'],
    ['+1 415 555 0100', null],
    ['119841233771', null],
    ['(11) 3300-0003 ramal 2', null],
    ['(11) 9****-4321', null],
    ['+55 987654321', null],
    ['', null],
    [null, null],
  ])('nationalPhone(%s) é %s', (value, digits) => expect(nationalPhone(value)).toBe(digits));

  it.each([
    ['119', '119'],
    ['(11) 98412-', '1198412'],
    ['119841233771', '119841233771'],
    ['+1 415 555 0100', '+1 415 555 0100'],
  ])('phoneDigits(%s) nunca corta: %s', (value, kept) => {
    expect(phoneDigits(value)).toBe(kept);
    expect(phoneFormatValidator(new FormControl(value))).toEqual({ phoneFormat: true });
  });

  it.each(['+55 11 98765-4321', '1133000003', '(11) 98765-4321', '+1 415 555 0100', '551132654321'])(
    'gravado como %s e intocado, volta igual',
    (stored) => expect(phoneToSave(formatPhoneDisplay(stored), stored)).toBe(stored),
  );

  it('mexido, vão só os números', () => {
    expect(phoneToSave('(11) 98765-4322', '+55 11 98765-4321')).toBe('11987654322');
    expect(phoneToSave('(11) 98765-4322', null)).toBe('11987654322');
  });

  const field = (value: string) => {
    const input = document.createElement('input');
    const control = new FormControl(value);
    input.value = value;
    input.addEventListener('input', (event) => applyMaskedPhoneInput(event, control));
    return { input, control };
  };

  it.each([
    ['5511984123378', '(11) 98412-3378'],
    ['551132654321', '(11) 3265-4321'],
    ['+5555999999999', '(55) 99999-9999'],
    ['+5591984123378', '(91) 98412-3378'],
    ['55999999999', '(55) 99999-9999'],
  ])('tecla a tecla, %s termina em %s', (keys, shown) => {
    const { input, control } = field('');
    typePhone(input, keys);
    expect(input.value).toBe(shown);
    expect(control.value).toBe(shown);
  });

  it('tecla a mais num número do RS: ignora a tecla, no fim ou no meio, e o 55 fica', () => {
    const { input } = field('(55) 99123-4567');
    typePhone(input, '89');
    expect(input.value).toBe('(55) 99123-4567');
    input.value = '(55) 991823-4567';
    input.setSelectionRange(9, 9);
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '8' }));
    expect(input.value).toBe('(55) 99123-4567');
  });

  it.each(PHONE_BACKSPACES)('um backspace em %s, na posição %i, deixa %s', (shown, caret, after) => {
    const { input, control } = field(shown);
    pressBackspace(input, caret);
    expect(input.value).toBe(after);
    expect(control.value).toBe(after);
  });

  it.each(['insertFromPaste', 'insertReplacementText', 'insertText'])(
    'um número com máscara e um dígito a mais, colado de uma vez (%s), aparece inteiro e não vale',
    (inputType) => {
      const { input, control } = field('');
      input.value = '(11) 98412-33771';
      input.dispatchEvent(new InputEvent('input', { inputType, data: input.value }));
      expect(input.value).toBe('119841233771');
      expect(phoneFormatValidator(control)).toEqual({ phoneFormat: true });
    },
  );

  it('número a mais colado aparece inteiro, sem máscara, e volta à máscara quando cabe', () => {
    const { input } = field('');
    putPhone(input, '119841233771');
    expect(input.value).toBe('119841233771');
    putPhone(input, '11984123377');
    expect(input.value).toBe('(11) 98412-3377');
  });
});
