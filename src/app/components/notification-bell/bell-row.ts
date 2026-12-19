import { NotificationItem } from '../../types/notification-feed.types';

/** Ícone pequeno da linha do sino (prancha SimplesC): um por família de evento. */
export type BellIcon = 'multa' | 'busca' | 'limite' | 'preco' | 'link' | 'aluguel' | 'sino';

const ICON_BY_TYPE: Readonly<Record<string, BellIcon>> = {
  FINE_FOUND_BY_LOOKUP: 'multa',
  FINE_LOOKUP_COMPLETED: 'busca',
  FINE_LOOKUP_CAP_WARNING: 'limite',
  FINE_LOOKUP_PRICE_CHANGE: 'preco',
  FINE_LOOKUP_PRICE_CHANGE_CANCELED: 'preco',
  RENTAL_CHARGE_NO_LINK: 'link',
  RENTAL_ENDED_STILL_ACTIVE: 'aluguel',
};

/** Tipo que o sino ainda não conhece cai no sino genérico, nunca some. */
export function bellIcon(type: string): BellIcon {
  return ICON_BY_TYPE[type] ?? 'sino';
}

/** Uma seção da lista: "Novas" (não lidas) ou "Anteriores" (lidas). */
export interface BellSection {
  key: 'novas' | 'anteriores';
  label: string;
  items: readonly NotificationItem[];
}

/**
 * Divide a página do feed em Novas e Anteriores, na ordem em que o servidor mandou. Seção
 * vazia não aparece.
 */
export function bellSections(items: readonly NotificationItem[]): BellSection[] {
  const sections: BellSection[] = [
    { key: 'novas', label: 'Novas', items: items.filter((it) => !it.read) },
    { key: 'anteriores', label: 'Anteriores', items: items.filter((it) => it.read) },
  ];
  return sections.filter((s) => s.items.length > 0);
}

/** "agora", "há 4 min", "há 2 h", "ontem", "há 4 dias" ou a data. */
export function bellRelativeTime(iso: string | null | undefined, now: number): string {
  if (!iso) return '';
  // `createdAt` é OffsetDateTime; sem fuso, lê como UTC.
  const at = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(at)) return '';
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(at);
}
