# <a href="https://orbitchat.dev">orbitchat.dev</a>

A backend-less, peer-to-peer, browser chat built with Angular, Helia, and OrbitDB.

`npm start` runs it locally.

[Post](https://shaneduffy.io/blog/decentralized-backend-building-an-angular-dapp-with-orbitdb-and-ipfs) - [Video](https://youtu.be/O7fxxp_q0es)

<img src="https://cdn.shaneduffy.io/blog/orbit-chat.gif" width="1000">

## Networking

Peers replicate with the OrbitDB sync protocol on `@orbitdb/core` 4. There is no webrtc-star signaling server, and the app does not run a relay.

- Gossipsub publishes new log heads on the database topic.
- The libp2p protocol `/orbitdb/heads/<database>` exchanges heads between connected peers.
- The browser node listens with `@libp2p/webrtc` and dials with `@libp2p/websockets` and `@libp2p/circuit-relay-v2`. `circuitRelayTransport` is a client transport. The browser does not call `circuitRelayServer`.
- `@libp2p/bootstrap` dials the public Amino DHT bootstrap list from [conf.ipfs-mainnet.org/autoconf.json](https://conf.ipfs-mainnet.org/autoconf.json). Those peers publish `/wss` addresses and the circuit-relay hop protocol. The bootstrap connection is tagged for a week. The bootstrap docs suggest `Infinity`, but the peer store rejects a non-integer TTL and that error used to abort discovery before any bootstrap peer was dialed.
- `@libp2p/kad-dht` runs in client mode, with `@libp2p/ping` because the DHT requires it. The browser does not answer DHT queries. Creating or opening a database publishes its manifest CID. Connecting with only an `/orbitdb/...` address asks the DHT which peer has that block, then bitswap loads the manifest. `open` returns once the manifest is loaded. Head replication runs after that.
- Listening on `/p2p-circuit` is AutoRelay in this libp2p version: the transport reserves a slot on a connected hop peer, then `@libp2p/dcutr` tries to upgrade that relayed connection to a direct WebRTC connection. Two browsers on different networks can meet that way without a hand-configured relay multiaddr.

After startup the page shows this peer's id on one line and the OrbitDB database address to copy into another browser. Listen multiaddrs, including circuit addresses from a relay reservation, stay off the page. Paste another peer's `/orbitdb/...` database address and click Connect. The status moves from "Connecting to OrbitDB database..." to "Looking for a peer with this database...". If the manifest is not reachable yet, OrbitDB's block load fails after about 30 seconds and the page says "No peer with this database yet. Still looking..." while open is retried. It does not sit on the connecting line. The peer multiaddr field is optional. A pasted multiaddr that cannot be dialed gives up after 15 seconds and the page keeps looking.

`dialPeers` in `src/environments/environment.ts` is an optional override. Add a multiaddr there to dial a specific peer or a relay you run yourself. It is not required.

Leaving the page closes the database, stops OrbitDB, and stops the Helia node, so the process does not keep a listener open.

## Tests

- `npm test` runs the Angular unit tests.
- `npm run test:p2p` starts two in-process peers, dials one from the other over a WebSocket, replicates a message in both directions, then checks both nodes have stopped and the port is closed.
