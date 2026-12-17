import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { LayoutStore } from '../core/layouts/layout.store';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnersService } from '../../services/owners.service';
import { SessionService } from '../../services/session.service';
import { OwnerAccessState, OwnerAccessStatus } from '../../types/owner-access.types';
import { Owner } from '../../types/owner.types';
import { OWNER_PICKER_SEARCH_FROM } from './owner-invite-picker';
import { OwnerInviteShortcut } from './owner-invite-shortcut';

function owner(id: string, fullName: string): Owner {
  return {
    id,
    createdDate: null,
    fullName,
    cpfMasked: '***.***.**X-56',
    cnpjMasked: null,
    phone: null,
    email: null,
    pixKeyMasked: null,
    feeType: null,
    feeValue: null,
    payoutFrequency: null,
    administratorName: null,
    consentAt: null,
    vehicleCount: 1,
    complete: false,
  };
}

const OWNERS = [
  owner('o2', 'Beatriz Lima'),
  owner('o1', 'Antônio Ribeiro'),
  owner('o3', 'Carlos Souza'),
];
const STATES: Record<string, OwnerAccessState> = { o1: 'NONE', o2: 'INVITED', o3: 'ACTIVE' };

/** O atalho "Convidar proprietário" de Convites e Membros: quem vê, a lista e para onde leva. */
describe('OwnerInviteShortcut', () => {
  /** Leituras de estado ainda abertas: sobe ao assinar, desce ao cancelar ou terminar. */
  let inFlight = 0;
  const pending = (): Observable<OwnerAccessStatus> =>
    new Observable<OwnerAccessStatus>(() => {
      inFlight++;
      return () => inFlight--;
    });

  function setup(
    role: string | null,
    owners: Owner[] = OWNERS,
    failStatusFor: string | null = null,
    status?: (id: string) => Observable<OwnerAccessStatus>,
  ) {
    TestBed.resetTestingModule();
    inFlight = 0;
    const currentRole = signal(role);
    const tenant = signal({ id: 'c1' });
    TestBed.configureTestingModule({
      imports: [OwnerInviteShortcut],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: { getCompanyRoleFromToken: () => currentRole(), getItem: () => null },
        },
        { provide: LayoutStore, useValue: { selectedTenant: tenant } },
        { provide: OwnersService, useValue: { list: () => of(owners) } },
        {
          provide: OwnerAccessService,
          useValue: {
            status: (id: string): Observable<OwnerAccessStatus> =>
              status
                ? status(id)
                : id === failStatusFor
                  ? throwError(() => new Error('falhou'))
                  : of({ state: STATES[id] ?? 'NONE' }),
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerInviteShortcut);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const openSheet = () => {
      (el.querySelector('[data-owner-invite-open]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    /** Troca de empresa: o token novo chega antes, o tenant é gravado depois. */
    const switchCompany = (nextRole: string | null) => {
      currentRole.set(nextRole);
      tenant.set({ id: 'c2' });
      fixture.detectChanges();
    };
    return { fixture, el, navigate, openSheet, switchCompany };
  }

  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it.each(['OWNER', 'MANAGER'])(
    'aparece para %s, com a frase do que o dono do carro vê',
    (role) => {
      const { el } = setup(role);
      const card = el.querySelector('[data-owner-invite-shortcut]');
      expect(card).not.toBeNull();
      expect(text(card)).toContain('Convidar proprietário');
      expect(text(card)).toContain('O dono do carro acompanha os carros dele, repasses e multas.');
    },
  );

  it.each(['DRIVER', 'VEHICLE_OWNER', null])('fica escondido para %s', (role) => {
    const { el } = setup(role);
    expect(el.querySelector('[data-owner-invite-shortcut]')).toBeNull();
  });

  it('a folha lista os proprietários em ordem, com o chip do acesso de cada um', () => {
    const { el, openSheet } = setup('OWNER');
    openSheet();
    const options = Array.from(el.querySelectorAll('[data-owner-picker-option]'));
    expect(options.map((o) => o.getAttribute('data-owner-id'))).toEqual(['o1', 'o2', 'o3']);
    expect(options.map((o) => text(o.querySelector('[data-owner-picker-state]')))).toEqual([
      'Sem acesso',
      'Convite enviado',
      'Ativo',
    ]);
    // Poucos proprietários: a lista cabe de uma olhada, sem busca.
    expect(el.querySelector('[data-owner-picker-search]')).toBeNull();
  });

  it('um estado que falha só deixa aquela linha sem chip', () => {
    const { el, openSheet } = setup('OWNER', OWNERS, 'o2');
    openSheet();
    const chips = Array.from(el.querySelectorAll('[data-owner-picker-option]')).map((o) =>
      o.querySelector('[data-owner-picker-state]'),
    );
    expect(chips[0]).not.toBeNull();
    expect(chips[1]).toBeNull();
    expect(chips[2]).not.toBeNull();
  });

  it('escolher um proprietário leva ao detalhe dele com ?convidar=1', () => {
    const { el, navigate, openSheet } = setup('MANAGER');
    openSheet();
    (el.querySelector('[data-owner-id="o2"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/proprietarios', 'o2'], {
      queryParams: { convidar: 1 },
    });
  });

  it('sem proprietários: "Nenhum proprietário cadastrado" e o botão que leva ao cadastro', () => {
    const { el, openSheet } = setup('OWNER', []);
    openSheet();
    const empty = el.querySelector('[data-owner-picker-empty]');
    expect(text(empty)).toContain('Nenhum proprietário cadastrado');
    const link = el.querySelector('[data-owner-picker-create]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/proprietarios/novo');
  });

  it('com muitos proprietários, a busca filtra pelo nome sem acento', () => {
    const many = Array.from({ length: OWNER_PICKER_SEARCH_FROM }, (_, i) =>
      owner(`x${i}`, `Pessoa ${i}`),
    );
    const { fixture, el, openSheet } = setup('OWNER', [...many, owner('o9', 'João Conceição')]);
    openSheet();
    const search = el.querySelector('[data-owner-picker-search]') as HTMLInputElement;
    search.value = 'joao conce';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const ids = Array.from(el.querySelectorAll('[data-owner-picker-option]')).map((o) =>
      o.getAttribute('data-owner-id'),
    );
    expect(ids).toEqual(['o9']);
  });

  it('reavalia o papel ao trocar de empresa', () => {
    const { el, switchCompany } = setup('OWNER');
    expect(el.querySelector('[data-owner-invite-shortcut]')).not.toBeNull();
    switchCompany('DRIVER');
    expect(el.querySelector('[data-owner-invite-shortcut]')).toBeNull();
    switchCompany('MANAGER');
    expect(el.querySelector('[data-owner-invite-shortcut]')).not.toBeNull();
  });

  it('fechar a folha cancela as leituras de estado ainda em voo', () => {
    const { fixture, el, openSheet } = setup('OWNER', OWNERS, null, pending);
    openSheet();
    expect(inFlight).toBe(OWNERS.length);
    expect(el.querySelector('[data-owner-picker-state]')).toBeNull();
    fixture.debugElement.query(By.directive(BottomSheet)).componentInstance.closed.emit();
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-picker]')).toBeNull();
    expect(inFlight).toBe(0);
  });

  it('a busca sem resultado é só texto, sem moldura', () => {
    const many = Array.from({ length: OWNER_PICKER_SEARCH_FROM }, (_, i) =>
      owner(`x${i}`, `Pessoa ${i}`),
    );
    const { fixture, el, openSheet } = setup('OWNER', many);
    openSheet();
    const search = el.querySelector('[data-owner-picker-search]') as HTMLInputElement;
    search.value = 'ninguém';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const noMatch = el.querySelector('[data-owner-picker-no-match]') as HTMLElement;
    expect(text(noMatch)).toBe('Nenhum proprietário encontrado com essa busca.');
    expect(noMatch.className).not.toMatch(/\bborder/);
  });

  it('erro ao carregar: texto neutro, sem cor de status, e o botão de tentar de novo', () => {
    TestBed.resetTestingModule();
    const { el, openSheet } = setupFailingList();
    openSheet();
    const alert = el.querySelector('[data-owner-picker-error] [role="alert"]') as HTMLElement;
    expect(alert.className).toContain('text-fg-muted');
    expect(alert.className).not.toMatch(/rose|red/);
    expect(text(el.querySelector('[data-owner-picker-error] button'))).toBe('Tentar novamente');
  });

  function setupFailingList() {
    TestBed.configureTestingModule({
      imports: [OwnerInviteShortcut],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: { getCompanyRoleFromToken: () => 'OWNER', getItem: () => null },
        },
        { provide: LayoutStore, useValue: { selectedTenant: signal({ id: 'c1' }) } },
        { provide: OwnersService, useValue: { list: () => throwError(() => new Error('x')) } },
        { provide: OwnerAccessService, useValue: { status: () => of({ state: 'NONE' }) } },
      ],
    });
    const fixture = TestBed.createComponent(OwnerInviteShortcut);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const openSheet = () => {
      (el.querySelector('[data-owner-invite-open]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { el, openSheet };
  }
});
