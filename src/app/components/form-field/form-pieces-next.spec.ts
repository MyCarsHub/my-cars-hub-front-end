import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { provideUiNextOn, renderNext } from '../../services/ui-next.testing';
import { AlertBanner } from '../alert-banner/alert-banner';
import { stubMedia, stubSheetHeight } from '../core/bottom-sheet/sheet.testing';
import { componentCss } from '../core/component-css.testing';
import { DateField } from '../core/date-field/date-field';
import { DateRangePicker } from '../date-range-picker/date-range-picker';
import { PendingDocumentsBlock } from '../documents/pending-documents-block';
import { DocumentsCard } from '../documents/documents-card';
import { DocumentPreviewService } from '../document-preview/document-preview.service';
import { SearchSelect } from '../search-select/search-select';
import { VehicleOwnerPicker } from '../vehicle-owner-picker/vehicle-owner-picker';
import { FieldControl, FormField } from './form-field';
import { everyTestAsOwner } from '../../services/staff-access.testing';

@Component({
  imports: [AlertBanner],
  template: `<app-alert-banner [variant]="'info'"
    ><a class="text-sky-800" id="plain">Ver</a
    ><button class="bg-surface" id="solid">Ok</button></app-alert-banner
  >`,
})
class BannerHost {}

@Component({
  imports: [FormField, FieldControl, ReactiveFormsModule],
  template: `<app-form-field label="Nome" hint="Como no documento." [control]="c" [required]="true"
    ><input appFieldControl [formControl]="c"
  /></app-form-field>`,
})
class FieldHost {
  readonly c = new FormControl('', Validators.required);
}

const q = <T extends HTMLElement>(root: HTMLElement, selector: string): T =>
  root.querySelector(selector) as T;

