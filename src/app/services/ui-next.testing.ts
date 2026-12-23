import { EnvironmentProviders, Provider, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UiNext } from './ui-next.service';

/**
 * Teste: visual novo ligado, sem casca, sem sessão e sem `HttpClient`. Para um spec que já monta
 * o próprio `TestBed`, é mais uma linha em `providers`.
 *
 * Não põe a classe no `<html>`: o jsdom não aplica folha de estilo, então ela não provaria nada
 * e vazaria para o spec seguinte. As classes `next:` já estão no atributo `class` do elemento.
 */
export function provideUiNextOn(): Provider {
  const on: Pick<UiNext, 'on' | 'enterShell'> = {
    on: signal(true).asReadonly(),
    enterShell: () => () => undefined,
  };
  return { provide: UiNext, useValue: on };
}

/** Teste: monta `component` com o visual novo ligado. `renderNext(KpiCard, { label: 'Frota' })`. */
export function renderNext<T>(
  component: Type<T>,
  inputs: Record<string, unknown> = {},
  providers: (Provider | EnvironmentProviders)[] = [],
): ComponentFixture<T> {
  TestBed.configureTestingModule({ providers: [provideUiNextOn(), ...providers] });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture;
}

/** Os dois visuais, para `describe.each(LOOKS)`: a mesma prova com a chave desligada e ligada. */
export const LOOKS = [
  { look: 'visual de hoje', next: false },
  { look: 'visual novo', next: true },
] as const;

/** `providers: [...lookProviders(next)]` no TestBed de cada visual. */
export function lookProviders(next: boolean) {
  return next ? [provideUiNextOn()] : [];
}
