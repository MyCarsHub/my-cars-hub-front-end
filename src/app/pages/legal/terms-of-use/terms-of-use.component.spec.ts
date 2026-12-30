import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { TermsOfUseComponent } from './terms-of-use.component';

/** Os únicos preços do documento: a mensalidade e a consulta extra do motorista com carro próprio. */
const DRIVER_PRICES = ['R$ 24,90', 'R$ 5,36'];

const prices = (text: string): string[] => text.match(/R\$ ?[\d.,]*\d/g) ?? [];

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

  it('data de última atualização reflete a revisão', async () => {
    expect(await visit('pt')).toContain('Última atualização: 2026-12-28');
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
  it('PT: busca de multas paga por veículo, fora do teste, na fatura da assinatura', async () => {
    const text = await visit('pt');
    expect(text).toContain('Ela é paga por veículo');
    expect(text).toContain('não incluso no teste');
    expect(text).toContain('Para a locadora, não há consulta grátis');
    expect(text).not.toContain('Todos os planos incluem a busca automática de multas');
    expect(text).toContain('custo das fontes que responderam mais uma margem');
    expect(text).toContain('Quem contrata a busca pela primeira vez vê o preço no app antes de contratar');
    expect(text).not.toContain('aparece no app antes');
    expect(text).toContain('não no teste, nos planos anuais nem com fatura em atraso');
    expect(text).toContain('a cobrança vem numa fatura separada');
    expect(text).toContain('carro sem RENAVAM cadastrado não é consultado');
    expect(text).not.toContain('Uma mudança de preço vale a partir do mês seguinte');
    expect(text).toContain('o que já foi cobrado não muda');
    expect(text).toContain('fatura da assinatura do MyCarsHub');
    // Preço só no plano do motorista; o nome do provedor fica na Política.
    expect(prices(text)).toEqual(DRIVER_PRICES);
    expect(text).not.toContain('Direct Data');
  });

  it('PT: multa ao motorista, proprietários e serviço opcional sem o aviso de 30 dias', async () => {
    const text = await visit('pt');
    expect(text).toContain('estava com o carro na data da infração');
    expect(text).toContain('por Pix, pela conta Asaas da própria locadora');
    expect(text).toContain('com o CPF mais um código enviado por e-mail, ou com a conta Google');
    expect(text).toContain('O repasse no MyCarsHub é só um registro');
    expect(text).toContain('o nome do proprietário e a chave Pix mascarada, sem o CPF');
    expect(text).toContain('as datas do aluguel em andamento');
    expect(text).toContain('documento mascarado do motorista só aparecem se a locadora ligar');
    expect(text).toContain('Inventário e notas.');
    expect(text).toContain(
      'A dispensa desse aviso vale só para quem contrata um serviço opcional novo pela primeira vez',
    );
  });

  it('PT: quem já paga a busca de multas tem aviso de 30 dias antes de mudar o preço', async () => {
    const text = await visit('pt');
    expect(text).toContain(
      'Uma mudança de preço vale a partir do dia 1º do primeiro mês que começa pelo menos 30 dias depois da mudança.',
    );
    expect(text).toContain(
      'A locadora que já usa a busca recebe aviso no sino do app e por e-mail, e é avisado também se uma mudança anunciada for cancelada.',
    );
    expect(text).toContain(
      'Para quem já paga pelo serviço, uma mudança de preço segue o aviso de 30 dias acima',
    );
    expect(text).not.toContain('não dependem desse aviso');
  });

  it('EN: current subscribers get the 30-day notice before a lookup price change', async () => {
    const text = await visit('en');
    expect(text).toContain(
      'A price change applies from the 1st of the first month that starts at least 30 days after the change.',
    );
    expect(text).toContain(
      'Rental companies already using the lookup are notified by the in-app bell and by email, and are also notified if an announced change is cancelled.',
    );
    expect(text).toContain(
      'For customers already paying for the service, a price change follows the 30-day notice above',
    );
    expect(text).toContain('applies only to someone taking on a new optional service for the first time');
    expect(text).not.toContain('is shown in the app first');
  });

  it('EN: the same fines, owner and notice clauses', async () => {
    const text = await visit('en');
    expect(text).toContain('Last updated: 2026-12-28');
    expect(text).toContain('It is paid per vehicle');
    expect(text).toContain('not included in the trial');
    expect(text).toContain('the cost of the sources that answered plus a margin');
    expect(text).not.toContain('A price change applies from the next month');
    expect(text).toContain('it comes on a separate invoice');
    expect(text).toContain('not in the trial, on annual plans or with an overdue invoice');
    expect(text).toContain('MyCarsHub subscription invoice');
    expect(prices(text)).toEqual(DRIVER_PRICES);
    expect(text).not.toContain('Direct Data');
    expect(text).toContain('had the car on the infraction date');
    expect(text).toContain('A payout in MyCarsHub is only a record');
    expect(text).toContain("the owner's name and the masked Pix key, without the CPF");
    expect(text).toContain('the dates of the ongoing rental');
  });

  it('every role a person can have in a company, in both languages', async () => {
    const pt = await visit('pt');
    expect(pt).toContain(
      'com um papel em cada uma: dono, gerenciador, pessoa da equipe com o acesso que a locadora escolher, motorista ou proprietário de veículo. O dono é responsável pelos convites que envia',
    );
    const en = await visit('en');
    expect(en).toContain(
      'with one role in each: owner, manager, team member with the access the rental company chooses, driver or vehicle owner. The owner is responsible for the invitations they send',
    );
    for (const text of [pt, en]) expect(text).not.toMatch(/OWNER|MANAGER/);
  });

  it('the team the rental company invites, in both languages', async () => {
    expect(await visit('pt')).toContain(
      'Equipe da locadora. A locadora escolhe quem convida para a equipe e o que cada pessoa pode ver e fazer. Ela pode mudar ou retirar esse acesso a qualquer momento e responde pelas pessoas que convida.',
    );
    expect(await visit('en')).toContain(
      'It can change or remove that access at any time and is responsible for the people it invites.',
    );
  });

  it('Pix Automático: ceiling, notice, debit date and how to stop, in both languages', async () => {
    const pt = await visit('pt');
    expect(pt).toContain('que é só o teto: cobramos o valor da fatura.');
    expect(pt).toContain('cerca de 3 dias depois da fatura');
    expect(pt).toContain('uma fatura em aberto, ela precisa ser paga antes da autorização.');
    expect(pt).toContain('cancela a autorização no app do banco ou troca para cartão');
    const en = await visit('en');
    expect(en).toContain('which is only a ceiling: we charge the invoice amount.');
    expect(en).toContain('about 3 days after the invoice');
    expect(en).toContain('an open invoice, it must be paid before the authorization.');
    expect(en).toContain("cancels the authorization in its bank's app or changes to a card");
  });

  it('PT: plano do motorista com carro próprio, só com o que o sistema faz', async () => {
    const text = await visit('pt');
    for (const rule of [
      'R$ 24,90 por mês, no cartão, pelo Stripe.',
      'São 7 dias, sem cartão, uma única vez por CPF.',
      'não inclui a busca de multas',
      'Quem assina tem 1 consulta grátis por mês. Cada consulta a mais no mesmo mês custa R$ 5,36 e vem na próxima fatura do plano.',
      'a consulta só roda depois que você confirma',
      'a resposta de que o carro não foi encontrado conta como consulta: gasta a grátis ou é cobrada.',
      'Sem o plano, você vê o histórico deste mês e dos 3 anteriores. O que é mais antigo continua guardado, mas não aparece.',
      'O plano abre o histórico completo, sem limite de meses, e o teste grátis também.',
      'Nada é apagado: o histórico mais antigo só deixa de aparecer, até você assinar de novo.',
      'O plano vale até o fim do mês já pago e não renova.',
      'ele acaba na hora e a fatura em aberto da mensalidade é anulada',
      'o seu endereço, que vai na nota fiscal do plano',
      'você declara que ele é seu',
      'um código calculado a partir do seu CPF, mesmo depois que a conta é excluída',
    ]) {
      expect(text).toContain(rule);
    }
  });

  it('EN: the same rules for the plan of drivers with their own car', async () => {
    const text = await visit('en');
    for (const rule of [
      'R$ 24,90 a month, by card, through Stripe.',
      '7 days, with no card, only once per CPF.',
      'does not include the traffic-fine lookup',
      'Subscribers get 1 free lookup a month. Each further lookup in the same month costs R$ 5,36 and comes on the next plan invoice.',
      'An answer that the car was not found does count as a lookup: it uses the free one or is billed.',
      'Without the plan, you see the history of this month and the 3 before it. Anything older is kept, but not shown.',
      'The plan opens the full history, with no limit of months, and so does the free trial.',
      'Nothing is deleted: the older history only stops being shown, until you subscribe again.',
      'it ends right away and the open monthly invoice is voided',
      'your address, which goes on the plan\'s service invoice',
      'you declare that it is yours',
      'a code computed from your CPF, even after the account is deleted',
    ]) {
      expect(text).toContain(rule);
    }
  });
});