describe('peças de formulário no visual novo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('campo: 48px, texto 16, raio do token, apoio de 14px e os vínculos de sempre', () => {
    const f = renderNext(FieldHost);
    const root = f.nativeElement as HTMLElement;
    const input = q<HTMLInputElement>(root, 'input');
    expect(input.className).toContain('next:min-h-12');
    expect(input.className).toContain('next:text-base');
    expect(input.className).toContain('next:rounded-field');
    const described = () => q(root, `#${input.getAttribute('aria-describedby')}`);
    expect(described().className).toContain('next:text-sm');
    f.componentInstance.c.markAsTouched();
    f.detectChanges();
    expect(described().getAttribute('role')).toBe('alert');
    expect(described().className).toContain('next:text-sm');
    expect(input.getAttribute('aria-required')).toBe('true');
  });

  it('aviso pintado: sem borda, com ícone e o mesmo papel', () => {
    const paint = {
      error: 'bg-rose-700',
      warning: 'bg-amber-300',
      success: 'bg-emerald-700',
      info: 'bg-brand-blue',
    };
    for (const [variant, fill] of Object.entries(paint)) {
      TestBed.resetTestingModule();
      const root = renderNext(AlertBanner, { variant, message: 'Oi' }).nativeElement as HTMLElement;
      const box = q(root, '[role]');
      expect(box.className).toContain(fill);
      expect(box.className).not.toMatch(/\bborder\b/);
      expect(box.getAttribute('role')).toBe(
        variant === 'error' || variant === 'warning' ? 'alert' : 'status',
      );
      expect(root.querySelector('app-icon')).not.toBeNull();
    }
  });

  it('aviso pintado: o link herda a cor; o botão com fundo próprio fica como está', () => {
    const root = renderNext(BannerHost).nativeElement as HTMLElement;
    expect(componentCss(q(root, '#plain'))).toContain('color: inherit');
    expect(componentCss(q(root, '#solid'))).not.toContain('color: inherit');
  });

  it('lista com busca no celular: folha, foco na busca, escolha fecha', () => {
    stubSheetHeight(500);
    const f = renderNext(SearchSelect, {
      label: 'Motorista',
      testId: 'driver',
      options: [
        { id: 'a', title: 'Ana' },
        { id: 'b', title: 'Bia', busy: true },
      ],
    });
    const root = f.nativeElement as HTMLElement;
    q(root, '.ss-f').click();
    f.detectChanges();
    expect(q(root, 'app-bottom-sheet h2').textContent).toContain('Motorista');
    expect(q(root, '.ss-q').hasAttribute('data-autofocus')).toBe(true);
    q(root, '[data-testid="driver-b"]').click();
    expect(f.componentInstance.value()).toBe('');
    q(root, '[data-testid="driver-a"]').click();
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('a');
    expect(q(root, '.ss-f').getAttribute('aria-expanded')).toBe('false');
  });

  it('lista com busca no computador: painel embaixo do campo, sem folha', () => {
    stubMedia('64rem');
    const f = renderNext(SearchSelect, {
      label: 'Motorista',
      options: [{ id: 'a', title: 'Ana' }],
    });
    const root = f.nativeElement as HTMLElement;
    q(root, '.ss-f').click();
    f.detectChanges();
    expect(root.querySelector('app-bottom-sheet')).toBeNull();
    expect(root.querySelector('.ss-pn')).not.toBeNull();
  });

  it('data: calendário no celular, campo de digitar no computador, o mesmo erro nos dois', () => {
    const phone = renderNext(DateField, { label: 'Data', value: '2026-12-30', max: '2026-12-22' });
    const root = phone.nativeElement as HTMLElement;
    expect(root.querySelector('app-calendar-field')).not.toBeNull();
    expect(root.textContent).toContain('A data não pode ser depois de 22/12/2026.');
    expect(phone.componentInstance.valid()).toBe(false);

    TestBed.resetTestingModule();
    stubMedia('64rem');
    const wide = renderNext(DateField, { label: 'Data', value: '2026-12-30', max: '2026-12-22' })
      .nativeElement as HTMLElement;
    expect(wide.querySelector('input[type="date"]')).not.toBeNull();
    expect(wide.textContent).toContain('A data não pode ser depois de 22/12/2026.');
  });

  it('um fundo só: a data e a lista com busca aceitam o dos campos vizinhos', () => {
    const search = renderNext(SearchSelect, { label: 'Motorista', options: [] });
    const css = componentCss(q(search.nativeElement as HTMLElement, '.ss-f'));
    expect(css).toContain('--field-fill');
    TestBed.resetTestingModule();
    const date = renderNext(DateField, { label: 'Data' }).nativeElement as HTMLElement;
    expect(componentCss(q(date, '.cf-f'))).toContain('--field-fill');
    TestBed.resetTestingModule();
    stubMedia('64rem');
    const typed = renderNext(DateField, { label: 'Data' }).nativeElement as HTMLElement;
    expect(q(typed, 'input').className).toContain('--field-fill');
  });

  it('período: De e Até abrem o calendário e só emitem com os dois', () => {
    const f = renderNext(DateRangePicker, { initialPreset: 'custom' });
    const root = f.nativeElement as HTMLElement;
    const seen: unknown[] = [];
    f.componentInstance.rangeChange.subscribe((r) => seen.push(r));
    const pick = (field: string) => {
      q(root, `[data-testid="${field}"]`).click();
      f.detectChanges();
      const days = root.querySelectorAll<HTMLElement>('td[data-day]:not(.off)');
      const day = days[9].dataset['day'];
      days[9].click();
      f.detectChanges();
      return day;
    };
    const from = pick('range-from');
    expect(seen).toEqual([]);
    const to = pick('range-to');
    expect(seen.at(-1)).toEqual({ from, to });
  });
});

