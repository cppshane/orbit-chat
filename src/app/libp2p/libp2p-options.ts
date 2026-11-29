import { noise } from '@chainsafe/libp2p-noise';
import { yamux } from '@chainsafe/libp2p-yamux';
import { bootstrap, type BootstrapInit } from '@libp2p/bootstrap';
import { circuitRelayTransport } from '@libp2p/circuit-relay-v2';
import { dcutr } from '@libp2p/dcutr';
import { gossipsub } from '@libp2p/gossipsub';
import { identify } from '@libp2p/identify';
import { kadDHT } from '@libp2p/kad-dht';
import { ping } from '@libp2p/ping';
import { webRTC } from '@libp2p/webrtc';
import { webSockets } from '@libp2p/websockets';
import { publicBootstrapPeers } from './bootstrap-peers';

/**
 * Listen addresses for a Node peer. Direct WebSocket dial, no signaling server.
 * Same shape as @orbitdb/core 4.0.0 test/utils/create-helia.js Libp2pOptions.
 */
export const nodeListenAddresses = ['/ip4/0.0.0.0/tcp/0/ws'];

/**
 * Listen addresses for a browser peer. `/p2p-circuit` with no relay peer id
 * tells circuitRelayTransport to reserve a slot on a relay it discovers.
 * That reservation is AutoRelay in @libp2p/circuit-relay-v2 4. This process
 * does not run circuitRelayServer, so the browser is never a relay.
 */
export const browserListenAddresses = ['/webrtc', '/p2p-circuit'];

/**
 * How long the browser keeps its bootstrap connections tagged.
 *
 * The default tag expires after two minutes, which drops the connection a
 * browser needs for its relay reservation. @libp2p/bootstrap documents
 * `Infinity` for that case, but @libp2p/peer-store rejects a non-integer TTL
 * with "Tag ttl must be an integer". That throw aborts discovery before any
 * bootstrap peer is dialed, so AutoRelay never gets a hop peer and a second
 * browser cannot fetch the database. A week is an integer and outlasts a
 * session.
 */
export const browserBootstrapTagTTL = 7 * 24 * 60 * 60 * 1000;

/**
 * Bootstrap dialed by the browser node. timeout 0 dials as soon as the node
 * starts.
 */
export const browserBootstrap: BootstrapInit = {
  list: [...publicBootstrapPeers],
  timeout: 0,
  tagTTL: browserBootstrapTagTTL
};

const deprecatedSignalMarkers = ['webrtc-star', 'wrtc-star', 'p2p-webrtc-star'];

export function assertNoSignalServer(listen: readonly string[]): void {
  for (const address of listen) {
    for (const marker of deprecatedSignalMarkers) {
      if (address.includes(marker)) {
        throw new Error(`libp2p listen address still uses a signal server: ${address}`);
      }
    }
  }
}

/**
 * Allow dialing private and insecure websocket multiaddrs. libp2p's browser
 * gater refuses those by default, which would block a peer address the user
 * pasted. Returning false means "do not deny".
 */
function allowDial(): boolean {
  return false;
}

function sharedServices() {
  return {
    identify: identify(),
    pubsub: gossipsub({
      allowPublishToZeroTopicPeers: true
    })
  };
}

export function nodeLibp2pOptions() {
  // No public bootstrap here. The in-process replication test dials a
  // loopback socket and must not contact the public network.
  const options = {
    addresses: {
      listen: [...nodeListenAddresses]
    },
    transports: [
      webSockets()
    ],
    connectionEncrypters: [noise()],
    streamMuxers: [yamux()],
    connectionGater: {
      denyDialMultiaddr: allowDial
    },
    services: sharedServices()
  };
  assertNoSignalServer(options.addresses.listen);
  return options;
}

export function browserLibp2pOptions() {
  const options = {
    addresses: {
      listen: [...browserListenAddresses]
    },
    transports: [
      webSockets(),
      webRTC(),
      // Transport only. Reservations start because listen includes /p2p-circuit.
      circuitRelayTransport()
    ],
    connectionEncrypters: [noise()],
    streamMuxers: [yamux()],
    peerDiscovery: [
      bootstrap(browserBootstrap)
    ],
    connectionGater: {
      denyDialMultiaddr: allowDial
    },
    services: {
      ...sharedServices(),
      // Required by kad-dht. The browser answers pings; it does not run a relay.
      ping: ping(),
      // Client-only Amino DHT. The public bootstrap peers speak
      // /ipfs/kad/1.0.0, so one browser can publish the database manifest and
      // another can find that peer from the /orbitdb address alone. This node
      // does not serve DHT queries.
      dht: kadDHT({ clientMode: true }),
      // Direct Connection Upgrade through Relay. Runs after a reservation
      // connects two browsers, and tries to replace the relayed connection
      // with a direct WebRTC connection.
      dcutr: dcutr()
    }
  };
  assertNoSignalServer(options.addresses.listen);
  return options;
}
