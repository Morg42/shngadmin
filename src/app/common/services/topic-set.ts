import { Observable, ReplaySubject } from 'rxjs';

interface TopicEntry<Topic, Data> {
  readonly topic: Topic;
  readonly data: ReplaySubject<Data>;
  subscribers: number;
  /** Whether the server has the subscription, as far as the answers so far tell. */
  onServer: boolean;
}

/** The difference between the current subscriptions and those on the server, and how telling it went. */
export interface TopicChanges<Topic> {
  readonly added: Topic[];
  readonly removed: Topic[];
  done(): void;
  failed(): void;
}

/**
 * The topics of one kind that components subscribe to, and which of them the server knows.
 *
 * All subscribers of a topic share one server subscription. An entry exists as long as it has
 * subscribers or the server still sends data for it, so a topic that is released and subscribed again
 * before the server was told goes on without a gap.
 */
export class TopicSet<Topic, Data> {
  private readonly entries = new Map<string, TopicEntry<Topic, Data>>();

  /**
   * @param idOf identity of a topic, which is also its id in the messages of the server
   * @param changed called after every subscribe and unsubscribe
   */
  constructor(
    private readonly idOf: (topic: Topic) => string,
    private readonly changed: () => void,
  ) {}

  /**
   * The data of a topic: the latest known first, then everything new. The topic is subscribed as long
   * as the Observable is. Completes if the server does not know the topic.
   */
  watch(topic: Topic): Observable<Data> {
    return new Observable<Data>((subscriber) => {
      const entry = this.acquire(topic);
      const subscription = entry.data.subscribe(subscriber);
      this.changed();
      return () => {
        subscription.unsubscribe();
        this.release(entry);
        this.changed();
      };
    });
  }

  get hasSubscribers(): boolean {
    return [...this.entries.values()].some((entry) => entry.subscribers > 0);
  }

  /**
   * What the server has to be told to match the current subscribers. The additions count as done until
   * failed() is called; the next call of takeChanges() has to wait for done() or failed().
   */
  takeChanges(): TopicChanges<Topic> {
    const added = this.entriesWhere((entry) => entry.subscribers > 0 && !entry.onServer);
    const removed = this.entriesWhere((entry) => entry.subscribers === 0 && entry.onServer);
    this.setOnServer(added, true);
    return {
      added: added.map((entry) => entry.topic),
      removed: removed.map((entry) => entry.topic),
      done: () => this.setOnServer(removed, false),
      failed: () => this.setOnServer(added, false),
    };
  }

  /** Records that the server has no subscriptions, as on every new connection. */
  resetServer() {
    this.setOnServer([...this.entries.values()], false);
  }

  /** Passes data from the server on to the subscribers of the topic with this id. */
  publish(id: string, data: Data) {
    this.entries.get(id)?.data.next(data);
  }

  /** Removes the topic with this id and completes its subscribers. */
  end(id: string) {
    const entry = this.entries.get(id);
    this.entries.delete(id);
    entry?.data.complete();
  }

  private entriesWhere(accept: (entry: TopicEntry<Topic, Data>) => boolean) {
    return [...this.entries.values()].filter(accept);
  }

  private setOnServer(entries: TopicEntry<Topic, Data>[], onServer: boolean) {
    for (const entry of entries) {
      entry.onServer = onServer;
      this.dropIfUnneeded(entry);
    }
  }

  private acquire(topic: Topic): TopicEntry<Topic, Data> {
    const id = this.idOf(topic);
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { topic, data: new ReplaySubject<Data>(1), subscribers: 0, onServer: false };
      this.entries.set(id, entry);
    }
    entry.subscribers++;
    return entry;
  }

  private release(entry: TopicEntry<Topic, Data>) {
    entry.subscribers--;
    this.dropIfUnneeded(entry);
  }

  private dropIfUnneeded(entry: TopicEntry<Topic, Data>) {
    const id = this.idOf(entry.topic);
    if (entry.subscribers === 0 && !entry.onServer && this.entries.get(id) === entry) {
      this.entries.delete(id);
    }
  }
}
