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
  readonly tone: 'create' | 'done' | 'edit' | 'archive';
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
  const base = { id: event.id, when, from: null, to: null };
  switch (event.eventType) {
    case 'CREATED':
      return { ...base, text: `${who} criou a nota`, tone: 'create' };
    case 'ARCHIVED':
      return { ...base, text: `${who} excluiu a nota`, tone: 'archive' };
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
