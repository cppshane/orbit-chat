import { TestBed } from '@angular/core/testing';

import { OrbitdbService } from './orbitdb.service';

describe('OrbitdbService', () => {
  let service: OrbitdbService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(OrbitdbService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('stop resolves when OrbitDB was never started', async () => {
    await expectAsync(service.stop()).toBeResolved();
    await expectAsync(service.stop()).toBeResolved();
  });
});
