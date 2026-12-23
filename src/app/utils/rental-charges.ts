import { RentalChargeDto } from '../types/rental.types';

/**
 * Criterios de COBRANCA NO GATEWAY, compartilhados pelos dois caminhos que
 * avisam sobre o Asaas: CONCLUIR/CANCELAR (`end-rental-dialog`) e EXCLUIR
 * (o dialogo de confirmacao em `rental-detail`).
 *
 * POR QUE COMPARTILHADO: o aviso indevido foi relatado nos DOIS. Corrigir so um
 * deixaria o defeito vivo no outro, e a proxima pessoa acharia que ja estava
 * resolvido porque viu a tela certa.
 *
 * >>> O SINAL E O `externalId`, NAO O `provider` E NAO O `automaticCharge` <<<
 * `RentalChargeDto.provider` vale 'ASAAS' ou 'INTERNAL' (V56: a multa por atraso
 * nasce 'INTERNAL'). Mas as linhas legadas continuam 'ASAAS' mesmo sem nunca
 * terem ido ao gateway, entao um criterio baseado nele acusaria cobranca no
 * Asaas onde nao existe — exatamente o defeito que estamos consertando, so que
 * escrito de outro jeito.
 * `automaticCharge` tambem nao serve: e a flag do ALUGUEL, diz o que foi pedido
 * na criacao, nao o que existe hoje no gateway (a mesma armadilha ja documentada
 * para a caucao em `end-rental-dialog.ts`).
 * O que prova que a cobranca EXISTE la e o `externalId`: e o id dela no Asaas.
 */

/**
 * Status de cobranca que ainda pode ser cobrada — nao foi paga nem encerrada.
 *
 * >>> FAILED ENTRA, e a ausencia dele era o defeito (FIX-0433) <<<
 * `FAILED` NAO significa so "falhou ao criar a cobranca" (o caso V118, com
 * `failureNotice`): tambem e OVERDUE promovido por job no gateway. Essas sao
 * cobrancas VIVAS, vencidas, ainda cobraveis. Sem elas
 * no conjunto, um aluguel com 17 cobrancas nessa situacao (caso real da UBLOC,
 * ativo desde 02/08) aparecia na tela como se estivesse em dia.
 *
 * E o modo de falha nao tem sintoma: a tela nao mostrava numero ERRADO, mostrava
 * um conjunto INCOMPLETO — que tem a aparencia exata de um conjunto completo.
 * Sem lacuna, sem total que nao fecha, sem nada para o olho pegar.
 */
const OPEN_STATUSES = new Set(['PENDING', 'PAST_DUE', 'FAILED']);

/**
 * A cobranca ainda esta em aberto? FONTE UNICA do conceito.
 *
 * Exportada porque `rental-detail` tinha a MESMA regra escrita a mao em dois
 * computeds — e os dois discordavam entre si: um incluia FAILED, o outro nao,
 * no mesmo arquivo. Duas escritas da mesma regra divergem; uma so, nao.
 */
export function isOpenChargeStatus(status: string): boolean {
  return OPEN_STATUSES.has(status);
}

/** Ha ALGUMA cobranca deste aluguel registrada no gateway? */
export function hasGatewayCharges(charges: readonly RentalChargeDto[]): boolean {
  return charges.some((c) => !!c.externalId);
}

/**
 * Cobrancas em aberto que AINDA NAO VENCERAM e existem no gateway — as que o
 * encerramento apaga no Asaas sem perguntar.
 *
 * Sem `dueDate` (RENTAL_TOTAL/CAUCAO legados, ver `RentalChargeDto.dueDate`) conta
 * como nao vencida: o encerramento as apaga, e omitir do aviso esconderia o que
 * vai acontecer.
 */
export function openNotOverdueGatewayCharges(
  charges: readonly RentalChargeDto[],
  todayIso: string,
): RentalChargeDto[] {
  return charges.filter(
    (c) => !!c.externalId && OPEN_STATUSES.has(c.status) && (c.dueDate === null || c.dueDate >= todayIso),
  );
}

/**
 * Cobrancas VENCIDAS e nao pagas no gateway — as que so somem se o dono marcar
 * o opt-in destrutivo. Sem nenhuma delas, a opcao nao tem sobre o que agir e
 * nao deve ocupar espaco no dialogo.
 */
export function overdueUnpaidGatewayCharges(
  charges: readonly RentalChargeDto[],
  todayIso: string,
): RentalChargeDto[] {
  return charges.filter(
    (c) => !!c.externalId && OPEN_STATUSES.has(c.status) && c.dueDate !== null && c.dueDate < todayIso,
  );
}

/**
 * O aviso sobre o destino das cobrancas so faz sentido quando existe cobranca no
 * gateway que a acao vai tocar. Aluguel quitado, ou criado sem cobranca
 * automatica, nao recebe aviso nenhum — era o caso do aluguel real em que o
 * defeito foi visto: 7 parcelas PAGAS, Asaas desligado, e o dialogo falava de um
 * gateway que nao estava envolvido.
 */
export function shouldWarnAboutGatewayCharges(
  charges: readonly RentalChargeDto[],
  todayIso: string,
): boolean {
  return (
    openNotOverdueGatewayCharges(charges, todayIso).length > 0 ||
    overdueUnpaidGatewayCharges(charges, todayIso).length > 0
  );
}

/**
 * FIX-0755 — o aviso de cobranças que não foram criadas, com os motivos DISTINTOS na ordem em que
 * aparecem. É o `failureReason` que o backend gravou (FIX-0753), não um texto inventado aqui: sem
 * ele o banner dizia "N cobranças falharam" e o dono não sabia o que corrigir.
 */
export function chargesNotCreatedMessage(
  failed: number,
  charges: readonly RentalChargeDto[],
): string {
  const subject =
    failed === 1
      ? '1 cobrança não pôde ser criada no Asaas.'
      : `${failed} cobranças não puderam ser criadas no Asaas.`;
  const reasons = [
    ...new Set(
      charges
        .filter((c) => c.status === 'FAILED')
        .map((c) => c.failureReason?.trim() ?? '')
        .filter((reason) => reason.length > 0),
    ),
  ];
  const label = reasons.length === 1 ? 'Motivo' : 'Motivos';
  const why = reasons.length === 0 ? '' : ` ${label}: ${reasons.join(' | ')}`;
  return (
    `${subject}${why} O aluguel foi criado e o sistema tenta criá-las de novo automaticamente. ` +
    'Para tentar agora, toque em Gerar de novo na linha de cada cobrança que falhou.'
  );
}
