export const environment = {
  production: true,
  // Libp2p multiaddrs to dial after the node starts. Leave empty unless you
  // operate a circuit relay. This build does not embed a public signal server.
  dialPeers: [] as string[]
};
