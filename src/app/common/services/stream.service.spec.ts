import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subscription } from 'rxjs';
import {
  createMockAppConfigService,
  createMockAuthService,
  translateTestingModule,
} from '../../../testing/test-helpers';
import { SeriesEntry, SeriesTopic } from '../models/stream-topic';
import { AppConfigService } from './app-config.service';
import { AuthService } from './auth.service';
import { SharedService } from './shared.service';
import { StreamService } from './stream.service';

/** Minimal EventSource stand-in (jsdom has none): records listeners so a test can emit server events. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, (event: MessageEvent) => void>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, listener);
  }

  emit(type: string, data: unknown) {
    this.listeners.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) }));
  }

  closed = false;

  close() {
    this.closed = true;
  }
}

/** The network boundary of the DELETE requests, which bypass HttpClient (jsdom has no fetch). */
let fetchMock: jest.Mock;

describe('StreamService', () => {
  let service: StreamService;

  beforeEach(() => {
    FakeEventSource.instances = [];
    fetchMock = jest.fn().mockResolvedValue({ ok: true });
    Object.defineProperty(globalThis, 'EventSource', {
      value: FakeEventSource,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'fetch', {
      value: fetchMock,
      configurable: true,
      writable: true,
    });
    TestBed.configureTestingModule({
      imports: [translateTestingModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        SharedService,
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        { provide: AuthService, useValue: { ...createMockAuthService(), getToken: () => 'jwt' } },
        StreamService,
      ],
    });
    service = TestBed.inject(StreamService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  /** Subscribes to the items and returns their common subscription. */
  const monitor = (...paths: string[]) => {
    const subscription = new Subscription();
    for (const path of paths) subscription.add(service.watchItem({ path }).subscribe());
    return subscription;
  };

  const load = (period = '24h'): SeriesTopic => ({ item: 'env.system.load', period, count: 100 });

  describe('unknown monitored items', () => {
    let http: HttpTestingController;
    let shared: SharedService;

    beforeEach(() => {
      http = TestBed.inject(HttpTestingController);
      shared = TestBed.inject(SharedService);
    });

    afterEach(() => http.verify());

    /** token -> SSE 'connection' event, which triggers the resync PATCH. */
    const openConnection = (connectionId: string) => {
      http.expectOne((req) => req.url === '/api/stream/token').flush({ token: 't' });
      FakeEventSource.instances.at(-1)!.emit('connection', { connectionId });
      return http.expectOne(`/api/stream/${connectionId}`);
    };

    /** The page goes into the back/forward cache and comes back, which replaces the stream. */
    const reopen = () => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    };

    it('sends the same client id with every token request', () => {
      service.watchSeries(load()).subscribe();
      const first = http.expectOne((req) => req.url === '/api/stream/token');
      first.flush({ token: 't1' });
      reopen();
      const second = http.expectOne((req) => req.url === '/api/stream/token');
      second.flush({ token: 't2' });

      const clientId = first.request.params.get('client');
      expect(clientId).toBeTruthy();
      expect(second.request.params.get('client')).toBe(clientId);
    });

    it('closes the previous EventSource when a new one is opened', () => {
      service.watchSeries(load()).subscribe();
      http.expectOne((req) => req.url === '/api/stream/token').flush({ token: 't1' });
      reopen();
      http.expectOne((req) => req.url === '/api/stream/token').flush({ token: 't2' });

      const [first, second] = FakeEventSource.instances;
      expect(first.closed).toBe(true);
      expect(second.closed).toBe(false);
    });

    it('drops items the server reports as unknown from the monitor list', () => {
      shared.monitoredItemsList.set([
        ['a', {}],
        ['gone', {}],
      ]);
      monitor('a', 'gone');

      const patch = openConnection('c1');
      expect(patch.request.body.addItems).toEqual(['a', 'gone']);
      patch.flush({ result: 'ok', unknownItems: ['gone'] });

      expect(shared.monitoredItemsList().map(([path]) => path)).toEqual(['a']);
    });

    it('does not resubscribe dropped items after a reconnect', () => {
      shared.monitoredItemsList.set([
        ['a', {}],
        ['gone', {}],
      ]);
      monitor('a', 'gone');
      openConnection('c1').flush({ result: 'ok', unknownItems: ['gone'] });

      FakeEventSource.instances.at(-1)!.emit('connection', { connectionId: 'c2' });

      const resync = http.expectOne('/api/stream/c2');
      expect(resync.request.body.addItems).toEqual(['a']);
      resync.flush({ result: 'ok', unknownItems: [] });
    });

    it('drops items reported by an unknownItems stream event', () => {
      shared.monitoredItemsList.set([
        ['a', {}],
        ['gone', {}],
      ]);
      monitor('a', 'gone');
      openConnection('c1').flush({ result: 'ok', unknownItems: [] });

      FakeEventSource.instances
        .at(-1)!
        .emit('unknownItems', { type: 'unknownItems', paths: ['gone'] });

      expect(shared.monitoredItemsList().map(([path]) => path)).toEqual(['a']);
    });
  });

  describe('stream lifetime', () => {
    let http: HttpTestingController;

    beforeEach(() => {
      jest.useFakeTimers();
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      http.verify();
    });

    const tokenRequest = () => http.expectOne((req) => req.url === '/api/stream/token');

    /** Answers the pending token request and the stream's 'connection' event and resync PATCH. */
    const establish = (connectionId: string) => {
      tokenRequest().flush({ token: 't' });
      const eventSource = FakeEventSource.instances.at(-1)!;
      eventSource.emit('connection', { connectionId });
      http.expectOne(`/api/stream/${connectionId}`).flush({ result: 'ok' });
      return eventSource;
    };

    /** Stream with the single monitored item 'a'; returns it with the subscription of the item. */
    const openWithItem = (connectionId = 'c1') => {
      const subscription = monitor('a');
      return { eventSource: establish(connectionId), subscription };
    };

    /** Passes the time for which the stream outlives its last subscription. */
    const passLinger = () => jest.advanceTimersByTime(5_000);

    /** Lets the service send the changes collected in the current task. */
    const settle = () => Promise.resolve();

    const deletedUrls = () => fetchMock.mock.calls.map(([url]) => url as string);

    it('requests no token without any subscription', () => {
      service.watchItem({ path: 'a' });

      http.expectNone((req) => req.url === '/api/stream/token');
    });

    it('opens one stream for the first subscriptions', () => {
      service.watchSeries(load()).subscribe();
      service.watchSeries({ ...load(), item: 'env.system.diskusagepercent' }).subscribe();

      establish('c1');

      expect(FakeEventSource.instances.length).toBe(1);
    });

    it('closes and deletes the stream some seconds after the last subscription ended', () => {
      const { eventSource, subscription } = openWithItem();

      subscription.unsubscribe();
      jest.advanceTimersByTime(4_999);
      expect(eventSource.closed).toBe(false);
      jest.advanceTimersByTime(1);

      expect(eventSource.closed).toBe(true);
      expect(deletedUrls()).toEqual(['/api/stream/c1']);
    });

    it('keeps the stream while a series is subscribed', async () => {
      const { eventSource, subscription } = openWithItem();
      service.watchSeries(load()).subscribe();
      await settle();
      http.expectOne('/api/stream/c1').flush({ result: 'ok' });

      subscription.unsubscribe();
      await settle();
      http.expectOne('/api/stream/c1').flush({ result: 'ok' });
      passLinger();

      expect(eventSource.closed).toBe(false);
    });

    it('closes the stream when the server knows none of the monitored items', () => {
      monitor('gone');
      tokenRequest().flush({ token: 't' });
      const eventSource = FakeEventSource.instances.at(-1)!;
      eventSource.emit('connection', { connectionId: 'c1' });

      http.expectOne('/api/stream/c1').flush({ result: 'ok', unknownItems: ['gone'] });
      passLinger();

      expect(eventSource.closed).toBe(true);
    });

    it('cancels the token request in flight when the last subscription goes', () => {
      monitor('a').unsubscribe();
      passLinger();

      expect(tokenRequest().cancelled).toBe(true);
      expect(FakeEventSource.instances.length).toBe(0);
    });

    it('opens a new stream when something is subscribed again', () => {
      openWithItem().subscription.unsubscribe();
      passLinger();

      monitor('b');

      establish('c2');
      expect(FakeEventSource.instances.length).toBe(2);
    });

    it('uses one client id for all instances of a page load', () => {
      const other = TestBed.runInInjectionContext(() => new StreamService());
      service.watchSeries(load()).subscribe();
      const first = tokenRequest();
      other.watchSeries(load()).subscribe();
      const second = tokenRequest();

      expect(second.request.params.get('client')).toBe(first.request.params.get('client'));
    });

    it('deletes the stream with the login token', () => {
      const { eventSource, subscription } = openWithItem();

      subscription.unsubscribe();
      passLinger();

      expect(eventSource.closed).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith('/api/stream/c1', {
        method: 'DELETE',
        keepalive: true,
        headers: { Authorization: 'Bearer jwt' },
      });
    });

    it('ignores a failing delete', async () => {
      fetchMock.mockRejectedValue(new TypeError('network down'));
      openWithItem().subscription.unsubscribe();

      passLinger();
      await Promise.resolve();

      http.expectNone((req) => req.url === '/api/stream/token');
    });

    it('deletes the stream when the page is hidden and reopens it from the bfcache', () => {
      const { eventSource } = openWithItem();

      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      expect(eventSource.closed).toBe(true);
      expect(deletedUrls()).toEqual(['/api/stream/c1']);

      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      establish('c2');
    });

    it('stays closed after the bfcache if nothing is subscribed', () => {
      openWithItem().subscription.unsubscribe();

      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));

      http.expectNone((req) => req.url === '/api/stream/token');
    });

    it('removes the page listeners when destroyed', () => {
      openWithItem();

      TestBed.resetTestingModule();
      window.dispatchEvent(new PageTransitionEvent('pagehide'));

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('retries with backoff while the server answers 503', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0);
      monitor('a');
      const unavailable = { status: 503, statusText: 'Service Unavailable' };

      for (const seconds of [2, 4]) {
        tokenRequest().flush('', unavailable);
        service.watchSeries(load()).subscribe();
        jest.advanceTimersByTime(seconds * 1000 - 1);
        http.expectNone((req) => req.url === '/api/stream/token');
        jest.advanceTimersByTime(1);
      }

      establish('c1');
    });

    describe('topics', () => {
      const patchRequest = (connectionId = 'c1') => http.expectOne(`/api/stream/${connectionId}`);
      const answer = (connectionId = 'c1') => {
        const patch = patchRequest(connectionId);
        patch.flush({ result: 'ok' });
        return patch.request.body as unknown;
      };
      const item = (path: string, value: unknown) => ({ type: 'item', path, value });
      const points = (...values: number[]) => values.map((value, i) => [i * 60_000, value]);
      const values = (series: SeriesEntry[]) => series.map(([, value]) => value);

      it('share one server subscription between their subscribers', async () => {
        const { eventSource, subscription } = openWithItem();
        const seen: unknown[] = [];

        const second = service.watchItem({ path: 'a' }).subscribe(({ value }) => seen.push(value));
        subscription.unsubscribe();
        await settle();
        http.expectNone('/api/stream/c1');
        eventSource.emit('item', item('a', 1));
        second.unsubscribe();

        expect(seen).toEqual([1]);
      });

      it('give a later subscriber the latest data at once', () => {
        const { eventSource } = openWithItem();
        eventSource.emit('item', item('a', 1));
        eventSource.emit('item', item('a', 2));
        const seen: unknown[] = [];

        service.watchItem({ path: 'a' }).subscribe(({ value }) => seen.push(value));

        expect(seen).toEqual([2]);
      });

      it('tell the server about an item that nobody watches any more', async () => {
        const { eventSource } = openWithItem();
        const second = monitor('b');
        await settle();
        answer();

        second.unsubscribe();
        await settle();

        expect(answer()).toEqual({ removeItems: ['b'] });
        expect(eventSource.closed).toBe(false);
      });

      it('change over one connection and in one request when the page changes', async () => {
        const { eventSource, subscription } = openWithItem();

        subscription.unsubscribe();
        await settle();
        http.expectNone('/api/stream/c1');
        jest.advanceTimersByTime(1_000);
        service.watchSeries(load()).subscribe();
        service.watchSeries({ ...load(), item: 'env.core.threads' }).subscribe();
        await settle();

        expect(answer()).toEqual({
          removeItems: ['a'],
          addSeries: [
            expect.objectContaining({ item: 'env.system.load', start: '24h', end: 'now' }),
            expect.objectContaining({ item: 'env.core.threads' }),
          ],
        });
        passLinger();
        expect(eventSource.closed).toBe(false);
        expect(FakeEventSource.instances.length).toBe(1);
      });

      it('need no request when the same page is opened again at once', async () => {
        const { subscription } = openWithItem();

        subscription.unsubscribe();
        monitor('a');
        await settle();

        http.expectNone('/api/stream/c1');
      });

      it('send changes made during a request after its answer', async () => {
        openWithItem();
        const second = monitor('b');
        await settle();
        const first = patchRequest();

        second.unsubscribe();
        monitor('c');
        await settle();
        http.expectNone('/api/stream/c1');
        first.flush({ result: 'ok' });

        expect(answer()).toEqual({ addItems: ['c'], removeItems: ['b'] });
      });

      it('subscribe an item again that was wanted back while the server dropped it', async () => {
        openWithItem();
        const second = monitor('b');
        await settle();
        answer();
        second.unsubscribe();
        await settle();
        const removal = patchRequest();

        monitor('b');
        removal.flush({ result: 'ok' });

        expect(answer()).toEqual({ addItems: ['b'] });
      });

      it('complete when the server does not know the item', () => {
        const completed = jest.fn();
        service.watchItem({ path: 'gone' }).subscribe({ complete: completed });
        tokenRequest().flush({ token: 't' });
        FakeEventSource.instances[0].emit('connection', { connectionId: 'c1' });

        patchRequest().flush({ result: 'ok', unknownItems: ['gone'] });

        expect(completed).toHaveBeenCalledTimes(1);
      });

      describe('series', () => {
        /** Subscribes to a series over a new stream and collects its values. */
        const openSeries = (topic = load()) => {
          const seen: number[][] = [];
          const subscription = service
            .watchSeries(topic)
            .subscribe((series) => seen.push(values(series)));
          tokenRequest().flush({ token: 't' });
          const eventSource = FakeEventSource.instances.at(-1)!;
          eventSource.emit('connection', { connectionId: 'c1' });
          return { seen, subscription, eventSource, sid: firstSid(answer()) };
        };
        const firstSid = (patch: unknown) =>
          (patch as { addSeries: { sid: string }[] }).addSeries[0].sid;

        it('label the points with their time', () => {
          let entries: SeriesEntry[] = [];
          const { eventSource, sid } = openSeries();
          service.watchSeries(load()).subscribe((series) => (entries = series));
          const time = Date.parse('2026-07-06T12:05:00');

          eventSource.emit('series', { type: 'series', sid, series: [[time, 1]] });

          expect(entries).toEqual([[time, 1, expect.objectContaining({ time: '12:05:00' })]]);
        });

        it('replace the data with every reply, which holds the whole period', () => {
          const { seen, eventSource, sid } = openSeries();

          eventSource.emit('series', { type: 'series', sid, series: points(1, 2, 3) });
          eventSource.emit('series', { type: 'series', sid, series: points(2, 3, 4) });

          expect(seen).toEqual([
            [1, 2, 3],
            [2, 3, 4],
          ]);
        });

        it('replace the data after a reconnect', () => {
          const { seen, eventSource, sid } = openSeries();
          eventSource.emit('series', { type: 'series', sid, series: points(1, 2, 3) });

          eventSource.onerror?.();
          jest.advanceTimersByTime(3_000);
          tokenRequest().flush({ token: 't' });
          const next = FakeEventSource.instances.at(-1)!;
          next.emit('connection', { connectionId: 'c2' });
          next.emit('series', {
            type: 'series',
            sid: firstSid(answer('c2')),
            series: points(7, 8),
          });

          expect(seen.at(-1)).toEqual([7, 8]);
        });

        it('do not carry data over to a visit after the stream was closed', () => {
          const { eventSource, subscription, sid } = openSeries();
          eventSource.emit('series', { type: 'series', sid, series: points(1, 2, 3) });
          subscription.unsubscribe();
          passLinger();

          const received = jest.fn();
          service.watchSeries(load()).subscribe(received);
          tokenRequest();

          expect(received).not.toHaveBeenCalled();
        });

        it('keep different periods of one item apart', async () => {
          const day = openSeries(load('24h'));
          const week: number[][] = [];
          service.watchSeries(load('7d')).subscribe((series) => week.push(values(series)));
          await settle();
          const weekSid = firstSid(answer());

          day.eventSource.emit('series', { type: 'series', sid: day.sid, series: points(1) });
          day.eventSource.emit('series', { type: 'series', sid: weekSid, series: points(5, 6) });

          expect(weekSid).not.toBe(day.sid);
          expect(day.seen).toEqual([[1]]);
          expect(week).toEqual([[5, 6]]);
        });

        it('are empty if the server has no data', () => {
          const { seen, eventSource, sid } = openSeries();

          eventSource.emit('series', { type: 'series', sid, series: null });

          expect(seen).toEqual([[]]);
        });
      });
    });

    describe('in a hidden tab', () => {
      let visibility: DocumentVisibilityState;

      const setVisibility = (state: DocumentVisibilityState) => {
        visibility = state;
        document.dispatchEvent(new Event('visibilitychange'));
      };

      beforeEach(() => {
        visibility = 'visible';
        jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
      });

      it('closes after a minute and reopens when the tab is shown again', () => {
        const { eventSource } = openWithItem();

        setVisibility('hidden');
        jest.advanceTimersByTime(59_999);
        expect(eventSource.closed).toBe(false);
        jest.advanceTimersByTime(1);
        expect(eventSource.closed).toBe(true);
        expect(deletedUrls()).toEqual(['/api/stream/c1']);

        setVisibility('visible');
        establish('c2');
      });

      it('subscribes everything again after reopening, so that current values arrive', () => {
        const seen: unknown[] = [];
        service.watchItem({ path: 'a' }).subscribe(({ value }) => seen.push(value));
        establish('c1').emit('item', { type: 'item', path: 'a', value: 'old' });

        setVisibility('hidden');
        jest.advanceTimersByTime(60_000);
        setVisibility('visible');
        tokenRequest().flush({ token: 't' });
        const next = FakeEventSource.instances.at(-1)!;
        next.emit('connection', { connectionId: 'c2' });
        const resync = http.expectOne('/api/stream/c2');
        resync.flush({ result: 'ok' });
        next.emit('item', { type: 'item', path: 'a', value: 'current' });

        expect(resync.request.body).toEqual({ addItems: ['a'] });
        expect(seen).toEqual(['old', 'current']);
      });

      it('stays open if the tab is shown again within a minute', () => {
        const { eventSource } = openWithItem();

        setVisibility('hidden');
        jest.advanceTimersByTime(30_000);
        setVisibility('visible');
        http.expectOne('/api/stream/c1').flush({ result: 'ok' });
        jest.advanceTimersByTime(60_000);

        expect(eventSource.closed).toBe(false);
      });

      it('opens no stream for subscriptions made while hidden', () => {
        setVisibility('hidden');
        jest.advanceTimersByTime(60_000);

        monitor('a');
        http.expectNone((req) => req.url === '/api/stream/token');

        setVisibility('visible');
        establish('c1');
      });
    });

    describe('lease', () => {
      /** Stream with the monitored item 'a' and a lease of 90 s. */
      const openLeased = () => {
        monitor('a');
        tokenRequest().flush({ token: 't', lease: 90 });
        const eventSource = FakeEventSource.instances.at(-1)!;
        eventSource.emit('connection', { connectionId: 'c1' });
        http.expectOne('/api/stream/c1').flush({ result: 'ok' });
        return eventSource;
      };

      it('is asked for with the token', () => {
        monitor('a');

        expect(tokenRequest().request.params.get('lease')).toBe('1');
      });

      it('is renewed with an empty PATCH every 30 s', () => {
        openLeased();

        for (let i = 0; i < 3; i++) {
          jest.advanceTimersByTime(30_000);
          const renewal = http.expectOne('/api/stream/c1');
          expect(renewal.request.method).toBe('PATCH');
          expect(renewal.request.body).toEqual({});
          renewal.flush({ result: 'ok' });
        }
      });

      it('is not renewed if the server granted none', () => {
        openWithItem();

        jest.advanceTimersByTime(300_000);

        http.expectNone('/api/stream/c1');
      });

      it('reconnects when the renewal answers 404', () => {
        const eventSource = openLeased();

        jest.advanceTimersByTime(30_000);
        http.expectOne('/api/stream/c1').flush('', { status: 404, statusText: 'Not Found' });
        expect(eventSource.closed).toBe(true);
        jest.advanceTimersByTime(3_000);

        establish('c2');
      });

      it('keeps the stream when a renewal fails otherwise', () => {
        const eventSource = openLeased();

        jest.advanceTimersByTime(30_000);
        http.expectOne('/api/stream/c1').flush('', { status: 500, statusText: 'Server Error' });

        expect(eventSource.closed).toBe(false);
      });

      it('retries a failed subscription with the next renewal', async () => {
        openLeased();
        monitor('b');
        await settle();
        http.expectOne('/api/stream/c1').error(new ProgressEvent('error'));

        jest.advanceTimersByTime(30_000);

        const retry = http.expectOne('/api/stream/c1');
        expect(retry.request.body).toEqual({ addItems: ['b'] });
        retry.flush({ result: 'ok' });
      });

      it('gives up an unanswered PATCH, so that the next renewal finds out', () => {
        openLeased();
        jest.advanceTimersByTime(30_000);
        const unanswered = http.expectOne('/api/stream/c1');

        jest.advanceTimersByTime(30_000);

        expect(unanswered.cancelled).toBe(true);
        http.expectOne('/api/stream/c1').flush({ result: 'ok' });
      });

      it('is no longer renewed once the stream is closed', () => {
        openLeased();
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));

        jest.advanceTimersByTime(60_000);

        http.expectNone('/api/stream/c1');
      });
    });

    it('spreads the reconnects at random', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.99);
      const { eventSource } = openWithItem();

      eventSource.onerror?.();
      jest.advanceTimersByTime(2_900);
      http.expectNone((req) => req.url === '/api/stream/token');
      jest.advanceTimersByTime(100);

      establish('c2');
    });
  });
});
