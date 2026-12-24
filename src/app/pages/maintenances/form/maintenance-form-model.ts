import type { AbstractControl, FormControl, FormGroup, ValidationErrors, ValidatorFn } from '@angular/forms';

import { MONEY_DECIMALS, parsePtBrMoneyCents, parsePtBrNumber } from '../../../utils/ptbr-number';
import { type MaintenanceCostBreakdown, QUANTITY_MAX, parseQuantityMilli } from '../maintenance-cost';
import { HODOMETER_DECIMALS } from '../maintenance-hodometer';

type Messages = Readonly<Record<string, string>>;

/** Uma linha de peça do `FormArray`. */
export type ItemGroup = FormGroup<{
  name: FormControl<string>;
  quantity: FormControl<string>;
  unitPriceReais: FormControl<string>;
}>;

/**
 * Todo campo numérico desta tela é `type="text"` + `inputmode`, nunca `type="number"`.
 *
 * `<input type="number">` foi o veículo do defeito que este arquivo conserta. Ele
 * recusa a vírgula no teclado pt-BR (visível, chato) e — pior — passa o resto por
 * `parseFloat`, de modo que `1.500` chegava ao formulário como `1.5`: R$ 1,50 gravado
 * no lugar de R$ 1.500,00, sem recusa e sem mensagem. Um campo que reinterpreta em
 * silêncio o que a pessoa digitou não pode segurar dinheiro.
 *
 * Com texto, o controle guarda exatamente o que foi digitado e estes validadores são
 * os únicos que decidem o que aquilo significa — na gramática de `utils/ptbr-number`,
 * a mesma que a tela imprime. `inputmode` mantém o teclado numérico no celular, que é
 * onde este formulário mais é usado: `decimal` onde há vírgula, `numeric` no hodômetro,
 * que só tem dígitos.
 *
 * O hodômetro entrou nesta regra depois dos cinco campos de custo, e pelo mesmo motivo:
 * a tela de detalhe imprime `150.000 km`, e redigitar essa string num `type="number"`
 * entregava `hodometerReading: 150` — mil vezes menos, sem recusa e sem mensagem.
 */
/**
 * FIX-0538 — AUSENTE e TIPO ERRADO nao sao a mesma coisa, e confundi-los custa caro.
 *
 * Os tres validadores abaixo comecavam com `String(raw).trim() === ''`. Essa coercao
 * apagava a diferenca entre "nao preencheu" e "veio outra coisa que nao texto", e o
 * resultado medido em b4a35d6 era pior do que um diagnostico ruim: `String(45)` e
 * `'45'`, que a gramatica pt-BR aceita, entao um NUMERO passava batido e virava
 * R$ 45,00 — exatamente a coercao silenciosa que o campo de texto existe para impedir.
 * Com 1500 o estrago e maior: vira R$ 1.500,00.
 *
 * O contrato nao muda: estes campos guardam TEXTO pt-BR. Numero nao e aceito — agora
 * e RECUSADO com o codigo de formato, em vez de aceito por acidente. E o que de fato
 * nao foi preenchido continua caindo em `required`.
 */
type RawKind = 'absent' | 'not-text' | 'text';

function classifyRaw(value: unknown): RawKind {
  if (value === null || value === undefined) return 'absent';
  if (typeof value !== 'string') return 'not-text';
  return value.trim() === '' ? 'absent' : 'text';
}

export function quantityValidator(control: AbstractControl): ValidationErrors | null {
  const raw = control.value as unknown;
  const kind = classifyRaw(raw);
  if (kind === 'absent') return { required: true };
  if (kind === 'not-text') return { quantityFormat: true };

  // Formato inválido e casa decimal a mais compartilham a chave `quantityFormat` de
  // propósito: uma mensagem só cobre as duas causas ("vírgula para decimais, até 3
  // casas, ponto só para milhar") e o contrato de erro do campo continua o mesmo.
  const milli = parseQuantityMilli(raw as string);
  if (milli === null) return { quantityFormat: true };
  if (milli <= 0) return { quantityMin: true };
  if (milli > QUANTITY_MAX * 1000) return { quantityMax: { max: QUANTITY_MAX } };
  return null;
}

/** O que o servidor recusa no custo, dito antes do envio; `null` quando o custo serve. */
export function costRefusal({ totalCents }: MaintenanceCostBreakdown, discountCents: number): string | null {
  if (totalCents > 0) return null;
  if (totalCents < 0) return 'O desconto não pode ser maior que peças + mão de obra + acréscimos.';
  return discountCents > 0
    ? 'O desconto zera o custo total da manutenção. Reduza o desconto.'
    : 'Informe ao menos um custo: peças, mão de obra ou acréscimos.';
}

