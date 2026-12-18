/**
 * Dores do dono de locadora que aluga para motorista de aplicativo, nas palavras dele,
 * cada uma com o que o MyCarsHub faz no lugar.
 *
 * Toda resposta descreve o que o produto faz HOJE (conferido no código em 29/11):
 * - cobrança: sai pela conta Asaas da locadora e fica marcada como paga quando o Pix cai;
 * - atraso: o painel mostra o valor em atraso e a cobrança vencida fica marcada;
 * - caução: o aluguel guarda o valor recebido e o encerramento registra a devolução;
 * - multa: a locadora liga a busca automática (3 fontes, mensal, quinzenal ou semanal, no dia que escolher)
 *   ou usa "Buscar agora"; a multa vai para o motorista que estava com o carro na data da infração
 *   e pode ser cobrada por Pix (a busca é paga por veículo e exige plano mensal no cartão);
 * - contrato: o modelo da locadora sai preenchido em cada aluguel;
 * - vistoria: fotos de entrega e devolução, tiradas pelo dono ou pelo motorista.
 */
export interface LandingPain {
  readonly id: string;
  /** O que o dono diz hoje. */
  readonly today: string;
  /** Onde isso mora no MyCarsHub (rótulo curto). */
  readonly feature: string;
  /** Como fica com o MyCarsHub. */
  readonly after: string;
}

export const LANDING_PAINS: readonly LandingPain[] = [
  {
    id: 'whatsapp',
    today: 'Toda segunda eu mando mensagem para cada motorista cobrando a semana.',
    feature: 'Cobrança',
    after: 'A cobrança da semana sai sozinha, em Pix, pela sua conta Asaas. Pagou, aparece como paga.',
  },
  {
    id: 'atraso',
    today: 'O motorista atrasa e eu só percebo quando vou conferir o extrato.',
    feature: 'Painel',
    after: 'A cobrança vencida fica marcada no aluguel e o painel mostra quanto está em atraso.',
  },
  {
    id: 'caucao',
    today: 'Na devolução, ninguém lembra quanto foi a caução nem se eu já devolvi.',
    feature: 'Caução',
    after: 'A caução fica no aluguel: quanto foi e quando entrou. Ao encerrar, você registra a devolução.',
  },
  {
    id: 'multa',
    today: 'A multa chega semanas depois e eu tenho que descobrir quem estava com o carro.',
    feature: 'Multas',
    after: 'O MyCarsHub busca as multas sozinho, em 3 fontes, na frequência e no dia que você escolhe, ou na hora em "Buscar agora". Cada multa vai para o motorista que estava com o carro na data e pode ser cobrada por Pix.',
  },
  {
    id: 'contrato',
    today: 'A cada aluguel eu preencho o contrato no Word, na mão.',
    feature: 'Contrato',
    after: 'Você manda o seu contrato uma vez e ele sai preenchido com os dados de cada aluguel.',
  },
  {
    id: 'vistoria',
    today: 'As fotos da entrega ficam perdidas no meu WhatsApp.',
    feature: 'Vistoria',
    after: 'As fotos da entrega e da devolução ficam no aluguel, tiradas por você ou pelo motorista.',
  },
];
