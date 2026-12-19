import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { Observable, Subscription, timeout } from 'rxjs';

import { ItemState, ItemTopic, SeriesEntry, SeriesTopic } from '../models/stream-topic';
import { AppConfigService } from './app-config.service';
import { AuthService } from './auth.service';
import { LogService } from './log.service';
import { SharedService } from './shared.service';
import { TopicSet } from './topic-set';

/** Answer of GET /api/stream/token. */
interface StreamTokenResponse {
  token: string;
  /** Seconds after the last PATCH at which the server ends the stream. */
  lease?: number;
}

interface StreamConnectionEvent {
  connectionId: string;
}

interface StreamItemEvent extends ItemState {
  type: 'item';
  path: string;
}

interface StreamSeriesEvent {
  type: 'series';
  sid: string;
  /** Data of the whole period, not only what is new. */
  series: [number, number][] | null;
}

/** Pushed once pending startup subscriptions are resolved: paths that name no item on the server. */
interface StreamUnknownItemsEvent {
  type: 'unknownItems';
  paths: string[];
}

interface SeriesSubscription {
  sid: string;
  item: string;
  series: string;
  start: string;
  end: string;
  count: number;
}

/** Body of PATCH /api/stream/{connectionId}; an empty one only renews the lease. */
interface SubscriptionPatch {
  addItems?: string[];
  removeItems?: string[];
  addSeries?: SeriesSubscription[];
  removeSeries?: string[];
}

/** Body of PATCH /api/stream/{connectionId}'s 200 response. */
interface SubscriptionPatchResponse {
  result: 'ok' | 'error';
  description?: string;
  /** addItems paths that name no item on the server; they were not subscribed. */
  unknownItems?: string[];
}

/** Identifies this page load to the backend, which ends older streams of the same id. */
const CLIENT_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);

const BACKOFF_SECONDS = [2, 4, 8, 16, 30];
/** Largest part of a reconnect delay added at random, so that clients do not return all at once. */
const BACKOFF_JITTER = 0.5;
/** How long the stream outlives its last subscription, so that a page change reuses it. */
const LINGER_MS = 5_000;
/** How long the tab may be hidden before the stream is closed. */
const HIDDEN_CLOSE_MS = 60_000;
const RENEWALS_PER_LEASE = 3;
const PATCH_TIMEOUT_MS = 20_000;

const seriesId = (topic: SeriesTopic) => [topic.item, topic.period, topic.count].join('|');

const seriesSubscription = (topic: SeriesTopic): SeriesSubscription => ({
  sid: seriesId(topic),
  item: topic.item,
  series: 'avg',
  start: topic.period,
  end: 'now',
  count: topic.count,
});

/**
 * Live data of the server (item values, recorded series) over one SSE stream, shared by the whole app
 * (backend: modules/admin/api_stream.py).
 *
 * Components subscribe to topics with watchItem() and watchSeries(); unsubscribing releases a topic. The
 * service opens the stream when there is something to receive and tells the server what to send.
 *
 * An open stream occupies a server thread, so it is closed shortly after the last subscription ended,
 * when the tab has been hidden for a while, and when the page goes away. While it is open, the service
 * renews its lease, without which the server ends it.
 *
 * A further kind of topic takes a type in stream-topic.ts, a TopicSet here, its watch method, its part
 * of sendPatch() and an event listener in openEventSource().
 */
@Injectable({
  providedIn: 'root',
})
export class StreamService {
  private http = inject(HttpClient);
  private appConfig = inject(AppConfigService);
  private shared = inject(SharedService);
  private readonly log = inject(LogService);
  private readonly auth = inject(AuthService);

  private readonly items = new TopicSet<ItemTopic, ItemState>(
    (topic) => topic.path,
    () => this.syncStream(),
  );
  private readonly series = new TopicSet<SeriesTopic, SeriesEntry[]>(seriesId, () =>
    this.syncStream(),
  );
  private readonly topicSets = [this.items, this.series];

  private tokenRequest: Subscription | null = null;
  private eventSource: EventSource | null = null;
  private connectionId: string | null = null;
  private lease: number | null = null;

  private patchRequest: Subscription | null = null;
  private patchScheduled = false;

  private pageHidden = false;
  /** Set once the tab has been hidden for HIDDEN_CLOSE_MS. */
  private tabHidden = false;

  private hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;
  private renewalTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;

  constructor() {
    const onPageHide = () => {
      this.pageHidden = true;
      this.syncStream();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      this.pageHidden = false;
      this.syncStream();
    };
    const onVisibilityChange = () => this.handleVisibility();
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
    this.handleVisibility();
  }

  // Topics

