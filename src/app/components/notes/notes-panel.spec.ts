import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, InjectionToken, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { NotesPanel } from './notes-panel';
import { noteFixture } from './notes.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const BASE = `${environment.apiUrl}/notes`;

const GROUPED = new InjectionToken<boolean>('GROUPED');

@Component({
  imports: [NotesPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-notes-panel
    [grouped]="grouped"
    linkType="VEHICLE"
    linkId="v-1"
    linkLabel="ABC1D23"
  />`,
})
class Host {
  readonly grouped = inject(GROUPED, { optional: true }) ?? false;
}

const LOOKS = [
  { look: 'visual de hoje', on: false, grouped: false },
  { look: 'visual novo, cartão com título dentro', on: true, grouped: false },
  { look: 'visual novo, título sobre o cartão', on: true, grouped: true },
];

describe.each(LOOKS)('NotesPanel — notas da ficha, já vinculadas ($look)', ({ on, grouped }) => {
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
      providers: [
        { provide: GROUPED, useValue: grouped },
        ...(on ? [provideUiNextOn()] : []),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
    el = fixture.nativeElement as HTMLElement;
    await settle();
    http
      .expectOne((r) => r.url === `${BASE}/entity/VEHICLE/v-1`)
      .flush({
        content: [
          noteFixture({
            id: 'n1',
            kind: 'TASK',
            title: 'Alinhar',
            linkType: 'VEHICLE',
            linkId: 'v-1',
          }),
          noteFixture({
            id: 'n2',
            kind: 'NOTE',
            title: 'Pneu novo em março',
            linkType: 'VEHICLE',
            linkId: 'v-1',
          }),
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

  /** Preenche a conclusão da folha "Concluir" e confirma. */
  async function conclude(text: string): Promise<void> {
    const area = document.querySelector('[data-note-conclusion-input]') as HTMLTextAreaElement;
    area.value = text;
    area.dispatchEvent(new Event('input'));
    await settle();
    (document.querySelector('[data-note-resolve-save]') as HTMLButtonElement).click();
  }

  it('o círculo de uma pendente abre a folha "Concluir": nada vai ao servidor sem a conclusão', async () => {
    (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
    await settle();
    expect(document.querySelector('[data-note-resolve]')).not.toBeNull();
    http.expectNone(`${BASE}/n1/status`);
    await conclude('Alinhado na oficina');
    const req = http.expectOne(`${BASE}/n1/resolve`);
    expect(req.request.body).toEqual({ conclusion: 'Alinhado na oficina' });
    req.flush(
      noteFixture({
        id: 'n1',
        status: 'DONE',
        resolution: 'Alinhado na oficina',
        linkType: 'VEHICLE',
        linkId: 'v-1',
      }),
    );
    await settle();
    expect(el.querySelector('[data-note-check]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('desmarcar uma feita reabre direto (sem folha)', async () => {
    (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
    await settle();
    await conclude('ok');
    http
      .expectOne(`${BASE}/n1/resolve`)
      .flush(noteFixture({ id: 'n1', status: 'DONE', resolution: 'ok' }));
    await settle();
    (el.querySelector('[data-note-check]') as HTMLButtonElement).click();
    const req = http.expectOne(`${BASE}/n1/status`);
    expect(req.request.body).toEqual({ status: 'OPEN' });
    req.flush(noteFixture({ id: 'n1' }));
    await settle();
    expect(el.querySelector('[data-note-check]')?.getAttribute('aria-checked')).toBe('false');
  });

  describe('detalhe da nota', () => {
    async function openDetail(): Promise<void> {
      (el.querySelector('[data-note-row] [data-note-open]') as HTMLButtonElement).click();
      await settle();
      http.expectOne(`${BASE}/n1/history`).flush([]);
      // Nota sem `linkLabel`: a folha busca a lista de veículos (o vínculo não aparece aqui).
      for (const r of http.match((q) => q.url.endsWith('/vehicles')))
        r.flush({ content: [], page: 0, size: 100, total: 0 });
      await settle();
    }

    it('o círculo do detalhe troca a folha pela "Concluir"', async () => {
      await openDetail();
      (
        document.querySelector('[data-note-toggle-row] [data-note-check]') as HTMLButtonElement
      ).click();
      await settle();
      expect(document.querySelector('[data-note-detail]')).toBeNull();
      expect(document.querySelector('[data-note-resolve]')).not.toBeNull();
      http.expectNone(`${BASE}/n1/status`);
    });

    it('rodapé diz "Arquivar", e confirmar arquiva a nota', async () => {
      await openDetail();
      const button = document.querySelector('[data-note-delete]') as HTMLButtonElement;
      expect(button.textContent).toContain('Arquivar');
      expect(button.textContent).not.toContain('Excluir');
      button.click();
      await settle();
      expect(document.querySelector('[data-note-confirm]')?.textContent).toContain(
        'Arquivar esta nota?',
      );
      (document.querySelector('[data-note-confirm-delete]') as HTMLButtonElement).click();
      const req = http.expectOne(`${BASE}/n1`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
      await settle();
      expect(el.querySelectorAll('[data-note-row]')).toHaveLength(1);
    });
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
    (document.querySelector('[data-note-form]') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    await settle();

    const post = http.expectOne(BASE);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toMatchObject({
      title: 'Levar para revisão',
      kind: 'TASK',
      linkType: 'VEHICLE',
      linkId: 'v-1',
    });
    post.flush(
      noteFixture({ id: 'n9', title: 'Levar para revisão', linkType: 'VEHICLE', linkId: 'v-1' }),
    );
    await settle();
    expect(el.querySelector('[data-note-row]')?.textContent).toContain('Levar para revisão');
  });
});

describe.each(LOOKS)('NotesPanel — ficha sem notas ($look)', ({ on, grouped }) => {
  it('o vazio diz "Nenhuma anotação"', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        { provide: GROUPED, useValue: grouped },
        ...(on ? [provideUiNextOn()] : []),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    http
      .expectOne((r) => r.url === `${BASE}/entity/VEHICLE/v-1`)
      .flush({ content: [], page: 0, size: 5, total: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const empty =
      (fixture.nativeElement as HTMLElement).querySelector('[data-notes-empty]')?.textContent ?? '';
    expect(empty).toContain(grouped ? 'Anote o que precisa lembrar' : 'Nenhuma anotação.');
    expect(empty).not.toContain('Nenhuma nota');
    http.verify();
  });
});
