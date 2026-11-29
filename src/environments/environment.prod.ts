export const environment = {
  production: true,
  // Optional multiaddrs dialed after startup. Leave empty to meet other
  // browsers through the public libp2p bootstrap nodes and AutoRelay.
  dialPeers: [] as string[]
};
