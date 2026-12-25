import {
  CAR_ALT,
  CONTRACT_DAY,
  DRIVER_SHOT,
  INSPECTION_DAY,
  type LandingContent,
  REST_DAY,
} from '../landing-content';
import { NO_CARD_QUESTION } from './shared';

/** `/administradora` — para quem administra carros de outros donos e repassa o aluguel. */
export const MANAGEMENT_COMPANY_LANDING: LandingContent = {
  slug: 'administradora',
  path: '/administradora',
  banner: {
    title: 'Feche o repasse de cada dono sem planilha.',
    text: 'O MyCarsHub soma o aluguel, tira a taxa e as despesas e mostra quanto cada dono recebe.',
    desktop: { image: 'prestacao-computador', alt: 'Prestação de contas no computador' },
    phone: { image: 'prestacao-celular', alt: 'Prestação de contas no celular' },
  },
  week: [
    { name: 'Cobrança', text: 'O motorista paga e já soma para o dono.', scene: 'charge' },
    CONTRACT_DAY,
    { name: 'Multa', text: 'A do dono desconta. A do motorista, não.', scene: 'fine' },
    { name: 'Repasse', text: 'A conta de cada dono sai pronta.', scene: 'payout' },
    INSPECTION_DAY,
    REST_DAY,
  ],
  blocks: [
    {
      media: 'phone',
      tone: 'green',
      wide: true,
      title: 'O dono vê sozinho quanto rendeu.',
      text: 'Cada dono entra com o acesso dele e vê os carros, as multas e os repasses. É só para consulta.',
      shot: { image: 'dono-celular', alt: 'Tela do dono do carro' },
    },
    {
      media: 'phone',
      tone: 'blue',
      title: 'Cada carro com a sua taxa.',
      text: 'Em porcentagem do aluguel ou em valor fixo.',
      shot: { image: 'proprietarios-celular', alt: 'Tela de proprietários' },
    },
    {
      media: 'photo',
      tone: 'photo',
      title: 'O motorista pagou, já entrou na conta.',
      text: 'Cada semana paga soma no repasse do dono.',
      shot: DRIVER_SHOT,
    },
    {
      media: 'car',
      tone: 'orange',
      title: 'A despesa sai do carro certo.',
      text: 'Oficina e multa do dono são descontadas. A multa do motorista não mexe no repasse.',
      shot: { image: 'carro', alt: CAR_ALT },
    },
    {
      media: 'phone',
      tone: 'white',
      title: 'O extrato vai por e-mail.',
      text: 'Você faz o Pix, marca como repassado e envia.',
      shot: { image: 'prestacao-celular', alt: 'Prestação de contas' },
    },
  ],
  questions: [
    {
      title: 'O MyCarsHub faz o Pix para o dono?',
      answer: 'Não. Ele calcula o valor. Você faz o Pix pelo seu banco e marca como repassado.',
    },
    {
      title: 'O repasse precisa ser mensal?',
      answer: 'Não. Pode ser semanal, quinzenal ou mensal, dono a dono.',
    },
    {
      title: 'Toda multa é descontada do dono?',
      answer: 'Não. Só a que fica por conta dele.',
    },
    NO_CARD_QUESTION,
  ],
  closing: 'Comece com um dono.',
};
