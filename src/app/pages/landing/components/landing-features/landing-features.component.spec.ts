import { TestBed } from '@angular/core/testing';
import { LandingFeaturesComponent } from './landing-features.component';
import { stubIntersectionObserver } from '../../intersection-observer.testing';

describe('LandingFeaturesComponent', () => {
  stubIntersectionObserver();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LandingFeaturesComponent],
    }).compileComponents();
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(LandingFeaturesComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders 4 feature cards including the AI-friendly contract card', () => {
    const fixture = TestBed.createComponent(LandingFeaturesComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.features.length).toBe(4);
    const html: string = fixture.nativeElement.textContent ?? '';
    expect(html).toContain('Contrato pronto');
    expect(html).toContain('contrato.md');
    expect(html).toContain('ChatGPT');
  });
});
