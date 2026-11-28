import { noise } from '@chainsafe/libp2p-noise';
import { yamux } from '@chainsafe/libp2p-yamux';
import { gossipsub } from '@libp2p/gossipsub';
import { identify } from '@libp2p/identify';
import { circuitRelayTransport } from '@libp2p/circuit-relay-v2';
import { webRTC } from '@libp2p/webrtc';
import { webSockets } from '@libp2p/websockets';

/**
 * Listen addresses for a Node peer. Direct WebSocket dial, no signaling server.
 * Same shape as @orbitdb/core 4.0.0 test/utils/create-helia.js Libp2pOptions.
 */
export const nodeListenAddresses = ['/ip4/0.0.0.0/tcp/0/ws'];

/**
 * Listen addresses for a browser peer. WebRTC plus the circuit-relay transport
 * so a peer can dial a relay the operator supplies. This process does not
 * start a relay or a webrtc-star signal server, and it does not bootstrap to
 * a public peer.
 */
export const browserListenAddresses = ['/webrtc', '/p2p-circuit'];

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
      circuitRelayTransport()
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