  /** The state of an item, now and on every update. Completes if the server has no such item. */
  watchItem(topic: ItemTopic): Observable<ItemState> {
    return this.items.watch(topic);
  }

  /** The recorded values of an item; every emission holds the whole period. */
  watchSeries(topic: SeriesTopic): Observable<SeriesEntry[]> {
    return this.series.watch(topic);
  }

  // Connection lifecycle

  private get hasSubscribers(): boolean {
    return this.topicSets.some((topics) => topics.hasSubscribers);
  }

  /**
   * Opens or closes the stream, or updates its subscriptions, to match what is currently wanted. A
   * pending reconnect is left to run.
   */
  private syncStream() {
    if (this.pageHidden || this.tabHidden) {
      this.closeStream();
    } else if (!this.hasSubscribers) {
      this.lingerTimer ??= setTimeout(() => this.closeStream(), LINGER_MS);
    } else {
      this.stopLingering();
      if (this.connectionId) {
        this.schedulePatch();
      } else if (!this.tokenRequest && !this.eventSource && this.reconnectTimer === null) {
        this.openStream();
      }
    }
  }

  private stopLingering() {
    if (this.lingerTimer !== null) clearTimeout(this.lingerTimer);
    this.lingerTimer = null;
  }

  /** Browsers stop or slow down the timers of hidden tabs, so a tab coming back checks its stream at once. */
  private handleVisibility() {
    if (this.hiddenTimer !== null) clearTimeout(this.hiddenTimer);
    this.hiddenTimer = null;
    if (document.visibilityState === 'hidden') {
      this.hiddenTimer = setTimeout(() => {
        this.tabHidden = true;
        this.syncStream();
      }, HIDDEN_CLOSE_MS);
    } else if (this.tabHidden) {
      this.tabHidden = false;
      this.syncStream();
    } else {
      this.renewLease();
    }
  }

  /** Drops the connection in whatever state it is, and tells the server to end an established stream. */
  private closeStream() {
    this.stopLingering();
    this.tokenRequest?.unsubscribe();
    this.tokenRequest = null;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    if (this.connectionId) this.deleteStream(this.connectionId);
    this.dropConnection();
  }

  /** Forgets the connection and what the server knew through it. */
  private dropConnection() {
    this.eventSource?.close();
    this.eventSource = null;
    this.connectionId = null;
    this.stopRenewing();
    this.patchRequest?.unsubscribe();
    this.patchRequest = null;
    for (const topics of this.topicSets) topics.resetServer();
  }

  private stopRenewing() {
    if (this.renewalTimer !== null) clearInterval(this.renewalTimer);
    this.renewalTimer = null;
  }

  /** Handles a stream that ended without being closed here. */
  private handleLostStream() {
    this.dropConnection();
    this.scheduleReconnect();
  }

  private streamUrl(connectionId: string): string {
    return this.appConfig.apiUrl + 'stream/' + encodeURIComponent(connectionId);
  }

  /**
   * Best effort: the server also notices a closed stream by itself, only later. fetch() with keepalive
   * survives the page being unloaded, and bypasses the HTTP interceptors, so a failure has no effect
   * on login state or connectivity banner.
   */
  private deleteStream(connectionId: string) {
    fetch(this.streamUrl(connectionId), {
      method: 'DELETE',
      keepalive: true,
      headers: { Authorization: `Bearer ${this.auth.getToken()}` },
    }).catch((err) => this.log.warn('StreamService: closing the stream failed', err));
  }

  private openStream() {
    if (!this.appConfig.apiUrl) {
      this.log.warn('StreamService.openStream(): apiUrl not yet available — skipping connect');
      return;
    }

    const request = this.http
      .get<StreamTokenResponse>(this.appConfig.apiUrl + 'stream/token', {
        params: { client: CLIENT_ID, lease: 1 },
      })
      .subscribe({
        next: ({ token, lease }) => {
          this.tokenRequest = null;
          this.lease = lease ?? null;
          this.openEventSource(token);
        },
        error: (err) => {
          this.tokenRequest = null;
          this.log.warn('StreamService: failed to mint stream token', err);
          this.scheduleReconnect();
        },
      });
    // a request that completed synchronously has already been dealt with
    if (!request.closed) this.tokenRequest = request;
  }