/**
 * Validador de dinheiro — a MESMA gramática da quantidade, só que com precisão 2.
 *
 * Nada é arredondado: `1500,555` num campo de centavos é recusado com mensagem, não
 * convertido para `1500,56`. O `type="number"` antigo arredondava (via `Math.round`
 * dentro de `toCents`) e essa era mais uma coerção silenciosa.
 */
export function moneyValidator(maxCents?: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value as unknown;
    const kind = classifyRaw(raw);
    if (kind === 'absent') return { required: true };
    if (kind === 'not-text') return { moneyFormat: true };

    const { scaled, error } = parsePtBrMoneyCents(raw as string);
    if (error === 'decimals') return { moneyDecimals: { max: MONEY_DECIMALS } };
    if (error !== null || scaled === null) return { moneyFormat: true };
    if (maxCents !== undefined && scaled > maxCents) return { max: { max: maxCents / 100 } };
    return null;
  };
}

/**
 * Validador do hodômetro — a MESMA gramática do dinheiro e da quantidade, na precisão
 * INTEIRA. `150.000` é cento e cinquenta mil km, que é exatamente o que a tela de
 * detalhe imprime.
 *
 * `Validators.min(0)` saiu junto com o `type="number"`: a gramática não tem sinal, então
 * `-1` já é recusado como formato e o `min` não tinha mais o que fazer. Vazio continua
 * válido quando o campo é opcional — hodômetro em branco significa "ainda não sei", e é
 * um estado legítimo de uma manutenção agendada.
 */
export function hodometerValidator(required: boolean): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value as unknown;
    const kind = classifyRaw(raw);
    if (kind === 'absent') return required ? { required: true } : null;
    // Opcional vale para AUSENTE, nao para lixo: um nao-texto e invalido nos dois casos.
    if (kind === 'not-text') return { hodometerFormat: true };

    const { scaled, error } = parsePtBrNumber(raw as string, HODOMETER_DECIMALS);
    // Casa decimal aqui é quase sempre o separador trocado (`150,000`). Recusa com
    // mensagem — nunca lido como 150, nunca como 150000 por adivinhação.
    if (error === 'decimals') return { hodometerDecimals: true };
    if (error !== null || scaled === null) return { hodometerFormat: true };
    return null;
  };
}

/** Copy overrides per validator key for the `app-form-field` message resolver. */
export const VEHICLE_MESSAGES: Messages = {
  required: 'Selecione um veículo.',
};
export const TYPE_MESSAGES: Messages = {
  required: 'Selecione o tipo de manutenção.',
};
export const DESCRIPTION_MESSAGES: Messages = {
  required: 'Descreva o serviço.',
};
export const SERVICE_DATE_MESSAGES: Messages = {
  required: 'Informe a data do serviço.',
};
export const STATUS_MESSAGES: Messages = {
  required: 'Selecione o status da manutenção.',
};
export const HODOMETER_MESSAGES: Messages = {
  required: 'Informe o hodômetro atual para registrar uma manutenção já realizada.',
  hodometerFormat: 'Use km inteiros. O ponto separa milhar. Ex: 150.000',
  hodometerDecimals: 'O hodômetro é em km inteiros, sem casas decimais. Ex: 150.000',
};
export const ITEM_NAME_MESSAGES: Messages = {
  required: 'Informe o nome da peça.',
  maxlength: 'Máximo de 120 caracteres.',
};
/**
 * Toda recusa diz o que fazer, e diz com um exemplo escrito na gramática do próprio
 * campo. Se o texto não vira número, ele vira mensagem — nunca vira outro número.
 */
export const QUANTITY_MESSAGES: Messages = {
  required: 'Informe a quantidade.',
  quantityFormat:
    'Use vírgula para os decimais, até 3 casas. O ponto separa milhar. Ex: 3,5 ou 1.500',
  quantityMin: 'A quantidade deve ser maior que zero.',
  quantityMax: `Máximo de ${QUANTITY_MAX} por peça.`,
};
const MONEY_FORMAT =
  'Use vírgula para os centavos e ponto só para o milhar. Ex: 1.500,50';
const MONEY_DECIMALS_TEXT =
  'Use no máximo 2 casas decimais, os centavos. Ex: 1.500,50';
export const UNIT_PRICE_MESSAGES: Messages = {
  required: 'Informe o valor unitário. Ex: 1.500,50',
  moneyFormat: MONEY_FORMAT,
  moneyDecimals: MONEY_DECIMALS_TEXT,
  max: 'Valor unitário acima do limite aceito.',
};
export const MONEY_MESSAGES: Messages = {
  required: 'Informe um valor. Use 0,00 se não houver. Ex: 1.500,50',
  moneyFormat: MONEY_FORMAT,
  moneyDecimals: MONEY_DECIMALS_TEXT,
};
/** Dica persistente dos campos numéricos — ensina a MESMA gramática que eles aceitam. */
export const MONEY_HINT = 'Ex: 1.500,50';
export const QUANTITY_HINT = 'Ex: 3,5';
