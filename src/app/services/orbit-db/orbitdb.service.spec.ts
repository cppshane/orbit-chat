import { TestBed } from '@angular/core/testing';

import { isRetryableOpenError, OrbitdbService } from './orbitdb.service';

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

  it('retries when the manifest block is not available yet', () => {
    expect(isRetryableOpenError({ name: 'LoadBlockFailedError', message: 'Failed to load block for bafyrei' })).toBeTrue();
    const timeout = new Error('The operation was aborted due to timeout');
    timeout.name = 'TimeoutError';
    expect(isRetryableOpenError(timeout)).toBeTrue();
    expect(isRetryableOpenError(new Error('invalid multiaddr'))).toBeFalse();
    expect(isRetryableOpenError(null)).toBeFalse();
  });
});