  private openEventSource(token: string) {
    // trailing slash avoids CherryPy's redirect for the bare object route (see api_items.py's 'items/list/')
    const url = this.appConfig.apiUrl + 'stream/?token=' + encodeURIComponent(token);
    const es = new EventSource(url);
    this.eventSource = es;

    es.addEventListener('connection', (event: MessageEvent) => {
      const data = JSON.parse(event.data) as StreamConnectionEvent;
      this.handleConnection(data.connectionId);
    });

    es.addEventListener('item', (event: MessageEvent) => {
      const data = JSON.parse(event.data) as StreamItemEvent;
      this.items.publish(data.path, data);
    });

    es.addEventListener('series', (event: MessageEvent) => {
      const data = JSON.parse(event.data) as StreamSeriesEvent;
      this.series.publish(data.sid, this.labelSeries(data.series ?? []));
    });

    es.addEventListener('unknownItems', (event: MessageEvent) => {
      const data = JSON.parse(event.data) as StreamUnknownItemsEvent;
      this.dropUnknownItems(data.paths);
    });

    es.onerror = () => {
      if (this.eventSource === es) this.handleLostStream();
    };
  }

  /** A new connection has no subscriptions yet, so all current ones are sent. */
  private handleConnection(connectionId: string) {
    for (const topics of this.topicSets) topics.resetServer();
    this.reconnectAttempt = 0;
    this.connectionId = connectionId;
    this.stopRenewing();
    if (this.lease !== null) {
      this.renewalTimer = setInterval(
        () => this.renewLease(),
        (this.lease * 1000) / RENEWALS_PER_LEASE,
      );
    }
    this.sendChanges();
  }

  private scheduleReconnect() {
    const base = BACKOFF_SECONDS[Math.min(this.reconnectAttempt, BACKOFF_SECONDS.length - 1)];
    const delay = base * (1 + BACKOFF_JITTER * Math.random());
    this.reconnectAttempt++;
    this.log.log(`Stream closed, reconnecting in ${delay.toFixed(1)}s...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.syncStream();
    }, delay * 1000);
  }

  // Subscriptions on the server

  /** Collects the changes of the current task, e.g. of a page change, into one request. */
  private schedulePatch() {
    if (this.patchScheduled) return;
    this.patchScheduled = true;
    void Promise.resolve().then(() => {
      this.patchScheduled = false;
      this.sendChanges();
    });
  }

  /** Brings the subscriptions on the server in line with the current ones. */
  private sendChanges() {
    this.sendPatch(false);
  }

  /** Every PATCH renews the lease, so this also retries changes that failed before. */
  private renewLease() {
    this.sendPatch(true);
  }

  /**
   * Sends the changes of the subscriptions, one PATCH at a time: changes made meanwhile follow once it
   * is answered. Without changes a PATCH is sent only if `always` is set. While nothing is subscribed
   * none is sent, because the stream is about to be closed or used again.
   */
  private sendPatch(always: boolean) {
    if (!this.connectionId || this.patchRequest || !this.hasSubscribers) return;
    const items = this.items.takeChanges();
    const series = this.series.takeChanges();
    const patch: SubscriptionPatch = {
      ...(items.added.length && { addItems: items.added.map((topic) => topic.path) }),
      ...(items.removed.length && { removeItems: items.removed.map((topic) => topic.path) }),
      ...(series.added.length && { addSeries: series.added.map(seriesSubscription) }),
      ...(series.removed.length && { removeSeries: series.removed.map(seriesId) }),
    };
    if (!always && Object.keys(patch).length === 0) return;

    const request = this.http
      .patch<SubscriptionPatchResponse>(this.streamUrl(this.connectionId), patch)
      .pipe(timeout(PATCH_TIMEOUT_MS))
      .subscribe({
        next: (response) => {
          this.patchRequest = null;
          // HTTPError -> real status (error handler below); any other server exception -> 200 {result:'error'}
          const failed = response?.result === 'error';
          for (const changes of [items, series]) {
            if (failed) changes.failed();
            else changes.done();
          }
          if (failed) {
            this.log.warn('StreamService: subscription patch failed', response.description);
            return;
          }
          if (response?.unknownItems?.length) this.dropUnknownItems(response.unknownItems);
          this.sendChanges();
        },
        error: (err: unknown) => {
          this.patchRequest = null;
          for (const changes of [items, series]) changes.failed();
          this.log.warn('StreamService: subscription patch failed', err);
          if (err instanceof HttpErrorResponse && err.status === 404) this.handleLostStream();
        },
      });
    if (!request.closed) this.patchRequest = request;
  }

  /** Ends the topics of paths the server does not know and removes them from the persisted monitor list. */
  private dropUnknownItems(paths: string[]) {
    this.log.warn('StreamService: dropping unknown monitored items', paths);
    const unknown = new Set(paths);
    for (const path of unknown) this.items.end(path);
    this.shared.monitoredItemsList.update((items) => items.filter(([path]) => !unknown.has(path)));
  }

  private labelSeries(series: [number, number][]): SeriesEntry[] {
    return series.map(([time, value]) => [time, value, this.shared.getTimeStamp(new Date(time))]);
  }
}
