import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { TermsOfUseComponent } from './terms-of-use.component';

/**
 * Dois canais de aviso, de propósito diferentes: mudança material dos termos vale para todos
 * e pode ser anunciada por e-mail OU vídeo no Instagram; suspensão de conta é aviso
 * individual e continua SÓ por e-mail. Estes testes impedem que um vire o outro.
 */
describe('TermsOfUseComponent — canais de aviso', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'termos-de-uso', component: TermsOfUseComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/termos-de-uso${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: mudança material avisada por e-mail ou vídeo no Instagram, com 30 dias', async () => {
    expect(await visit('pt')).toContain(
      'avisaremos por e-mail ou por vídeo de anúncio no Instagram da MyCarsHub com pelo menos 30 dias de antecedência',
    );
  });

  it('PT: suspensão continua avisada só por e-mail', async () => {
    const text = await visit('pt');

    expect(text).toContain('avisaremos por e-mail antes de suspender');
    expect(text).not.toContain('Instagram da MyCarsHub antes de suspender');
  });

  it('EN: mudança material avisada por e-mail ou vídeo no Instagram, com 30 dias', async () => {
    expect(await visit('en')).toContain(
      'notify you by email or by an announcement video on the MyCarsHub Instagram at least 30 days in advance',
    );
  });

  it('EN: suspensão continua avisada só por e-mail', async () => {
    const text = await visit('en');

    expect(text).toContain('we will notify you by email before suspending');
    expect(text).not.toContain('Instagram before suspending');
  });

  it('PT: serviço opcional novo vale na ativação, sem o aviso de 30 dias', async () => {
    const text = await visit('pt');
    expect(text).toContain(
      'Serviços opcionais novos, que você contrata por escolha própria com o preço mostrado antes de ativar (como os extras da consulta de multas), valem a partir da ativação e não dependem desse aviso.',
    );
    expect(text).toContain('O aviso de 30 dias vale para mudança de preço do que você já paga.');
  });

  it('EN: new optional service applies on activation, without the 30-day notice', async () => {
    const text = await visit('en');
    expect(text).toContain(
      'New optional services, which you choose to take on with the price shown before you turn them on (such as the traffic-fine lookup extras), apply from activation and do not depend on that notice.',
    );
    expect(text).toContain(
      'The 30-day notice applies to price changes to what you already pay for.',
    );
  });

  it('data de última atualização reflete a revisão', async () => {
    expect(await visit('pt')).toContain('Última atualização: 2026-12-14');
  });

  it('PT: vistoria sem contagem vencida, busca de multas e dados de terceiros', async () => {
    const text = await visit('pt');
    expect(text).not.toContain('14 ângulos');
    expect(text).toContain('vistorias com roteiro de fotos por tipo de veículo');
    expect(text).toContain('busca automática de multas');
    expect(text).toContain('declara estar autorizado por essa pessoa');
  });

  it('EN: the same clauses', async () => {
    const text = await visit('en');
    expect(text).not.toContain('14-angle');
    expect(text).toContain('automatic traffic-fine lookup');
    expect(text).toContain('you declare that you are authorised by that person');
  });

  it('PT: consulta de multas inclusa, extras pagos com teto e cobrança no Stripe', async () => {
    const text = await visit('pt');
    expect(text).toContain('Todos os planos incluem a busca automática de multas');
    expect(text).toContain('uma consulta por carro por mês');
    expect(text).toContain('no máximo uma por carro por mês');
    expect(text).toContain('Quinzenal, R$ 2,90');
    expect(text).toContain('Semanal, R$ 3,90');
    expect(text).toContain('carros ativos com RENAVAM cadastrado');
    expect(text).toContain('depende da disponibilidade do provedor');
    expect(text).toContain('por carro efetivamente consultado no mês');
    expect(text).not.toContain('por carro que rodou no mês');
    expect(text).toContain('Quando disponível, a consulta avulsa');
    expect(text).toContain('R$ 2,90 por consulta');
    expect(text).toContain('no máximo 5 consultas por carro por mês');
    expect(text).toContain('de até R$ 200,00');
    expect(text).toContain(
      'O uso de cada mês é lançado no fechamento do mês e cobrado na próxima fatura da assinatura do MyCarsHub, pelo Stripe',
    );
    expect(text).toContain('cobrados por unidade, aos preços mostrados em Configurações');
    expect(text).toContain('nunca na conta Asaas da locadora');
    expect(text).toContain(
      'Os extras pagos só ficam disponíveis com uma assinatura mensal ativa e em dia, paga pelo Stripe',
    );
    expect(text).toContain(
      'não estão disponíveis no período de teste, no plano de parceiro, nos planos anuais, com fatura em atraso',
    );
    expect(text).toContain('base nacional do SERPRO');
    expect(text).toContain('não substitui a consulta oficial');
  });

  it('EN: the same fines lookup clauses', async () => {
    const text = await visit('en');
    expect(text).toContain('Last updated: 2026-12-14');
    expect(text).toContain('Every plan includes the automatic traffic-fine lookup');
    expect(text).toContain('Every two weeks, R$ 2.90');
    expect(text).toContain('Weekly, R$ 3.90');
    expect(text).toContain('active cars with a RENAVAM registered');
    expect(text).toContain("depends on the provider's availability");
    expect(text).toContain('per car actually looked up in the month');
    expect(text).not.toContain('per car that ran');
    expect(text).toContain('When available, a one-off lookup');
    expect(text).toContain('R$ 2.90 per lookup');
    expect(text).toContain('at most 5 lookups per car per month');
    expect(text).toContain('up to R$ 200.00');
    expect(text).toContain(
      "Each month's usage is booked at the month close and billed on the next MyCarsHub subscription invoice, through Stripe",
    );
    expect(text).toContain('Extras are billed per unit, at the prices shown in Settings');
    expect(text).toContain("never on the rental company's Asaas account");
    expect(text).toContain(
      'Paid extras are only available with an active, up-to-date monthly subscription paid through Stripe',
    );
    expect(text).toContain(
      'not available during the trial period, on the partner plan, on annual plans, with an overdue invoice',
    );
    expect(text).toContain('national SERPRO database');
  });
});
