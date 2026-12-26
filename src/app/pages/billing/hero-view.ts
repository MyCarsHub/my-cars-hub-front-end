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
