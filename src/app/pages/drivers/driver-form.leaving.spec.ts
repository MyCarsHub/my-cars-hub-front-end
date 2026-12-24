import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { CepService } from '../../services/cep.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { DriverDocument, DriverResponse } from '../../types/driver.types';
import { DriverForm } from './driver-form';
import { savedMoment } from '../../components/core/result-sheet/saved-moment.testing';

/** O salvar que termina depois de sair: não envia o resto dos anexos, não avisa e não navega. */
describe.each(LOOKS)('DriverForm: o salvar que termina depois de sair ($look)', ({ next }) => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  function setup() {
    const saved = new Subject<DriverResponse>();
    const uploads: Subject<DriverDocument>[] = [];
    const uploadDocument = vi.fn(() => {
      const answer = new Subject<DriverDocument>();
      uploads.push(answer);
      return answer;
    });
    const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } },
        },
        { provide: DriverService, useValue: { create: vi.fn(() => saved), uploadDocument, listDocuments: () => of([]) } },
        { provide: CepService, useValue: { lookup: () => of(null) } },
        { provide: NotificationService, useValue: toast },
      ],
    });
    const session = TestBed.inject(SessionService);
    session.setItem('selectedCompanyId', 'empresa-a');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const claim = vi.spyOn(TestBed.inject(ApiErrorService), 'claim');
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
    const c = fixture.componentInstance as unknown as {
      form: DriverForm['form'];
      submit(): void;
      onDocFilePicked(p: { kind: string; file: File }): void;
      error(): string | null;
    };
    c.form.patchValue({
      name: 'João Exemplo',
      document: { type: 'CPF', value: '52998224725' },
      contact: { email: 'joao@exemplo.com', phone: '11987654321' },
    });
    for (const kind of ['CNH', 'ADDRESS_PROOF']) {
      c.onDocFilePicked({ kind, file: new File(['x'], `${kind}.pdf`, { type: 'application/pdf' }) });
    }
    c.submit();
    const answer = () => {
      saved.next({ id: 'drv-1', contact: { email: 'joao@exemplo.com' } } as unknown as DriverResponse);
      saved.complete();
    };
    const sent = (i: number) => {
      uploads[i].next({} as DriverDocument);
      uploads[i].complete();
    };
    const quiet = () => {
      expect(savedMoment()).toBeNull();
      for (const say of Object.values(toast)) expect(say).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    };
    return { fixture, session, uploadDocument, uploads, toast, claim, c, answer, sent, quiet };
  }

  const leavings = [
    ['saiu da tela', (s: ReturnType<typeof setup>) => s.fixture.destroy()],
    ['trocou de empresa', (s: ReturnType<typeof setup>) => s.session.setItem('selectedCompanyId', 'empresa-b')],
  ] as const;

  it('ficando na tela, envia os dois anexos e avisa', () => {
    const s = setup();
    s.answer();
    s.sent(0);
    s.sent(1);
    expect(s.uploadDocument).toHaveBeenCalledTimes(2);
    TestBed.tick();
    expect(s.toast.success).toHaveBeenCalledTimes(next ? 0 : 1);
    expect(savedMoment() !== null).toBe(next);
  });

  it.each(leavings)('%s antes de o cadastro responder: nenhum anexo sobe', (_, leave) => {
    const s = setup();
    leave(s);
    s.answer();
    expect(s.uploadDocument).not.toHaveBeenCalled();
    s.quiet();
  });

  it.each(leavings)('%s no meio dos anexos: o segundo não sobe', (_, leave) => {
    const s = setup();
    s.answer();
    leave(s);
    s.sent(0);
    expect(s.uploadDocument).toHaveBeenCalledTimes(1);
    s.quiet();
  });

  it.each(leavings)('%s e o anexo falhou: a falha fica para o aviso geral, não some', (_, leave) => {
    const s = setup();
    s.answer();
    leave(s);
    s.uploads[0].error(new HttpErrorResponse({ status: 500 }));
    expect(s.claim).not.toHaveBeenCalled();
    expect(s.c.error()).toBeNull();
    s.quiet();
  });
});
