import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { renderNext } from '../../services/ui-next.testing';
import { NotesPanel } from './notes-panel';
import { noteFixture } from './notes.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const URL = `${environment.apiUrl}/notes/entity/OWNER/o-1`;

describe('NotesPanel no visual novo', () => {
  let http: HttpTestingController;

  function open(inputs: Record<string, unknown> = {}) {
    const fixture = renderNext(
      NotesPanel,
      { linkType: 'OWNER', linkId: 'o-1', linkLabel: 'Sérgio', ...inputs },
      [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    );
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const page = (content: unknown[], total = content.length) => ({ content, page: 0, size: 5, total });

  afterEach(() => http.verify());

  it('vazio: a frase e "Nova anotação", sem "Ver todas" para lugar nenhum', async () => {
    const { fixture, el } = open();
    http.expectOne((r) => r.url === URL).flush(page([]));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-notes-empty]')?.textContent).toContain('Nenhuma anotação.');
    expect(el.querySelector('[data-notes-add]')?.textContent).toContain('Nova anotação');
    expect(el.querySelector('[data-notes-see-all]')).toBeNull();
  });

  it('a página pode dizer o que anotar ali', async () => {
    const { fixture, el } = open({ emptyHint: 'Registre combinados e reclamações aqui.' });
    http.expectOne((r) => r.url === URL).flush(page([]));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-notes-empty]')?.textContent?.trim()).toBe(
      'Nenhuma anotação. Registre combinados e reclamações aqui.',
    );
  });

  it('com notas: as linhas, o total em "Ver todas" e o filtro desta ficha', async () => {
    const { fixture, el } = open();
    http
      .expectOne((r) => r.url === URL)
      .flush(page([noteFixture({ id: 'n1', title: 'Ligar', linkType: 'OWNER', linkId: 'o-1' })], 7));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-note-row]')).toHaveLength(1);
    const all = el.querySelector('[data-notes-see-all]') as HTMLAnchorElement;
    expect(all.textContent).toContain('(7)');
    expect(all.getAttribute('href')).toBe('/anotacoes?vinculo=OWNER&id=o-1');
  });

  it('erro: diz o que houve e tenta de novo', async () => {
    const { fixture, el } = open();
    http.expectOne((r) => r.url === URL).flush({}, { status: 500, statusText: 'x' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-notes-empty]')).toBeNull();
    (el.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    http.expectOne((r) => r.url === URL).flush(page([]));
  });
});
