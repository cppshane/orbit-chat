# <a href="https://orbitchat.dev">orbitchat.dev</a>

A backend-less, peer-to-peer, browser chat built with Angular, Helia, and OrbitDB.

`npm start` runs it locally.

[Post](https://shaneduffy.io/blog/decentralized-backend-building-an-angular-dapp-with-orbitdb-and-ipfs) - [Video](https://youtu.be/O7fxxp_q0es)

<img src="https://cdn.shaneduffy.io/blog/orbit-chat.gif" width="1000">

## Networking

Peers replicate with the OrbitDB sync protocol on `@orbitdb/core` 4. There is no webrtc-star signaling server, and the app does not start a relay process.

- Gossipsub publishes new log heads on the database topic.
- The libp2p protocol `/orbitdb/heads/<database>` exchanges heads between connected peers.
- The browser node listens with `@libp2p/webrtc` and can dial with `@libp2p/websockets` and `@libp2p/circuit-relay-v2`. `circuitRelayTransport` does not listen as a server.

OrbitDB's getting-started guide connects peers that already know each other's address by dialing that multiaddr. This app does the same. After startup it shows this peer's id and any multiaddrs libp2p is announcing. A browser does not announce a public address on its own. Paste another peer's multiaddr and the `/orbitdb/...` database address, then click Connect.

`dialPeers` in `src/environments/environment.ts` is empty. Add a multiaddr there only if you run your own circuit relay. Two browsers still cannot accept incoming connections without one, and this repo does not pick a public relay for you.

Leaving the page closes the database, stops OrbitDB, and stops the Helia node, so the process does not keep a listener open.

## Tests

- `npm test` runs the Angular unit tests.
- `npm run test:p2p` starts two in-process peers, dials one from the other over a WebSocket, replicates a message in both directions, then checks both nodes have stopped and the port is closed.
