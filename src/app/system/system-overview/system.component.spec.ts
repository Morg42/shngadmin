import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Popover } from 'primeng/popover';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { of } from 'rxjs';
import pypiFixture from '../../../testing/fixtures/pypi.json';
import systeminfoFixture from '../../../testing/fixtures/systeminfo.json';
import {
  createMockAppConfigService,
  createMockAuthService,
  createMockStreamService,
  translateTestingModule,
} from '../../../testing/test-helpers';
import { SeriesEntry } from '../../common/models/stream-topic';
import { AppConfigService } from '../../common/services/app-config.service';
import { AuthService } from '../../common/services/auth.service';
import { ServerApiService } from '../../common/services/server-api.service';
import { StreamService } from '../../common/services/stream.service';
import { SystemComponent } from './system.component';

describe('SystemComponent', () => {
  let component: SystemComponent;
  let fixture: ComponentFixture<SystemComponent>;

  let mockStream: ReturnType<typeof createMockStreamService>;

  const mockServerApi = {
    getSystemStats: () => of(systeminfoFixture),
    getPypiInfo: () => of(pypiFixture),
    getServerBasicinfo: () => of({}),
    getServerinfo: () => of({}),
    shng_serverinfo: {},
  };

  beforeEach(async () => {
    mockStream = createMockStreamService();
    globalThis.ResizeObserver ??= class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    await TestBed.configureTestingModule({
      imports: [SystemComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: createMockAuthService() },
        {
          provide: AppConfigService,
          useValue: { ...createMockAppConfigService(), resourceGraphPeriod: '48h' },
        },
        { provide: ServerApiService, useValue: mockServerApi },
        { provide: StreamService, useValue: mockStream },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(SystemComponent, {
        set: {
          imports: [TranslatePipe, CommonModule, Popover, Tabs, TabList, Tab, TabPanels, TabPanel],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SystemComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should populate systeminfo from fixture', () => {
    expect(component.systeminfo().sh_vers).toBe(systeminfoFixture.sh_vers);
    expect(component.systeminfo().node).toBe(systeminfoFixture.node);
  });

  it('should list the host addresses per interface', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('eth0: 10.0.0.174/24, 2001:db8::174/64');
    expect(text).toContain('wlan0: 10.0.1.5');
    expect(text).toContain('SYSTEM.ADDRESSES_MORE');
    expect(text).not.toContain('fd00::174');
  });

  describe('charts', () => {
    const entry = (time: string, value: number): SeriesEntry => [0, value, { date: '', time }];

    it('subscribe their series for the configured period and release them', () => {
      expect([...mockStream.subscribed].sort()).toEqual(
        [
          'env.core.memory',
          'env.core.scheduler.idle_threads',
          'env.core.scheduler.worker_threads',
          'env.core.threads',
          'env.system.diskusagepercent',
          'env.system.load',
          'env.system.memory.used',
          'env.system.swap',
        ].map((item) => `${item}|48h`),
      );

      fixture.destroy();

      expect(mockStream.subscribed.size).toBe(0);
    });

    it('show the latest series', () => {
      mockStream.emitSeries('env.system.load|48h', [entry('12:00:00', 1), entry('12:05:00', 2)]);

      expect(component.chartdataLoad().labels).toEqual(['12:00', '12:05']);
      expect(component.chartdataLoad().datasets[0].data).toEqual([1, 2]);
    });

    it.each([
      ['env.system.memory.used', () => component.chartdataSystemMemory()],
      ['env.system.swap', () => component.chartdataSwap()],
      ['env.core.memory', () => component.chartdataMemory()],
    ])('show %s in MByte', (item, chartdata) => {
      mockStream.emitSeries(`${item}|48h`, [entry('12:00:00', 3_500_000)]);

      expect(chartdata().datasets[0].data).toEqual([3.5]);
    });

    it('show active workers as the started ones that are not idle', () => {
      mockStream.emitSeries('env.core.scheduler.worker_threads|48h', [entry('12:00:00', 10)]);
      mockStream.emitSeries('env.core.scheduler.idle_threads|48h', [entry('12:00:00', 7)]);

      expect(component.chartdataWorkerThreads().datasets.map((set) => set.data)).toEqual([
        [10],
        [3],
      ]);
    });
  });

  describe('Docker interfaces', () => {
    const setAddresses = (
      addresses: { interface: string; address: string; prefixlen: number | null }[],
    ) => {
      component.systeminfo.set({ ...systeminfoFixture, addresses });
      fixture.detectChanges();
    };
    const root = () => fixture.nativeElement as HTMLElement;

    it('should list Docker interfaces in a collapsed section, counted per interface', () => {
      setAddresses([
        { interface: 'docker0', address: '172.17.0.1', prefixlen: 16 },
        { interface: 'bond0', address: '192.168.178.100', prefixlen: 24 },
        { interface: 'br-0123456789ab', address: '192.168.144.1', prefixlen: 20 },
        { interface: 'br-0123456789ab', address: 'fd00::1', prefixlen: 64 },
        { interface: 'br-0123456789a', address: '192.168.144.3', prefixlen: 20 },
      ]);

      const docker = root().querySelector<HTMLDetailsElement>('details.docker-addresses');
      expect(docker?.open).toBe(false);
      expect(docker?.querySelector('summary')?.textContent).toContain('SYSTEM.DOCKER_ADDRESSES');
      expect(docker?.querySelector('summary')?.textContent).toContain('(2)');
      expect(docker?.textContent).toContain('docker0: 172.17.0.1/16');
      expect(docker?.textContent).toContain('br-0123456789ab: 192.168.144.1/20, fd00::1/64');

      const hostText = Array.from(root().querySelectorAll('.address-group'))
        .filter((el) => !el.closest('details'))
        .map((el) => el.textContent)
        .join(' ');
      expect(hostText).toContain('bond0: 192.168.178.100/24');
      expect(hostText).toContain('br-0123456789a: 192.168.144.3/20');
      expect(hostText).not.toContain('docker0');
      expect(hostText).not.toContain('br-0123456789ab');
    });

    it('should render the Docker section when there are no host interfaces', () => {
      setAddresses([{ interface: 'docker0', address: '172.17.0.1', prefixlen: 16 }]);

      expect(root().querySelector('details.docker-addresses')?.textContent).toContain(
        '172.17.0.1/16',
      );
    });

    it('should omit the Docker section without Docker interfaces', () => {
      expect(root().querySelector('details.docker-addresses')).toBeNull();
    });
  });

  it('should keep the system table in the tab panel next to the address popover', () => {
    const panel = (fixture.nativeElement as HTMLElement).querySelector('p-tabpanel');
    expect(panel?.querySelector('.shngsysinfo')).toBeTruthy();
    expect(panel?.querySelector('pre.addresses-list')).toBeNull();
  });

  it('should open the full address list from "and N more"', async () => {
    const more = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button.addresses-more',
    );
    expect(more).toBeTruthy();
    more?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.querySelector('pre.addresses-list')?.textContent).toBe(
      '10.0.0.174/24\n2001:db8::174/64\n\nfd00::174/64',
    );
  });

  // startPypiPoll() drives its first fetch through timer(0, 5000), which
  // schedules via setTimeout even for a 0ms delay - fakeAsync()/tick() need
  // zone.js (unavailable now that the app is zoneless), so these use Jest's
  // own fake timers instead, which patch setTimeout directly and don't care
  // whether zone.js is loaded.
  describe('PyPI tab (fake timers)', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('should populate pypiinfo after switching to PyPI tab', async () => {
      jest.useFakeTimers();
      component.onTabChange('pypi');
      await jest.advanceTimersByTimeAsync(0);
      expect(component.pypiinfo().length).toBe(pypiFixture.length);
    });

    it('should set loading to false after pypi data arrives', async () => {
      jest.useFakeTimers();
      component.onTabChange('pypi');
      await jest.advanceTimersByTimeAsync(0);
      expect(component.loading()).toBe(false);
    });

    it('should count plugin requirements correctly from pypi fixture', async () => {
      jest.useFakeTimers();
      component.onTabChange('pypi');
      await jest.advanceTimersByTimeAsync(0);
      const expected = pypiFixture.filter((p) => p.is_required_for_plugins === true).length;
      expect(component.plugincount()).toBe(expected);
    });
  });
});
