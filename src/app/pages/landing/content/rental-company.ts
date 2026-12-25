import { formatBrl } from '../../../pipes/brl.pipe';
import {
  CONTRACT_DAY,
  DRIVER_SHOT,
  INSPECTION_DAY,
  REST_DAY,
  type LandingContent,
} from '../landing-content';
import { FINE_LOOKUP_PRICE_CENTS } from '../landing-plans';
import { NO_CARD_QUESTION } from './shared';

/** `/` — para quem tem uma locadora de carros. */
export const RENTAL_COMPANY_LANDING: LandingContent = {
  slug: 'locadora',
  path: '/',
  banner: {
    title: 'Gerencie toda a sua frota pelo celular.',
    text: 'Cobrança automática dos aluguéis, contrato gerado e assinado, busca de multas e vistorias. Tudo em um só lugar.',
    desktop: { image: 'painel-computador', alt: 'Dashboard no computador' },
    phone: { image: 'painel-celular', alt: 'Dashboard no celular' },
  },
  week: [
    {
      name: 'Cobrança',
      text: 'O Pix de cada motorista chega sozinho, pelo Asaas.',
      scene: 'charge',
    },
    CONTRACT_DAY,
    { name: 'Multa', text: 'Chega com o nome de quem dirigia.', scene: 'fine' },
    { name: 'Prazos', text: 'Você sabe antes de vencer.', scene: 'deadlines' },
    INSPECTION_DAY,
    REST_DAY,
  ],
  blocks: [
    {
      media: 'phone',
      tone: 'green',
      wide: true,
      title: 'Visualize quem pagou e quem falta pagar.',
      text: 'O dinheiro cai direto na conta Asaas da sua locadora. Quem atrasa aparece separado, com o valor que falta.',
      shot: { image: 'alugueis-celular', alt: 'Tela de aluguéis' },
    },
    {
      media: 'phone',
      tone: 'blue',
      title: 'A multa chega com o nome do motorista.',
      text: 'O sistema cruza a data da infração com o aluguel daquele dia.',
      shot: { image: 'multas-celular', alt: 'Tela de multas' },
    },
    {
      media: 'photo',
      tone: 'photo',
      title: 'O motorista resolve sozinho.',
      text: 'Ele paga pelo link e faz a vistoria do carro pelo celular. Você só aprova.',
      shot: DRIVER_SHOT,
    },
    {
      media: 'phone',
      tone: 'white',
      title: '18 fotos em cada vistoria.',
      text: 'Com data, hora e endereço. Na devolução, é só comparar.',
      shot: { image: 'vistoria-celular', alt: 'Tela de vistoria' },
    },
    {
      media: 'chart',
      tone: 'dark',
      title: 'Quanto entrou e quanto sobrou.',
      text: 'Mês a mês, com as despesas já descontadas.',
      shot: { image: 'recebido-e-lucro', alt: 'Gráfico de recebido e lucro' },
    },
  ],
  questions: [
    {
      title: 'O dinheiro passa por vocês?',
      answer: 'Não. O pagamento cai direto na conta Asaas da sua locadora.',
    },
    {
      title: 'O motorista precisa de aplicativo?',
      answer: 'Para pagar, não. A cobrança chega com um link e ele paga por Pix.',
    },
    {
      title: 'Quanto custa buscar as multas?',
      answer: `${formatBrl(FINE_LOOKUP_PRICE_CENTS)} por veículo, a cada consulta. Vale nos planos mensais pagos com cartão, não no teste.`,
    },
    NO_CARD_QUESTION,
  ],
  closing: 'Comece com um carro.',
};
