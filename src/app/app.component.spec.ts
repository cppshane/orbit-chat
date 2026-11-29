import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { AppComponent } from './app.component';
import { IpfsService } from './services/ipfs/ipfs.service';
import { OrbitdbService } from './services/orbit-db/orbitdb.service';

describe('AppComponent', () => {
  let ipfsMock: {
    getLocalNode: jasmine.Spy;
    stop: jasmine.Spy;
  };
  let orbitMock: {
    messages: string[];
    loadLocalInstance: jasmine.Spy;
    createDatabase: jasmine.Spy;
    connectToDatabase: jasmine.Spy;
    announceDatabase: jasmine.Spy;
    sendMessage: jasmine.Spy;
    stop: jasmine.Spy;
    localMultiaddrs: jasmine.Spy;
  };

  beforeEach(async () => {
    ipfsMock = {
      getLocalNode: jasmine.createSpy('getLocalNode').and.resolveTo({
        libp2p: {
          addEventListener: jasmine.createSpy('addEventListener'),
          removeEventListener: jasmine.createSpy('removeEventListener')
        }
      }),
      stop: jasmine.createSpy('stop').and.resolveTo(undefined)
    };
    orbitMock = {
      messages: [],
      loadLocalInstance: jasmine.createSpy('loadLocalInstance').and.resolveTo(undefined),
      createDatabase: jasmine.createSpy('createDatabase').and.resolveTo('/orbitdb/zdpuTest'),
      connectToDatabase: jasmine.createSpy('connectToDatabase').and.callFake(
        async (_address: string, _peer?: string, onStatus?: (status: string) => void) => {
          onStatus?.('Connected!');
        }
      ),
      announceDatabase: jasmine.createSpy('announceDatabase'),
      sendMessage: jasmine.createSpy('sendMessage').and.resolveTo(undefined),
      stop: jasmine.createSpy('stop').and.resolveTo(undefined),
      localMultiaddrs: jasmine.createSpy('localMultiaddrs').and.returnValue([
        '/ip4/127.0.0.1/tcp/1/ws/p2p/peer'
      ])
    };

    await TestBed.configureTestingModule({
      imports: [FormsModule],
      declarations: [
        AppComponent
      ],
      providers: [
        { provide: IpfsService, useValue: ipfsMock },
        { provide: OrbitdbService, useValue: orbitMock }
      ]
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have as title 'orbit-chat'`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('orbit-chat');
  });

  it('should render the chat heading', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Orbit Chat');
    expect(compiled.querySelector('#peer-textbox')).toBeTruthy();
    expect(compiled.querySelector('#uri-button')?.textContent).toContain('Connect');
  });

  it('creates a database and shows the local peer address', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const app = fixture.componentInstance;
    expect(app.status).toBe('Connected!');
    expect(app.uri).toBe('/orbitdb/zdpuTest');
    expect(app.localPeerAddress).toContain('/ip4/127.0.0.1/tcp/1/ws/p2p/peer');
    expect(app.localPeerAddress).not.toContain('webrtc-star');
  });

  it('dials a peer multiaddr when connecting to a database', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    app.uri = '/orbitdb/other';
    app.peerAddress = '/ip4/127.0.0.1/tcp/4001/ws/p2p/12D3Koo';
    await app.connectButtonClick();
    expect(orbitMock.connectToDatabase).toHaveBeenCalledWith(
      '/orbitdb/other',
      '/ip4/127.0.0.1/tcp/4001/ws/p2p/12D3Koo',
      jasmine.any(Function)
    );
    expect(app.status).toBe('Connected!');
  });

  it('stops OrbitDB before IPFS and only once', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    await app.shutdown();
    await app.shutdown();
    expect(orbitMock.stop).toHaveBeenCalledTimes(1);
    expect(ipfsMock.stop).toHaveBeenCalledTimes(1);
    expect(orbitMock.stop).toHaveBeenCalledBefore(ipfsMock.stop);
  });

  it('shuts down when the page is hidden for unload', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    window.dispatchEvent(new Event('pagehide'));
    await Promise.resolve();
    expect(orbitMock.stop).toHaveBeenCalled();
    expect(ipfsMock.stop).toHaveBeenCalled();
    fixture.destroy();
  });
});
