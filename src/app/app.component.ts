import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { IpfsService } from './services/ipfs/ipfs.service';
import { OrbitdbService } from './services/orbit-db/orbitdb.service';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.css'],
    standalone: false
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'orbit-chat';
  uri = '';
  peerAddress = '';
  localPeerAddress = '';
  status = 'Initializing IPFS...';
  private shutdownPromise: Promise<void> | null = null;
  private libp2p: any = null;
  private announceTimer: number | null = null;
  private readonly onPageHide = () => {
    void this.shutdown();
  };
  private readonly onSelfPeerUpdate = () => {
    this.zone.run(() => this.refreshAddresses());
    this.orbitDbService.announceDatabase();
  };

  constructor(private ipfsService: IpfsService, public orbitDbService: OrbitdbService, private zone: NgZone) { }

  async ngOnInit(): Promise<void> {
    window.addEventListener('pagehide', this.onPageHide);
    try {
      const ipfs = await this.ipfsService.getLocalNode();
      this.libp2p = ipfs.libp2p;
      this.libp2p.addEventListener('self:peer:update', this.onSelfPeerUpdate);
      this.status = 'Initializing OrbitDB...';

      await this.orbitDbService.loadLocalInstance(ipfs);
      this.status = 'Creating OrbitDB database...';

      this.uri = await this.orbitDbService.createDatabase();
      this.refreshAddresses();
      this.orbitDbService.announceDatabase();
      this.zone.runOutsideAngular(() => {
        this.announceTimer = window.setTimeout(() => {
          this.orbitDbService.announceDatabase();
        }, 15000);
      });
      this.status = 'Connected!';
    } catch (err) {
      console.error(err);
      this.status = 'Failed to start';
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('pagehide', this.onPageHide);
    this.libp2p?.removeEventListener('self:peer:update', this.onSelfPeerUpdate);
    void this.shutdown();
  }

  private refreshAddresses(): void {
    this.localPeerAddress = this.orbitDbService.localMultiaddrs().join('\n');
  }

  /**
   * Close the database, stop OrbitDB, then stop Helia. pagehide and
   * ngOnDestroy both call this; the promise guard makes the second call a
   * no-op so the node is not stopped twice.
   */
  shutdown(): Promise<void> {
    if (this.announceTimer != null) {
      window.clearTimeout(this.announceTimer);
      this.announceTimer = null;
    }
    if (!this.shutdownPromise) {
      this.shutdownPromise = (async () => {
        await this.orbitDbService.stop();
        await this.ipfsService.stop();
      })();
    }
    return this.shutdownPromise;
  }

  async connectButtonClick(): Promise<void> {
    try {
      await this.orbitDbService.connectToDatabase(this.uri, this.peerAddress, (status) => {
        this.zone.run(() => {
          this.status = status;
        });
      });
    } catch (err) {
      console.error(err);
      this.zone.run(() => {
        this.status = 'Connection failed';
      });
    }
  }

  messageInputEnterKeydown(event: any): void {
    const inputValue = event.target.value;
    event.target.value = '';

    void this.orbitDbService.sendMessage(inputValue);
  }
}
