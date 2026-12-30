import { splitCents } from './billing-format';

/** Tom do cartão de status v2. */
export type HeroTone = 'ok' | 'owe' | 'blk' | 'paid';

export interface HeroStop {
  cls: 'done' | 'now' | '';
  date: string;
  label: string;
}

/** Tudo o que o cartão de status v2 desenha, menos as ações. */
export interface HeroView {
  tone: HeroTone;
  chip: { cls: 'g' | 'o' | 'w'; label: string };
  amount: { reais: string; cents: string } | null;
  per: string;
  reasonIcon: 'check' | 'alert' | 'lock';
  reason: string;
  ring: {
    /** 0–100: o quanto do anel está desenhado. */
    pct: number;
    value: string | null;
    unit: string | null;
    icon: 'lock' | 'check' | null;
    caption: string;
    sub: string;
    label: string;
  };
  timeline: { fill: number; stops: HeroStop[] };
}

/** Pago nesta visita: o cartão fica verde até a próxima. */
export function paidHero(
  r: {
    readonly cents: number | null;
    readonly viaPix: boolean;
    readonly planName: string;
    readonly until: string;
    readonly at: string;
    readonly failedAt: string;
  },
  amount: HeroView['amount'],
  nextCharge: string,
): HeroView {
  return {
    tone: 'paid',
    chip: { cls: 'w', label: 'Pagamento confirmado' },
    amount: r.cents != null ? splitCents(r.cents) : amount,
    per: r.viaPix ? 'pago via Pix' : 'pago',
    reasonIcon: 'check',
    reason: `Plano ${r.planName} em dia até ${r.until}. Obrigado!`,
    ring: {
      pct: 100,
      value: null,
      unit: null,
      icon: 'check',
      caption: 'Pago hoje',
      sub: r.at,
      label: 'Pagamento confirmado',
    },
    timeline: {
      fill: 50,
      stops: [
        { cls: 'done', date: r.failedAt, label: 'Cobrança recusada' },
        { cls: 'now', date: r.at, label: r.viaPix ? 'Pago via Pix' : 'Pagamento confirmado' },
        { cls: '', date: nextCharge, label: 'Próxima cobrança' },
      ],
    },
  };
}