describe('anexos no visual novo', () => {
  const file = { id: 1, name: 'cnh.pdf', sizeText: '2 KB', sent: false };
  const slot = (kind: string, files: (typeof file)[] = [], sent = false) => ({
    kind,
    label: kind,
    hint: 'Apoio.',
    files,
    sent,
  });
  /** Abre os 3 pontos do arquivo e devolve a ação pelo nome. */
  const menuItem = (f: ComponentFixture<unknown>, name: string): HTMLButtonElement => {
    q<HTMLButtonElement>(f.nativeElement as HTMLElement, '[aria-haspopup="menu"]').click();
    f.detectChanges();
    return Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      (item) => item.textContent!.trim() === name,
    )!;
  };
  const notes = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('[data-testid="attachment-note"]')).map((n) => n.textContent);

  it('cadastro: falta enviar, opcional, arquivo escolhido e enviado', () => {
    const f = renderNext(PendingDocumentsBlock, {
      description: 'Documentos do motorista.',
      slots: [
        slot('CNH'),
        slot('OTHER'),
        slot('CRLV', [file]),
        slot('NOTA_FISCAL', [{ ...file, sent: true }], true),
      ],
    });
    const root = f.nativeElement as HTMLElement;
    expect(notes(root)).toEqual(['Falta enviar', 'Opcional', 'cnh.pdf', 'Enviado']);
    const removed: unknown[] = [];
    f.componentInstance.fileRemoved.subscribe((id) => removed.push(id));
    // Só o arquivo ainda não enviado tem os 3 pontos; "Abrir" só com o arquivo em mãos.
    const dots = root.querySelectorAll<HTMLButtonElement>('[aria-haspopup="menu"]');
    expect(dots).toHaveLength(1);
    dots[0].click();
    f.detectChanges();
    const items = Array.from(document.querySelectorAll('[role="menuitem"]'), (i) => i.textContent!.trim());
    expect(items).toEqual(['Trocar arquivo', 'Remover']);
    const remove = document.querySelectorAll<HTMLButtonElement>('[aria-label="Remover cnh.pdf"]');
    expect(remove).toHaveLength(1);
    remove[0].click();
    expect(removed).toEqual([1]);
    expect(q<HTMLButtonElement>(root, '[data-doc-slot="NOTA_FISCAL"] button').disabled).toBe(true);
    expect(q(root, '[data-doc-slot="CRLV"] button').getAttribute('aria-label')).toMatch(
      /^Substituir CRLV/,
    );
  });

  it('cadastro: com o arquivo em mãos, "Abrir" mostra os bytes dele antes de enviar', () => {
    const open = vi.fn();
    const blob = new Blob(['x'], { type: 'application/pdf' });
    const f = renderNext(
      PendingDocumentsBlock,
      { description: 'Documentos.', slots: [slot('CRLV', [{ ...file, blob } as typeof file])] },
      [{ provide: DocumentPreviewService, useValue: { open } }],
    );
    menuItem(f, 'Abrir').click();
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ source: blob, fileName: 'cnh.pdf' }),
    );
  });

  it('detalhe: o menu do arquivo abre o visualizador e só remove depois de confirmar', () => {
    const doc = {
      id: 'd1',
      kind: 'CNH',
      kindLabel: 'CNH',
      fileName: 'cnh.pdf',
      sizeBytes: 2048,
      createdDate: '2026-03-02T12:00:00',
    };
    const open = vi.fn();
    const remove = vi.fn(() => of(undefined));
    const f = renderNext(
      DocumentsCard,
      {
        description: 'Documentos.',
        slotDefs: [{ kind: 'CNH', label: 'CNH', hint: 'Apoio.', required: true }],
        ops: { list: () => of([doc]), upload: vi.fn(), remove, signedUrl: vi.fn() },
      },
      [
        { provide: DocumentPreviewService, useValue: { open } },
        { provide: NotificationService, useValue: { success: vi.fn(), info: vi.fn() } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: () => 'erro' } },
      ],
    );
    f.detectChanges();
    menuItem(f, 'Abrir').click();
    f.detectChanges();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'cnh.pdf' }));
    menuItem(f, 'Remover').click();
    f.detectChanges();
    expect(remove).not.toHaveBeenCalled();
    const confirm = q(f.nativeElement as HTMLElement, 'app-confirm-dialog');
    Array.from(confirm.querySelectorAll('button'))
      .find((b) => /^(Remover|Excluir)/.test(b.textContent!.trim()))!
      .click();
    expect(remove).toHaveBeenCalledOnce();
  });

  it.each(['card', 'rows'] as const)(
    'detalhe (%s): folha abre Abrir e Remover; vazio pede o arquivo',
    (variant) => {
      const doc = {
        id: 'd1',
        kind: 'CNH',
        kindLabel: 'CNH',
        fileName: 'cnh.pdf',
        sizeBytes: 2048,
        createdDate: '2026-03-02T12:00:00',
      };
      const open = vi.fn();
      const def = (kind: string, required: boolean) => ({
        kind,
        label: kind,
        hint: 'Apoio.',
        required,
      });
      const f = renderNext(
        DocumentsCard,
        {
          variant,
          description: 'Documentos.',
          slotDefs: [def('CNH', true), def('ADDRESS_PROOF', true), def('OTHER', false)],
          ops: { list: () => of([doc]), upload: vi.fn(), remove: vi.fn(), signedUrl: vi.fn() },
        },
        [
          { provide: DocumentPreviewService, useValue: { open } },
          { provide: NotificationService, useValue: { success: vi.fn(), info: vi.fn() } },
          { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: () => 'erro' } },
        ],
      );
      const root = f.nativeElement as HTMLElement;
      f.detectChanges();
      expect(notes(root)).toEqual(['cnh.pdf', 'Falta enviar', 'Opcional']);
      expect(root.querySelectorAll('[aria-haspopup="menu"]')).toHaveLength(1);
      expect(root.querySelector('[data-kind="CNH"] [aria-haspopup="menu"]')).not.toBeNull();
      q(root, '[data-kind="CNH"] button').click();
      f.detectChanges();
      const actions = Array.from(
        root.querySelectorAll('app-bottom-sheet [sheetFooter] button'),
      ).map((b) => b.textContent!.trim());
      expect(actions).toEqual(['Abrir', 'Remover']);
      q(root, 'app-bottom-sheet [sheetFooter] button').click();
      expect(open).toHaveBeenCalledOnce();
      const picker = vi
        .spyOn(q<HTMLInputElement>(root, 'input[type="file"]'), 'click')
        .mockImplementation(() => undefined);
      q(root, '[data-kind="ADDRESS_PROOF"] button').click();
      expect(picker).toHaveBeenCalledOnce();
    },
  );
});

