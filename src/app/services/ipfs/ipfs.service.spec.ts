import { TestBed } from '@angular/core/testing';
import { browserBootstrap, browserBootstrapTagTTL, browserLibp2pOptions, nodeLibp2pOptions } from '../../libp2p/libp2p-options';
import { publicBootstrapPeers } from '../../libp2p/bootstrap-peers';
import { IpfsService } from './ipfs.service';

const upstreamBootstrapPeers = [
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmNnooDu7bfjPFoTZYxMNLWUQJyrVwtbZg5gBMjTezGAJN',
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmQCU2EcMqAqQPR2i9bChDtGNJchTbq5TbXJJ16u19uLTa',
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmbLHAnMoJPWSCR5Zhtx6BHJX9KiKNN6tpvbUcqanj75Nb',
  '/dnsaddr/bootstrap.libp2p.io/p2p/QmcZf59bWwK5XFi76CZX8cbJ4BhTzzA3gU1ZjYZcYW3dwt',
  '/dnsaddr/va1.bootstrap.libp2p.io/p2p/12D3KooWKnDdG3iXw9eTFijk3EWSunZcFi54Zka4wmtqtt6rPxc8',
  '/ip4/104.131.131.82/tcp/4001/p2p/QmaCpDMGvV2BGHeYERUEnRQAwe3N8SzbUtfsmvsqQLuvuJ',
  '/ip4/104.131.131.82/udp/4001/quic-v1/p2p/QmaCpDMGvV2BGHeYERUEnRQAwe3N8SzbUtfsmvsqQLuvuJ'
];

function peerIdFromMultiaddr(address: string): string {
  const marker = '/p2p/';
  return address.slice(address.lastIndexOf(marker) + marker.length);
}

function componentLogger() {
  const log = (() => undefined) as { (): void; error: () => void };
  log.error = () => undefined;
  return { forComponent: () => log };
}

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
    expect(options.connectionGater.denyDialMultiaddr()).toBeFalse();
    expect(options.services.pubsub).toBeTruthy();
    expect(options.services.identify).toBeTruthy();
    expect(options.services.ping).toBeTruthy();
    expect(options.services.dht).toBeTruthy();
    expect(options.services.dcutr).toBeTruthy();
    expect(Object.keys(options.services)).not.toContain('relay');
    expect(options.peerDiscovery.length).toBe(1);
  });

  it('browser bootstrap uses the upstream public libp2p list and does not dial it during the test', async () => {
    expect(publicBootstrapPeers).toEqual(upstreamBootstrapPeers);
    expect(browserBootstrap.list).toEqual(upstreamBootstrapPeers);
    expect(browserBootstrap.tagTTL).toBe(browserBootstrapTagTTL);
    expect(Number.isInteger(browserBootstrap.tagTTL)).toBeTrue();
    expect(browserBootstrap.timeout).toBe(0);

    const dialed: string[] = [];
    const createDiscovery = browserLibp2pOptions().peerDiscovery[0] as unknown as (components: {
      peerStore: { merge: (id: unknown, peer: { tags: Record<string, { ttl?: number }> }) => Promise<void> };
      logger: ReturnType<typeof componentLogger>;
      connectionManager: { openConnection: (peerId: { toString(): string }) => Promise<void> };
    }) => { start: () => void; stop: () => void };
    const discovery = createDiscovery({
      peerStore: {
        merge: (_id, peer) => {
          for (const tag of Object.values(peer.tags)) {
            if (tag.ttl != null && !Number.isInteger(tag.ttl)) {
              return Promise.reject(new Error('Tag ttl must be an integer'));
            }
          }
          return Promise.resolve();
        }
      },
      logger: componentLogger(),
      connectionManager: {
        openConnection: (peerId: { toString(): string }) => {
          dialed.push(peerId.toString());
          return Promise.resolve();
        }
      }
    });

    discovery.start();
    await new Promise((resolve) => setTimeout(resolve, 50));
    discovery.stop();

    expect(dialed).toEqual(upstreamBootstrapPeers.map(peerIdFromMultiaddr));
    expect(dialed.join(' ')).not.toContain('webrtc-star');
  });

  it('node libp2p options listen on a local websocket and not a signal server', () => {
    const options = nodeLibp2pOptions();
    expect(options.addresses.listen).toEqual(['/ip4/0.0.0.0/tcp/0/ws']);
    expect(options.addresses.listen.join(' ')).not.toContain('webrtc-star');
    expect('peerDiscovery' in options).toBeFalse();
    expect('dht' in options.services).toBeFalse();
    expect('ping' in options.services).toBeFalse();
  });

  it('stop resolves when the node was never started', async () => {
    await expectAsync(service.stop()).toBeResolved();
    await expectAsync(service.stop()).toBeResolved();
  });
});
