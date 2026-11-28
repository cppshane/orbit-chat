import { TestBed } from '@angular/core/testing';
import { browserLibp2pOptions, nodeLibp2pOptions } from '../../libp2p/libp2p-options';
import { IpfsService } from './ipfs.service';

describe('IpfsService', () => {
  let service: IpfsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(IpfsService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('browser libp2p options do not use a webrtc-star signal server', () => {
    const options = browserLibp2pOptions();
    expect(options.addresses.listen).toEqual(['/webrtc', '/p2p-circuit']);
    expect(options.addresses.listen.join(' ')).not.toContain('webrtc-star');
    expect('peerDiscovery' in options).toBeFalse();
    expect(options.connectionGater.denyDialMultiaddr()).toBeFalse();
    expect(options.services.pubsub).toBeTruthy();
    expect(options.services.identify).toBeTruthy();
  });

  it('node libp2p options listen on a local websocket and not a signal server', () => {
    const options = nodeLibp2pOptions();
    expect(options.addresses.listen).toEqual(['/ip4/0.0.0.0/tcp/0/ws']);
    expect(options.addresses.listen.join(' ')).not.toContain('webrtc-star');
    expect('peerDiscovery' in options).toBeFalse();
  });

  it('stop resolves when the node was never started', async () => {
    await expectAsync(service.stop()).toBeResolved();
    await expectAsync(service.stop()).toBeResolved();
  });
});
