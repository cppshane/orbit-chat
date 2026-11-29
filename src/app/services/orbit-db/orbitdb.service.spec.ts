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

  it('reports the peer id and leaves listen multiaddrs off the label', () => {
    const peerId = '12D3KooWLknw79a8YnfH6NaF4q4ys5dJ5FF6zSxXBztehX5w2Nva';
    const relay = '12D3KooWNC45JMiJH4S7Ss3TBdxkYBMpijaCNTPokXs7SyqC9AHh';
    const circuit = '/dns4/205-250-111-107.example.libp2p.direct/tcp/4001/tls/ws/p2p/'
      + relay + '/p2p-circuit/webrtc/p2p/' + peerId;
    const plain = '/ip4/205.250.111.107/tcp/4001/p2p/' + relay + '/p2p-circuit/p2p/' + peerId;
    (service as unknown as { ipfs: unknown }).ipfs = {
      libp2p: {
        peerId: { toString: () => peerId },
        getMultiaddrs: () => [{ toString: () => circuit }, { toString: () => plain }]
      }
    };

    expect(service.localPeerId()).toBe('peer ' + peerId);
    expect(service.localPeerId()).not.toContain('p2p-circuit');
    expect(service.localPeerId()).not.toContain('/ip4/');
    expect(service.localPeerId()).not.toContain('\n');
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
