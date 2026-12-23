import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UiNext } from '../../../services/ui-next.service';
import { RenewActions } from './renew-actions';

describe.each([true, false])('RenewActions, new look: %s', (newLook) => {
  function mount(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      imports: [RenewActions],
      providers: [{ provide: UiNext, useValue: { on: signal(newLook) } }],
    });
    const fixture = TestBed.createComponent(RenewActions);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const calls = { fit: vi.fn(), send: vi.fn(), dismiss: vi.fn() };
    fixture.componentInstance.fit.subscribe(calls.fit);
    fixture.componentInstance.send.subscribe(calls.send);
    fixture.componentInstance.dismiss.subscribe(calls.dismiss);
    fixture.detectChanges();
    const tap = (id: string) =>
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>(`[data-testid="renew-${id}"]`)
        ?.click();
    return { calls, tap, host: fixture.nativeElement as HTMLElement };
  }

  it('sends only what the sheet allows, and once', () => {
    const { calls, tap } = mount({ canSubmit: true });
    tap('submit');
    tap('cancel');
    expect(calls.send).toHaveBeenCalledTimes(1);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });

  it.each([{ canSubmit: false }, { canSubmit: false, busy: true, saving: true }])(
    'sends nothing with %o',
    (inputs) => {
      const { calls, tap } = mount(inputs);
      tap('submit');
      expect(calls.send).not.toHaveBeenCalled();
    },
  );

  it('car taken: a shorter renewal, or back', () => {
    const { calls, tap, host } = mount({ taken: true, canFit: true, until: '10/01' });
    expect(host.textContent).toContain('Renovar até 10/01');
    expect(host.querySelector('[data-testid="renew-submit"]')).toBeNull();
    tap('fit');
    tap('back');
    expect(calls.fit).toHaveBeenCalledTimes(1);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });
});
