import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import type { FineLookupFrequency } from '../../../types/fine-lookup-settings.types';
import { FineLookupOnScene } from './fine-lookup-on-scene';
import { turnOnNotes } from './fine-lookup-turn-on-copy';
import { lookupSettings } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const SOON = /próxima madrugada/;

describe('quando sai a primeira busca paga', () => {
  afterEach(() => TestBed.resetTestingModule());

  it.each(['WEEKLY', 'BIWEEKLY'] as const)('%s: nada antes da data marcada, então nenhum aviso de busca antecipada', (frequency) => {
    for (const gone of [true, false]) expect(turnOnNotes(lookupSettings(), frequency, gone).join(' ')).not.toMatch(SOON);
  });

  it('mensal: avisa só quando o dia escolhido já passou', () => {
    expect(turnOnNotes(lookupSettings(), 'MONTHLY', true).join(' ')).toMatch(SOON);
    expect(turnOnNotes(lookupSettings(), 'MONTHLY', false).join(' ')).not.toMatch(SOON);
  });

  it.each<FineLookupFrequency>(['MONTHLY', 'BIWEEKLY', 'WEEKLY'])('%s: a cena diz que a data é a da primeira', (frequency) => {
    const fixture = TestBed.createComponent(FineLookupOnScene);
    fixture.componentRef.setInput('settings', lookupSettings({ frequency, effectiveFrequency: frequency, nextRunDate: '2026-12-28' }));
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Busca ligada. A primeira é em');
    fixture.destroy();
  });
});
