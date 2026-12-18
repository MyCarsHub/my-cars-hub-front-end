import { StatusChipTone } from '../components/core/status-chip/status-chip';
import {
  NOTE_KIND_LABEL,
  NOTE_LINK_LABEL,
  NoteDto,
  NoteEventDto,
  NoteKind,
  NoteLinkType,
} from '../types/note.types';
import { formatDayMonth, formatDayMonthTime, formatTime, parseServerTime } from './server-time';

/** Tom do chip de tipo: reclamação chama atenção, tarefa é a marca, anotação é neutra. */
export const NOTE_KIND_TONE: Record<NoteKind, StatusChipTone> = {
  NOTE: 'neutral',
  TASK: 'orange',
  COMPLAINT: 'red',
};

const LINK_TYPES: readonly NoteLinkType[] = ['VEHICLE', 'RENTAL', 'INSPECTION', 'DRIVER', 'OWNER'];

/** "16/12" de um `yyyy-MM-dd`, sem passar por fuso. */
export function dayLabel(iso: string | null): string {
  if (!iso) return 'Sem data';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** "Lorran · 14:32" (hoje) ou "Lorran · 15/12". */
export function authorLine(note: NoteDto, today: string): string {
  const when = parseServerTime(note.createdAt);
  const sameDay = when ? formatDayMonth(when) === dayLabel(today) : false;
  const time = sameDay ? formatTime(when) : formatDayMonth(when);
  return [firstName(note.authorName), time].filter(Boolean).join(' · ');
}

export function firstName(name: string | null): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** "VEHICLE:uuid" do histórico em tipo + id. */
export function parseLinkValue(value: string | null): { type: NoteLinkType; id: string } | null {
  if (!value) return null;
  const [type, id] = value.split(':');
  return LINK_TYPES.includes(type as NoteLinkType) && id ? { type: type as NoteLinkType, id } : null;
}

const FIELD_WORD: Record<string, string> = {
  TITLE: 'o título',
  BODY: 'o texto',
  KIND: 'o tipo',
  DUE_DATE: 'o dia',
  LINK: 'o vínculo',
  STATUS: 'o status',
  PRIORITY: 'a prioridade',
};

export interface TimelineItem {
  readonly id: string;
  /** "Lorran mudou o status para Feita". */
  readonly text: string;
  /** "16/12, 14:32". */
  readonly when: string;
  /** Antes → depois de uma edição; `null` quando não se aplica. */
  readonly from: string | null;
  readonly to: string | null;
  /** Texto citado embaixo (a conclusão ao resolver, a que saiu ao reabrir); `null` sem citação. */
  readonly quote: string | null;
  /** "Como foi resolvido" / "Conclusão anterior". */
  readonly quoteLabel: string | null;
  readonly tone: 'create' | 'done' | 'edit' | 'archive' | 'reopen';
}

type LabelOf = (type: NoteLinkType, id: string | null) => string;

function valueText(field: string | null, value: string | null, labelOf: LabelOf): string {
  if (value === null || value === '') return '—';
  switch (field) {
    case 'KIND':
      return NOTE_KIND_LABEL[value as NoteKind] ?? value;
    case 'DUE_DATE':
      return dayLabel(value);
    case 'STATUS':
      return value === 'DONE' ? 'Feita' : 'Pendente';
    case 'PRIORITY':
      return value === 'HIGH' ? 'Alta' : 'Normal';
    case 'LINK': {
      const link = parseLinkValue(value);
      return link ? `${NOTE_LINK_LABEL[link.type]} ${labelOf(link.type, link.id)}`.trim() : value;
    }
    default:
      return value;
  }
}

/** Uma linha da linha do tempo, em português curto. */
export function timelineItem(event: NoteEventDto, labelOf: LabelOf): TimelineItem {
  const who = firstName(event.actorName) || 'Alguém';
  const when = formatDayMonthTime(parseServerTime(event.createdAt));
  const base = { id: event.id, when, from: null, to: null, quote: null, quoteLabel: null };
  switch (event.eventType) {
    case 'CREATED':
      return { ...base, text: `${who} criou a nota`, tone: 'create' };
    case 'ARCHIVED':
      return { ...base, text: `${who} arquivou a nota`, tone: 'archive' };
    case 'UNARCHIVED':
      return { ...base, text: `${who} desarquivou a nota`, tone: 'reopen' };
    case 'RESOLVED':
      return { ...base, text: `${who} concluiu a nota`, quote: event.newValue, quoteLabel: 'Como foi resolvido', tone: 'done' };
    case 'REOPENED':
      return {
        ...base,
        text: `${who} reabriu a nota`,
        quote: event.oldValue || null,
        quoteLabel: event.oldValue ? 'Conclusão anterior' : null,
        tone: 'reopen',
      };
    case 'PRIORITY_CHANGED':
      return {
        ...base,
        text: event.newValue === 'HIGH' ? `${who} priorizou a nota` : `${who} tirou a prioridade`,
        tone: 'edit',
      };
    case 'STATUS_CHANGED': {
      const done = event.newValue === 'DONE';
      return { ...base, text: `${who} mudou o status para ${done ? 'Feita' : 'Pendente'}`, tone: done ? 'done' : 'edit' };
    }
    default: {
      const field = event.field ?? '';
      return {
        ...base,
        text: `${who} mudou ${FIELD_WORD[field] ?? 'a nota'}`,
        from: valueText(field, event.oldValue, labelOf),
        to: valueText(field, event.newValue, labelOf),
        tone: 'edit',
      };
    }
  }
}
