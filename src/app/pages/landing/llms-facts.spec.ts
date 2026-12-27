import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { formatBrl } from '../../pipes/brl.pipe';
import { PLAN_CAPACITY } from '../../utils/plan-limits';
import { MANAGEMENT_COMPANY_LANDING } from './content/management-company';
import { RENTAL_COMPANY_LANDING } from './content/rental-company';
import { FINE_LOOKUP_PRICE_CENTS, FIRST_SUBSCRIPTION_COUPON, PLAN_PRICES } from './landing-plans';

/** `llms.txt` e `llms-full.txt` são texto solto: sem isto, um preço novo os deixa mentindo. */
const squash = (text: string) => text.replace(/\s+/g, ' ');
const read = (file: string) => squash(readFileSync(`public/${file}`, 'utf8'));
const brl = (value: number) => squash(formatBrl(Math.round(value * 100)));

const PLANS = [
  ['Starter', PLAN_CAPACITY.STARTER, PLAN_PRICES.starterMonthly, PLAN_PRICES.starterYearlyTotal],
  ['Pro', PLAN_CAPACITY.PRO, PLAN_PRICES.proMonthly, PLAN_PRICES.proYearlyTotal],
  ['Scale', PLAN_CAPACITY.SCALE, PLAN_PRICES.scaleMonthly, PLAN_PRICES.scaleYearlyTotal],
] as const;

describe('o que as IAs leem sobre o MyCarsHub', () => {
  const full = read('llms-full.txt');

  for (const file of ['llms.txt', 'llms-full.txt']) {
    const text = read(file);

    it(`${file}: preço, tamanho do plano, teste e CNPJ iguais aos do produto`, () => {
      for (const [name, { vehicles }, monthly] of PLANS) {
        expect(text).toMatch(new RegExp(`${name}[,| ]+até ${vehicles}[^;]{0,12} R\\$`));
        expect(text).toContain(brl(monthly));
      }
      expect(text).toContain(`até ${squash(formatBrl(FINE_LOOKUP_PRICE_CENTS))} por veículo`);
      expect(text).toContain(`${PLAN_PRICES.trialDays} dias`);
      expect(text).toContain(`até ${PLAN_CAPACITY.TRIAL.vehicles} carros`);
      expect(text).toContain('68.737.997/0001-09');
    });

    it(`${file}: não vende o que não está no ar nem diz que a marca é registrada`, () => {
      expect(text).toContain('com o próprio carro ainda não está à venda');
      expect(text).toMatch(/Não tem aplicativo n/);
      expect(text).not.toMatch(/comunidade|quilometragem|em breve|registrada|®|boleto/i);
      expect(text).not.toMatch(/direct ?data|infosimples/i);
    });
  }

  it('llms-full.txt: preço anual, cupom e as mesmas respostas das páginas', () => {
    for (const [, , , yearly] of PLANS) expect(full).toContain(brl(yearly));
    const { code, percentOff } = FIRST_SUBSCRIPTION_COUPON;
    expect(full).toContain(`Cupom ${code}: ${percentOff}% de desconto no primeiro mês`);
    for (const page of [RENTAL_COMPANY_LANDING, MANAGEMENT_COMPANY_LANDING]) {
      for (const { title, answer } of page.questions) {
        expect(full).toContain(`**${title}** ${squash(answer)}`.replace(/ \*\*$/, ''));
      }
    }
  });
});
