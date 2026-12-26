import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ownedErrors } from './http-errors.context';
import { OwnerAccessService } from './owner-access.service';

describe('OwnerAccessService', () => {
  it('the invite takes the context of the screen that shows its own errors', () => {
    const post = vi.fn((_url: string, _body: unknown, _options: unknown) => of({}));
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: { post } }],
    });
    const context = ownedErrors();
    TestBed.inject(OwnerAccessService)
      .inviteWithLink('ow1', ' a@exemplo.test ', context)
      .subscribe();
    expect(post.mock.calls[0][0]).toMatch(/ow1\/access\/invite$/);
    expect(post.mock.calls[0][1]).toEqual({ email: 'a@exemplo.test' });
    expect(post.mock.calls[0][2]).toEqual({ context });
  });
});
