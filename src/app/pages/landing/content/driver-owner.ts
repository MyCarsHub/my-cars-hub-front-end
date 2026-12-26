import { formatBrl } from '../../../pipes/brl.pipe';
import { DRIVER_SIGNUP_QUERY } from '../../google-login/login-mode';
import { DRIVER_LANDING_PATH } from '../driver-landing-open';
import { CAR_ALT, DRIVER_SHOT, type LandingContent } from '../landing-content';
import { DRIVER_PLAN, FINE_LOOKUP_PRICE_CENTS } from '../landing-plans';

const GOALS_SHOT = { image: 'metas-celular', alt: 'Tela de metas' } as const;

/** `/motorista-dono` — para quem dirige por aplicativo com o próprio carro, sem locadora. */
export const DRIVER_OWNER_LANDING: LandingContent = {
  slug: 'motorista-dono',
  path: DRIVER_LANDING_PATH,
  start: { label: 'Criar conta', query: DRIVER_SIGNUP_QUERY },
  banner: {
    title: 'Saiba quanto sobrou antes de voltar pra casa.',
    text: 'Anote o que ganhou e o que gastou no dia. A conta sai na hora, no celular.',
    photo: DRIVER_SHOT,
    phones: [{ image: 'ganhos-celular', alt: 'Tela de ganhos' }, GOALS_SHOT],
  },
  blocks: [
    {
      media: 'phone',
      tone: 'green',
      wide: true,
      title: 'Ganhou 320, gastou 105, sobrou 215.',
      text: 'Combustível, lavagem, comida e manutenção entram na conta do dia. Valores de exemplo.',
      shot: { image: 'custos-celular', alt: 'Tela de custos' },
    },
    {
      media: 'phone',
      tone: 'blue',
      title: 'Veja quanto falta para a meta.',
      text: 'Do dia, da semana e do mês.',
      shot: GOALS_SHOT,
    },
    {
      media: 'car',
      tone: 'orange',
      title: 'Uma busca de multa grátis por mês.',
      // Sem "vencimento": nem toda fonte da busca informa essa data.
      text: 'Vem no plano, com o valor e a data da multa.',
      shot: { image: 'carro', alt: CAR_ALT },
    },
  ],
  singlePrice: {
    title: 'Um preço só.',
    monthlyCents: DRIVER_PLAN.monthlyCents,
    text: `por mês, com uma busca de multa grátis todo mês. Cada busca a mais custa até ${formatBrl(FINE_LOOKUP_PRICE_CENTS)}.`,
  },
  questions: [
    {
      title: 'Os ganhos entram sozinhos?',
      answer: 'Não. Você lança o dia, com corridas, horas e quilômetros. O MyCarsHub faz a conta.',
    },
    {
      title: 'Trabalho com mais de um aplicativo. Serve?',
      answer: 'Sim. Cada ganho fica marcado com o aplicativo de onde veio.',
    },
    {
      title: 'Preciso de computador?',
      answer: 'Não. Você usa pelo navegador do celular.',
    },
    {
      title: 'E se o meu carro for alugado?',
      answer: 'Nesse caso, peça o convite à sua locadora.',
    },
  ],
  closing: 'Comece pelo dia de hoje.',
};
