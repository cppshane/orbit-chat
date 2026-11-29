import { Injectable, NgZone } from '@angular/core';
import { createOrbitDB, IPFSAccessController } from '@orbitdb/core';
import { multiaddr } from '@multiformats/multiaddr';

/**
 * Events log replicated by OrbitDB's sync protocol: gossipsub on the
 * database topic, and the libp2p protocol /orbitdb/heads/<database>.
 */
@Injectable({
  providedIn: 'root'
})
export class OrbitdbService {
  messages: string[] = [];
  private ipfs: any;
  private orbitdb: any;
  private database: any;
  private stopping: Promise<void> | null = null;

  constructor(private zone: NgZone) {}

  async loadLocalInstance(ipfs: any): Promise<void> {
    this.ipfs = ipfs;
    this.orbitdb = await createOrbitDB({ ipfs, directory: 'orbit-chat' });
  }

  async createDatabase(): Promise<string> {
    const peerId = this.orbitdb.identity.id;
    this.database = await this.orbitdb.open('orbitchat.messages.' + peerId, {
      type: 'events',
      AccessController: IPFSAccessController({ write: ['*'] })
    });
    this.watch();
    await this.updateMessages();
    return String(this.database.address);
  }

  async connectToDatabase(address: string, peerMultiaddr?: string): Promise<void> {
    const dialable = peerMultiaddr?.trim();
    if (dialable) {
      await this.ipfs.libp2p.dial(multiaddr(dialable));
    }
    if (this.database) {
      await this.database.close();
      this.database = null;
    }
    this.database = await this.orbitdb.open(address);
    this.watch();
    await this.updateMessages();
  }

  localMultiaddrs(): string[] {
    const libp2p = this.ipfs?.libp2p;
    if (!libp2p) {
      return [];
    }
    const peerId = libp2p.peerId?.toString?.();
    const addresses = libp2p.getMultiaddrs?.().map((addr: { toString(): string }) => addr.toString()) ?? [];
    return peerId ? [`peer ${peerId}`, ...addresses] : addresses;
  }

  async sendMessage(message: string): Promise<void> {
    if (this.database && message) {
      await this.database.add(message);
    }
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

  private watch(): void {
    const refresh = () => {
      this.zone.run(() => {
        void this.updateMessages();
      });
    };
    this.database.events.on('update', refresh);
    this.database.events.on('join', refresh);
  }

  private async updateMessages(): Promise<void> {
    if (!this.database) {
      return;
    }
    const entries = await this.database.all();
    const next = entries.map((entry: { value: string }) => entry.value);
    this.messages.splice(0, this.messages.length, ...next);
  }

  private async stopInternal(): Promise<void> {
    const orbitdb = this.orbitdb;
    this.database = null;
    this.orbitdb = null;
    if (orbitdb) {
      await orbitdb.stop();
    }
  }
}
