import { Injectable, NgZone } from '@angular/core';
import { createOrbitDB, IPFSAccessController } from '@orbitdb/core';
import { multiaddr } from '@multiformats/multiaddr';
import { CID } from 'multiformats/cid';

const OPEN_RETRY_MS = 3000;
const DIAL_TIMEOUT_MS = 15000;

/**
 * OrbitDB open() loads the manifest with bitswap before the database exists.
 * With no peer that has the block, that load rejects after the storage
 * timeout (30s) as LoadBlockFailedError. It does not wait for heads to
 * replicate, and it does not retry. Those failures are worth retrying while
 * bootstrap, AutoRelay, and the DHT are still looking for the creator.
 */
export function isRetryableOpenError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  const message = err instanceof Error ? err.message : '';
  return name === 'LoadBlockFailedError'
    || name === 'TimeoutError'
    || message.includes('Failed to load block')
    || message.includes('The operation was aborted');
}

function cidsFromDatabase(database: any): CID[] {
  const cids: CID[] = [];
  for (const candidate of [database?.address, database?.access?.address]) {
    const text = candidate == null ? '' : String(candidate);
    const hash = text.split('/').filter(Boolean).pop();
    if (!hash) {
      continue;
    }
    try {
      cids.push(CID.parse(hash));
    } catch {
      // A local database name is not a CID. The opened address is.
    }
  }
  return cids;
}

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
  private connectGeneration = 0;
  private announcing = false;
  private announceQueued = false;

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
    this.announceDatabase();
    return String(this.database.address);
  }

  /**
   * Publish the open database manifest (and its access controller) as a DHT
   * provider record. Bitswap on another browser uses that record to dial us
   * from the /orbitdb address alone. Safe to call again when a circuit
   * address appears; overlapping calls collapse into one follow-up.
   */
  announceDatabase(): void {
    const database = this.database;
    const routing = this.ipfs?.routing;
    if (!database || typeof routing?.provide !== 'function') {
      return;
    }
    if (this.announcing) {
      this.announceQueued = true;
      return;
    }
    this.announcing = true;
    void this.provideManifests(database, routing).finally(() => {
      this.announcing = false;
      if (this.announceQueued && this.database) {
        this.announceQueued = false;
        this.announceDatabase();
      } else {
        this.announceQueued = false;
      }
    });
  }

  async connectToDatabase(
    address: string,
    peerMultiaddr?: string,
    onStatus?: (status: string) => void
  ): Promise<void> {
    const generation = ++this.connectGeneration;
    const report = (status: string) => {
      if (generation === this.connectGeneration) {
        onStatus?.(status);
      }
    };

    report('Connecting to OrbitDB database...');
    const dialable = peerMultiaddr?.trim();
    let dialFailed = false;
    if (dialable) {
      report('Dialing the peer address...');
      try {
        await this.ipfs.libp2p.dial(multiaddr(dialable), {
          signal: AbortSignal.timeout(DIAL_TIMEOUT_MS)
        });
      } catch (err) {
        console.error(err);
        dialFailed = true;
        report('Could not dial that peer address. Still looking for the database...');
      }
    }
    if (generation !== this.connectGeneration) {
      return;
    }
    if (!dialFailed) {
      report('Looking for a peer with this database...');
    }

    if (generation !== this.connectGeneration) {
      return;
    }
    if (this.database) {
      await this.database.close();
      this.database = null;
    }

    while (generation === this.connectGeneration) {
      try {
        this.database = await this.orbitdb.open(address);
        if (generation !== this.connectGeneration) {
          await this.database?.close();
          this.database = null;
          return;
        }
        this.watch();
        await this.updateMessages();
        this.announceDatabase();
        report('Connected!');
        return;
      } catch (err) {
        if (generation !== this.connectGeneration) {
          return;
        }
        if (!isRetryableOpenError(err)) {
          throw err;
        }
        console.error(err);
        report('No peer with this database yet. Still looking...');
        await new Promise((resolve) => setTimeout(resolve, OPEN_RETRY_MS));
      }
    }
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

  private async provideManifests(database: any, routing: { provide(cid: CID): Promise<void> }): Promise<void> {
    for (const cid of cidsFromDatabase(database)) {
      try {
        await routing.provide(cid);
      } catch (err) {
        console.warn('Could not announce database on the DHT', err);
      }
    }
  }

  private async stopInternal(): Promise<void> {
    this.connectGeneration++;
    this.announceQueued = false;
    const orbitdb = this.orbitdb;
    this.database = null;
    this.orbitdb = null;
    if (orbitdb) {
      await orbitdb.stop();
    }
  }
}
