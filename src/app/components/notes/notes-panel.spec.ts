import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { NotesPanel } from './notes-panel';
import { noteFixture } from './notes.testing';

const BASE = `${environment.apiUrl}/notes`;

@Component({
  imports: [NotesPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-panel linkType="VEHICLE" linkId="v-1" linkLabel="ABC1D23" />`,
})
class Host {}

describe('NotesPanel — notas da ficha, já vinculadas', () => {
  let fixture: ComponentFixture<Host>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
    el = fixture.nativeElement as HTMLElement;
    await settle();
    http
      .expectOne((r) => r.url === `${BASE}/entity/VEHICLE/v-1`)
      .flush({
        content: [
          noteFixture({ id: 'n1', kind: 'TASK', title: 'Alinhar', linkType: 'VEHICLE', linkId: 'v-1' }),
          noteFixture({ id: 'n2', kind: 'NOTE', title: 'Pneu novo em março', linkType: 'VEHICLE', linkId: 'v-1' }),
        ],
        page: 0,
        size: 5,
        total: 7,
      });
    await settle();
  });

  afterEach(() => http.verify());

  it('mostra as notas da ficha; só a tarefa tem o círculo de concluir; o vínculo não repete', () => {
    const rows = el.querySelectorAll('[data-note-row]');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('[data-note-check]')).not.toBeNull();
    expect(rows[1].querySelector('[data-note-check]')).toBeNull();
    expect(el.querySelector('[data-note-link]')).toBeNull();
  });

  it('"Ver todas" abre Anotações filtrada por esta ficha, com o total', () => {
    const link = el.querySelector('[data-notes-see-all]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/anotacoes?vinculo=VEHICLE&id=v-1');
    expect(link.textContent).toContain('Ver todas (7)');
  });

  it('concluir uma tarefa manda DONE para a nota certa', async () => {
    (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
    await settle();
    const req = http.expectOne(`${BASE}/n1/status`);
    expect(req.request.body).toEqual({ status: 'DONE' });
    req.flush(noteFixture({ id: 'n1', status: 'DONE', linkType: 'VEHICLE', linkId: 'v-1' }));
    await settle();
    expect(el.querySelector('[data-note-check]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('"Nova anotação" cria já vinculada ao veículo, sem seletor de vínculo', async () => {
    (el.querySelector('[data-notes-add]') as HTMLButtonElement).click();
    await settle();
    expect(document.querySelector('[data-note-link-locked]')?.textContent).toContain('ABC1D23');
    expect(document.querySelector('[data-note-link-locked]')?.textContent).toContain('Veículo');

    const title = document.querySelector('[data-note-title]') as HTMLInputElement;
    title.value = 'Levar para revisão';
    title.dispatchEvent(new Event('input'));
    await settle();
    (document.querySelector('[data-note-form]') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle();

    const post = http.expectOne(BASE);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toMatchObject({
      title: 'Levar para revisão',
      kind: 'TASK',
      linkType: 'VEHICLE',
      linkId: 'v-1',
    });
    post.flush(noteFixture({ id: 'n9', title: 'Levar para revisão', linkType: 'VEHICLE', linkId: 'v-1' }));
    await settle();
    expect(el.querySelector('[data-note-row]')?.textContent).toContain('Levar para revisão');
  });
});
