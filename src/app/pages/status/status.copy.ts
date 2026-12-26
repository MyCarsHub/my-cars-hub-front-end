import {
  PublicStatus,
  StatusComponent,
  StatusComponentKey,
  StatusDay,
  StatusIncident,
  StatusLevel,
} from '../../types/status.types';

/** Nomes que um leigo entende — nada de «banco», «API» ou «job». */
export const COMPONENT_LABEL: Record<StatusComponentKey, string> = {
  AUTH: 'Entrar no sistema',
  RENTALS: 'Aluguéis e contratos',
  PAYMENTS: 'Cobranças e Pix (Asaas)',
  EMAIL: 'Avisos por e-mail',
  SIGNATURE: 'Assinatura de contratos (Autentique)',
  DRIVER_APP: 'App do motorista',
};

export type Tone = 'ok' | 'slow' | 'down' | 'unknown';

export interface Summary {
  tone: Tone;
  title: string;
  body: string;
}

const TZ = 'America/Sao_Paulo';

function parts(iso: string): { day: string; time: string } {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return { day, time };
}

/** «hoje às 14:02» se for hoje (em Brasília), senão «24/10 às 14:02». */
export function whenLabel(iso: string, now: Date = new Date()): string {
  const { day, time } = parts(iso);
  const today = parts(now.toISOString()).day;
  return day === today ? `hoje às ${time}` : `${day} às ${time}`;
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

function namesWhere(status: PublicStatus, level: StatusLevel): string[] {
  return status.components.filter((c) => c.status === level).map((c) => COMPONENT_LABEL[c.key]);
}

/**
 * Quem está com problema, para a manchete: a parte pelo nome, quantas são, ou o MyCarsHub só quando
 * são todas. O «desde» some com várias partes: cada uma começou numa hora.
 */
function blame(status: PublicStatus, level: StatusLevel): { who: string; since: string | null } {
  const hit = status.components.filter((c) => c.status === level);
  if (hit.length === status.components.length) return { who: 'MyCarsHub', since: status.since };
  if (hit.length > 1) return { who: `${hit.length} partes`, since: null };
  if (hit.length === 0) return { who: 'Parte do MyCarsHub', since: status.since };
  // Sem o nome do parceiro entre parênteses: ele está no texto de baixo e no cartão.
  const who = COMPONENT_LABEL[hit[0].key].replace(/ \(.*\)$/, '');
  return { who, since: hit[0].since ?? status.since };
}

/** Antes da primeira resposta: ainda não há o que afirmar, nem que está bem nem que falhou. */
export const CHECKING: Summary = {
  tone: 'unknown',
  title: 'Verificando…',
  body: 'Estamos conferindo cada parte do MyCarsHub.',
};

/** O resumo grande do topo. `null` = a API não respondeu. */
export function summaryOf(status: PublicStatus | null, now: Date = new Date()): Summary {
  if (!status) {
    return {
      tone: 'unknown',
      title: 'Não conseguimos verificar agora',
      body:
        'Não deu para falar com o nosso servidor. Pode ser a sua internet ou um problema do nosso lado. ' +
        'Tente de novo em instantes.',
    };
  }
  switch (status.overall) {
    case 'OPERATIONAL':
      return {
        tone: 'ok',
        title: 'Tudo funcionando',
        body: 'Todas as partes do MyCarsHub estão respondendo normalmente.',
      };
    case 'DEGRADED':
      return {
        tone: 'slow',
        title: `${blame(status, 'SLOW').who} com lentidão`,
        body: `Mais devagar que o normal: ${joinNames(namesWhere(status, 'SLOW'))}. Já estamos de olho.`,
      };
    case 'OUTAGE': {
      const { who, since } = blame(status, 'DOWN');
      const slow = namesWhere(status, 'SLOW');
      return {
        tone: 'down',
        title: `${who} fora do ar${since ? ` desde ${whenLabel(since, now)}` : ''}`,
        body:
          `Com problema: ${joinNames(namesWhere(status, 'DOWN'))}. ` +
          (slow.length ? `Com lentidão: ${joinNames(slow)}. ` : '') +
          'Estamos trabalhando para resolver.',
      };
    }
    default:
      return {
        tone: 'unknown',
        title: 'Verificando…',
        body: 'Estamos começando a conferir cada parte. Volte em um minuto.',
      };
  }
}

export function levelLabel(level: StatusLevel): string {
  switch (level) {
    case 'OPERATIONAL':
      return 'Funcionando';
    case 'SLOW':
      return 'Lento';
    case 'DOWN':
      return 'Fora do ar';
    default:
      return 'Verificando';
  }
}

export function dayLabel(day: StatusDay): string {
  const [y, m, d] = day.date.split('-');
  const date = `${d}/${m}/${y}`;
  const state =
    day.status === 'OPERATIONAL'
      ? 'funcionou normalmente'
      : day.status === 'SLOW'
        ? 'teve lentidão'
        : day.status === 'DOWN'
          ? 'teve queda'
          : 'sem registro';
  const up = day.uptime === null ? '100%' : percent(day.uptime);
  return `${date}: ${state}${up === '100%' ? '' : `, ${up} no ar`}`;
}

/**
 * Uma casa, sempre para baixo: 99,97 nunca vira 100. Antes, duas casas (a precisão do servidor):
 * a sobra da conta em ponto flutuante não pode tirar um décimo.
 */
function percent(value: number): string {
  const hundredths = Math.round(value * 100);
  if (hundredths >= 10_000) return '100%';
  return `${(Math.floor(hundredths / 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 })}%`;
}

function averageOf(component: StatusComponent, days: number): number | null {
  const measured = component.days.slice(-days).filter((d) => d.uptime !== null);
  if (measured.length === 0) return null;
  return measured.reduce((sum, d) => sum + (d.uptime as number), 0) / measured.length;
}

/** «99,9%» ou `null` quando não há nenhum dia medido na janela. */
export function uptimeOf(component: StatusComponent, days: number): string | null {
  const average = averageOf(component, days);
  return average === null ? null : percent(average);
}

/** Em quantos dias da janela alguma parte foi medida: a página não fala de dia que não viu. */
export function measuredDays(components: readonly StatusComponent[], days: number): number {
  return new Set(
    components.flatMap((c) => c.days.slice(-days).filter((d) => d.uptime !== null).map((d) => d.date)),
  ).size;
}

/**
 * O que dizer com a lista de incidentes vazia. Sem nenhum dia medido, ou com uma parte mal agora e
 * nenhum incidente, falta o histórico: aí não dá para afirmar que não houve problema.
 */
export function quietHistory(status: PublicStatus): string | null {
  const measured = measuredDays(status.components, status.components[0]?.days.length ?? 0);
  const trouble = status.components.some((c) => c.status === 'DOWN' || c.status === 'SLOW');
  if (measured === 0 || trouble) return null;
  return measured === 1
    ? 'Nenhum problema no último dia.'
    : `Nenhum problema nos últimos ${measured} dias.`;
}

/** O número grande do topo: a média das partes que têm medida na janela. */
export function overallUptime(components: readonly StatusComponent[], days: number): string | null {
  const averages = components.map((c) => averageOf(c, days)).filter((a) => a !== null);
  if (averages.length === 0) return null;
  return percent(averages.reduce((sum, a) => sum + a, 0) / averages.length);
}

export interface IncidentView {
  /** As partes afetadas. */
  parts: string;
  kind: StatusIncident['kind'];
  /** «Fora do ar» ou «Lento», a mesma palavra do chip de cada parte. */
  kindLabel: string;
  start: string;
  /** «30 min», ou `null` enquanto não acabou. */
  length: string | null;
  note: string;
  startedAt: string;
}

function lengthLabel(startedAt: string, resolvedAt: string): string {
  const ms = new Date(resolvedAt).getTime() - new Date(startedAt).getTime();
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** Incidente em português claro. */
export function incidentView(incident: StatusIncident, now: Date = new Date()): IncidentView {
  const down = incident.kind === 'DOWN';
  const over = incident.resolvedAt !== null;
  return {
    parts: joinNames(incident.components.map((k) => COMPONENT_LABEL[k])),
    kind: incident.kind,
    kindLabel: levelLabel(incident.kind),
    start: `Começou ${whenLabel(incident.startedAt, now)}`,
    length: incident.resolvedAt ? lengthLabel(incident.startedAt, incident.resolvedAt) : null,
    note: !over
      ? 'Ainda estamos resolvendo.'
      : down
        ? 'Se você tentou usar nessa hora, tente de novo.'
        : 'Já voltou ao normal.',
    startedAt: incident.startedAt,
  };
}
