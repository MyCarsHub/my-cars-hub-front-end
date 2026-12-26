import type { LandingImageName } from './landing-image';

/**
 * O que muda de uma página pública para a outra. As seções são as mesmas; cada página é um
 * arquivo de conteúdo (`content/*.ts`), e a parte igual (planos, cupom, rodapé) nem entra aqui.
 */
export interface LandingContent {
  /** Nome da página na medição de cliques (`lp-<slug>-<seção>`). */
  readonly slug: string;
  readonly path: string;
  /** O botão de cadastro. Sem ele, o do teste grátis da locadora (`RENTAL_START`). */
  readonly start?: LandingStartLink;
  readonly banner: LandingSceneBanner | LandingStageBanner;
  /** Um cartão por dia, na ordem de `WEEK_DAYS`. Sem ele, a página não tem a semana. */
  readonly week?: readonly [WeekCard, WeekCard, WeekCard, WeekCard, WeekCard, WeekCard];
  readonly blocks: readonly LandingBlock[];
  /** Um plano só, no lugar dos planos e do cupom da locadora. */
  readonly singlePrice?: {
    readonly title: string;
    readonly monthlyCents: number;
    readonly text: string;
  };
  readonly questions: readonly LandingQuestion[];
  readonly closing: string;
}

/** Texto do botão e os parâmetros do `/login`, que dizem quem está chegando. */
export interface LandingStartLink {
  readonly label: string;
  readonly query: Readonly<Record<string, string>>;
}

interface BannerText {
  readonly title: string;
  readonly text: string;
}

/** Computador, celular e carro sobre o preto. */
export interface LandingSceneBanner extends BannerText {
  readonly desktop: LandingShot;
  readonly phone: LandingShot;
}

/** Foto que cobre o palco, com os celulares por cima. */
export interface LandingStageBanner extends BannerText {
  readonly photo: LandingShot;
  readonly phones: readonly LandingShot[];
}

export interface LandingShot {
  readonly image: LandingImageName;
  readonly alt: string;
}

/** O desenho dentro do cartão do dia. */
export type WeekScene =
  'charge' | 'contract' | 'fine' | 'deadlines' | 'payout' | 'inspection' | 'rest';

export interface WeekCard {
  readonly name: string;
  readonly text: string;
  readonly scene: WeekScene;
}

export const WEEK_DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Domingo'] as const;

/** Os dias que são iguais para quem tem locadora e para quem administra carros de terceiros. */
export const CONTRACT_DAY: WeekCard = {
  name: 'Contrato',
  text: 'Sai preenchido e você manda para assinatura no Autentique.',
  scene: 'contract',
};
export const INSPECTION_DAY: WeekCard = {
  name: 'Vistoria',
  text: '18 fotos por carro, com data, hora e endereço.',
  scene: 'inspection',
};
export const REST_DAY: WeekCard = {
  name: 'Folga',
  text: 'A semana já está em dia.',
  scene: 'rest',
};

interface BlockText {
  readonly title: string;
  readonly text: string;
}

/** Cada cartão grande: o que ele mostra decide a forma, `tone` decide a cor. */
export type LandingBlock =
  | (BlockText & {
      readonly media: 'phone';
      readonly tone: 'green' | 'blue' | 'white';
      readonly shot: LandingShot;
      /** Ocupa a linha inteira, com o celular ao lado do texto. */
      readonly wide?: boolean;
    })
  | (BlockText & { readonly media: 'chart'; readonly tone: 'dark'; readonly shot: LandingShot })
  | (BlockText & { readonly media: 'photo'; readonly tone: 'photo'; readonly shot: LandingShot })
  | (BlockText & { readonly media: 'car'; readonly tone: 'orange'; readonly shot: LandingShot });

export interface LandingQuestion {
  readonly title: string;
  readonly answer: string;
}

export const CAR_ALT = 'Carro branco do MyCarsHub';
export const DRIVER_SHOT: LandingShot = {
  image: 'motorista-ao-volante',
  alt: 'Motorista sorrindo ao volante',
};
