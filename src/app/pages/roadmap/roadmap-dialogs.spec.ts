import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { RoadmapTaskDialog } from './roadmap-dialogs';

describe('RoadmapTaskDialog, visual novo', () => {
  function mount(submitting: boolean) {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(RoadmapTaskDialog);
    const form = new FormGroup({
      title: new FormControl('Ideia', { nonNullable: true, validators: Validators.required }),
      description: new FormControl('', { nonNullable: true }),
    });
    const inputs = {
      next: true,
      form,
      heading: 'Nova sugestão',
      submitLabel: 'Enviar',
      submitting,
      descriptionMaxLength: 500,
      titleMessages: {},
      descriptionMessages: {},
    };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    let sent = 0;
    fixture.componentInstance.submitted.subscribe(() => sent++);
    fixture.detectChanges();
    const title = (fixture.nativeElement as HTMLElement).querySelector('#task-title')!;
    const enter = () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      title.dispatchEvent(event);
      return event;
    };
    return { enter, sent: () => sent };
  }

  it('Enter no título envia uma vez e não deixa o navegador enviar de novo', () => {
    const { enter, sent } = mount(false);
    expect(enter().defaultPrevented).toBe(true);
    expect(sent()).toBe(1);
  });

  it('Enter enquanto salva não envia', () => {
    const { enter, sent } = mount(true);
    enter();
    expect(sent()).toBe(0);
  });
});
