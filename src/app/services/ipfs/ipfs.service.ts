import { Injectable } from '@angular/core';
import { bitswap } from '@helia/block-brokers';
import { libp2pRouting } from '@helia/routers';
import { IDBBlockstore } from 'blockstore-idb';
import { createHelia } from 'helia';
import { createLibp2p } from 'libp2p';
import { multiaddr } from '@multiformats/multiaddr';
import { browserLibp2pOptions } from '../../libp2p/libp2p-options';
import { environment } from '../../../environments/environment';

/**
 * Browser Helia node. The previous ipfs-core node dialed a public webrtc-star
 * signal server from its constructor and nothing ever called stop(). This
 * service bootstraps to the public libp2p nodes in browserLibp2pOptions and
 * lets circuitRelayTransport reserve a relay. environment.dialPeers is an
 * optional extra dial, empty by default. stop() shuts the node down.
 */
@Injectable({
  providedIn: 'root'
})
export class IpfsService {
  private node: any = null;
  private blockstore: IDBBlockstore | null = null;
  private starting: Promise<any> | null = null;
  private stopping: Promise<void> | null = null;

  getLocalNode(): Promise<any> {
    if (this.stopping) {
      return this.stopping.then(() => this.getLocalNode());
    }
    if (this.node) {
      return Promise.resolve(this.node);
    }
    if (!this.starting) {
      this.starting = this.createNode();
    }
    return this.starting;
  }

  async stop(): Promise<void> {
    if (this.stopping) {
      return this.stopping;
    }
    this.stopping = this.stopInternal();
    try {
      await this.stopping;
    } finally {
      this.stopping = null;
    }
  }

  private async createNode(): Promise<any> {
    let libp2p: any = null;
    let blockstore: IDBBlockstore | null = null;
    try {
      libp2p = await createLibp2p(browserLibp2pOptions());
      blockstore = new IDBBlockstore('orbit-chat-blocks');
      await blockstore.open();
      this.blockstore = blockstore;

      const ipfs = await createHelia({
        libp2p,
        blockstore,
        blockBrokers: [bitswap()],
        // Bitswap asks this router for the peer that has a block. The DHT
        // service above is that router. Public HTTP gateways do not have a
        // private chat manifest, so they are not queried.
        routers: [libp2pRouting(libp2p)]
      });
      this.node = ipfs;

      for (const addr of environment.dialPeers) {
        const trimmed = addr.trim();
        if (trimmed) {
          await ipfs.libp2p.dial(multiaddr(trimmed));
        }
      }

      return ipfs;
    } catch (err) {
      this.starting = null;
      this.node = null;
      if (libp2p) {
        try {
          await libp2p.stop();
        } catch {
          // The node may not have finished starting.
        }
      }
      if (blockstore) {
        this.blockstore = null;
        try {
          await blockstore.close();
        } catch {
          // The store may not have opened.
        }
      }
      throw err;
    }
  }

  private async stopInternal(): Promise<void> {
    const starting = this.starting;
    this.starting = null;
    let node = this.node;
    if (!node && starting) {
      try {
        node = await starting;
      } catch {
        node = null;
      }
    }
    this.node = null;
    const blockstore = this.blockstore;
    this.blockstore = null;

    if (node) {
      await node.stop();
    }
    if (blockstore) {
      try {
        await blockstore.close();
      } catch {
        // Helia may already have closed the store.
      }
    }
  }
}
