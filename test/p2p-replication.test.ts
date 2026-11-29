import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bitswap } from '@helia/block-brokers';
import { MemoryBlockstore } from 'blockstore-core';
import { createHelia } from 'helia';
import { createLibp2p } from 'libp2p';
import { multiaddr } from '@multiformats/multiaddr';
import { createOrbitDB, IPFSAccessController } from '@orbitdb/core';
import { browserBootstrap, browserBootstrapTagTTL, browserLibp2pOptions, nodeLibp2pOptions } from '../src/app/libp2p/libp2p-options';
import { publicBootstrapPeers } from '../src/app/libp2p/bootstrap-peers';

async function waitFor(predicate: () => Promise<boolean> | boolean, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('timed out');
}

async function createPeer() {
  const libp2p = await createLibp2p(nodeLibp2pOptions());
  return createHelia({
    libp2p,
    blockstore: new MemoryBlockstore(),
    blockBrokers: [bitswap()]
  });
}

function loopbackWebsocket(ipfs: any): string {
  const address = ipfs.libp2p.getMultiaddrs()
    .map((addr: { toString(): string }) => addr.toString())
    .find((value: string) => value.includes('/ip4/127.0.0.1/') && value.includes('/ws'));
  if (!address) {
    throw new Error('peer did not announce a loopback websocket address');
  }
  if (address.includes('webrtc-star') || address.includes('p2p-webrtc-star')) {
    throw new Error(`peer announced a signal server address: ${address}`);
  }
  return address;
}

function tcpPort(address: string): number {
  const match = address.match(/\/tcp\/(\d+)/);
  if (!match) {
    throw new Error(`no tcp port in ${address}`);
  }
  return Number(match[1]);
}

function expectPortClosed(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const finish = (error?: Error) => {
      socket.removeAllListeners();
      socket.destroy();
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    socket.once('connect', () => finish(new Error(`port ${port} is still accepting connections`)));
    socket.once('error', () => finish());
  });
}

test('browser config bootstraps to the public list and does not run a relay server', () => {
  const browser = browserLibp2pOptions();
  const node = nodeLibp2pOptions();
  assert.deepEqual([...publicBootstrapPeers], [...browserBootstrap.list]);
  assert.equal(browser.peerDiscovery.length, 1);
  assert.equal(browserBootstrap.tagTTL, browserBootstrapTagTTL);
  assert.equal(Number.isInteger(browserBootstrap.tagTTL), true);
  assert.equal('dcutr' in browser.services, true);
  assert.equal('dht' in browser.services, true);
  assert.equal('ping' in browser.services, true);
  assert.equal('relay' in browser.services, false);
  assert.equal(browser.addresses.listen.includes('/p2p-circuit'), true);
  assert.equal('peerDiscovery' in node, false);
  assert.equal('dht' in node.services, false);
  assert.equal(node.addresses.listen.some((address) => address.includes('bootstrap.libp2p.io')), false);
});

test('opening a remote address with no peer rejects instead of hanging', async () => {
  const dir1 = await mkdtemp(join(tmpdir(), 'orbit-chat-open-1-'));
  const dir2 = await mkdtemp(join(tmpdir(), 'orbit-chat-open-2-'));
  const ipfs1 = await createPeer();
  const ipfs2 = await createPeer();
  let orbit1: any;
  let orbit2: any;

  try {
    orbit1 = await createOrbitDB({ ipfs: ipfs1, directory: dir1 });
    orbit2 = await createOrbitDB({ ipfs: ipfs2, directory: dir2 });
    const db1 = await orbit1.open('orbitchat.messages.missing-peer', {
      type: 'events',
      AccessController: IPFSAccessController({ write: ['*'] })
    });

    const started = Date.now();
    await assert.rejects(orbit2.open(db1.address), (err: unknown) => {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      const message = err instanceof Error ? err.message : String(err);
      assert.match(`${name} ${message}`, /LoadBlockFailedError|Failed to load block|TimeoutError|aborted/i);
      return true;
    });
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 45000, `open stayed pending for ${elapsed}ms`);
    await db1.close();
  } finally {
    if (orbit1) {
      await orbit1.stop();
    }
    if (orbit2) {
      await orbit2.stop();
    }
    await ipfs1.stop();
    await ipfs2.stop();
    await rm(dir1, { recursive: true, force: true });
    await rm(dir2, { recursive: true, force: true });
  }
});

test('two peers replicate an events log over libp2p without a signal server', async () => {
  const dir1 = await mkdtemp(join(tmpdir(), 'orbit-chat-1-'));
  const dir2 = await mkdtemp(join(tmpdir(), 'orbit-chat-2-'));
  const ipfs1 = await createPeer();
  const ipfs2 = await createPeer();
  let orbit1: any;
  let orbit2: any;
  let port = 0;

  try {
    const peerAddress = loopbackWebsocket(ipfs1);
    port = tcpPort(peerAddress);
    await ipfs2.libp2p.dial(multiaddr(peerAddress));
    assert.ok(ipfs2.libp2p.getPeers().length >= 1);

    orbit1 = await createOrbitDB({ ipfs: ipfs1, directory: dir1 });
    orbit2 = await createOrbitDB({ ipfs: ipfs2, directory: dir2 });

    const db1 = await orbit1.open('orbitchat.messages.replication', {
      type: 'events',
      AccessController: IPFSAccessController({ write: ['*'] })
    });
    const db2 = await orbit2.open(db1.address);

    await db1.add('hello from peer 1');
    await waitFor(async () => {
      const values = (await db2.all()).map((entry: { value: string }) => entry.value);
      return values.includes('hello from peer 1');
    });

    await db2.add('hello from peer 2');
    await waitFor(async () => {
      const values = (await db1.all()).map((entry: { value: string }) => entry.value);
      return values.includes('hello from peer 2');
    });

    const synced = (await db1.all()).map((entry: { value: string }) => entry.value);
    assert.deepEqual(synced, ['hello from peer 1', 'hello from peer 2']);

    await db1.close();
    await db2.close();
  } finally {
    if (orbit1) {
      await orbit1.stop();
    }
    if (orbit2) {
      await orbit2.stop();
    }
    await ipfs1.stop();
    await ipfs2.stop();
    assert.equal(ipfs1.libp2p.status, 'stopped');
    assert.equal(ipfs2.libp2p.status, 'stopped');
    assert.equal(ipfs1.libp2p.getConnections().length, 0);
    assert.equal(ipfs2.libp2p.getConnections().length, 0);
    if (port) {
      await expectPortClosed(port);
    }
    await rm(dir1, { recursive: true, force: true });
    await rm(dir2, { recursive: true, force: true });
  }
});
