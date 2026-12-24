import { FormControl } from '@angular/forms';
import { provideRouter } from '@angular/router';

import { renderNext } from '../../../services/ui-next.testing';
import type { Inspection } from '../../../types/inspection.types';
import type { AngleSlot } from '../capture-slots';
import { InspectionCaptureBoard } from './inspection-capture-board';

describe('InspectionCaptureBoard', () => {
  const inspection: Inspection = {
    id: 'insp-1',
    companyId: 'co-1',
    vehicleId: 'veh-1',
    rentalId: null,
    kind: 'FLEET',
    performedBy: 'user-1',
    performedAt: '2026-09-25T12:00:00Z',
    requiredAngles: [],
    capturedAngles: [],
  };

  const slot: AngleSlot = {
    angle: 'FRONT', label: 'Frente', optional: false, done: true, previewUrl: null, signedUrl: null,
    uploading: false, phase: null, failure: null, canRetry: false,
  };

  function render(slots: AngleSlot[]): HTMLElement {
    return renderNext(
      InspectionCaptureBoard,
      {
        inspection, status: 'PENDING', slots, done: slots.length, total: slots.length, missing: [],
        canCapture: true, odometerControl: new FormControl(''), odometerMessages: {},
      },
      [provideRouter([])],
    ).nativeElement as HTMLElement;
  }

  it('avisa, junto do botão, que as fotos não podem ser trocadas depois de enviar', () => {
    const el = render([slot]);
    const card = el.querySelector('[data-submit-inspection]')!.parentElement!;
    expect(card.textContent?.replace(/\s+/g, ' ')).toContain(
      'Ao enviar, esta vistoria vai para aprovação do dono e você não poderá trocar as fotos — a menos que ela seja recusada.',
    );
  });

  it('roteiro sem ângulos: diz que não há o que fotografar e não oferece Finalizar', () => {
    const el = render([]);
    expect(el.textContent).toContain(
      'Esta vistoria não tem ângulos no roteiro, então não há o que fotografar.',
    );
    expect(el.querySelector('[data-submit-inspection]')).toBeNull();
    expect(el.querySelector('app-sticky-action-bar')).toBeNull();
  });
});