describe('proprietário do veículo no visual novo', () => {
  everyTestAsOwner();

  function mount(legacy: string | null, start = '', stored = '') {
    const control = new FormControl(start, { nonNullable: true });
    const owners = [
      { id: 'o1', fullName: 'Antônio', cpfMasked: '***.456' },
      { id: 'o2', fullName: 'Bruna', cpfMasked: '***.789', cnpjMasked: '**.***/****-81' },
    ];
    const f = renderNext(
      VehicleOwnerPicker,
      {
        control,
        documentType: new FormControl('', { nonNullable: true }),
        legacyMasked: legacy,
        storedOwnerId: stored,
      },
      [
        { provide: OwnersService, useValue: { list: () => of(owners) } },
        { provide: NotificationService, useValue: {} },
        { provide: ApiErrorService, useValue: {} },
      ],
    );
    f.detectChanges();
    const root = f.nativeElement as HTMLElement;
    const open = () => {
      q(root, '.ss-f').click();
      f.detectChanges();
      return Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'));
    };
    return { f, root, control, open };
  }

  it('escolhe pela lista com busca, escreve no formulário e acompanha quem escreve por fora', () => {
    const { f, root, control, open } = mount('***.111');
    expect(root.querySelector('select')).toBeNull();
    expect(q(root, '.ss-f').textContent).toContain('Manter o documento já informado');
    expect(q(root, '.ss-f').getAttribute('aria-describedby')).toBe('veiculo-owner-hint');
    open()[1].click();
    f.detectChanges();
    expect(control.value).toBe('o1');
    expect(control.dirty).toBe(true);
    control.setValue('');
    f.detectChanges();
    expect(q(root, '.ss-f').textContent).toContain('Manter o documento');
  });

  it('quem já escolheu consegue voltar a nenhum', () => {
    const { f, root, control, open } = mount(null, 'o1');
    const none = open()[0];
    expect(none.textContent).toContain('Nenhum proprietário');
    none.click();
    f.detectChanges();
    expect(control.value).toBe('');
    expect(q(root, '.ss-f').textContent).toContain('Nenhum proprietário');
  });

  it('carro com proprietário gravado: a escolha vazia mantém o atual, como o servidor faz', () => {
    const { f, root, control, open } = mount(null, 'o1', 'o1');
    const keep = open()[0];
    expect(keep.textContent).toContain('Manter o proprietário atual');
    keep.click();
    f.detectChanges();
    expect(control.value).toBe('');
    expect(q(root, '.ss-f').textContent).toContain('Manter o proprietário atual');
    expect(root.textContent).not.toContain('Nenhum proprietário');
  });

  it('a busca promete só o nome, e o que tem CPF e CNPJ mostra os dois mascarados', () => {
    const { root, open } = mount(null);
    const options = open();
    expect(q<HTMLInputElement>(root, '.ss-q').placeholder).toBe('Nome');
    expect(options[2].textContent).toContain('CPF ***.789');
    expect(options[2].textContent).toContain('CNPJ **.***/****-81');
  });
});
