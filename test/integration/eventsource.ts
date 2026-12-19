// Minimal EventSource polyfill for Node (PocketBase's realtime client expects
// a global EventSource; Node 18+ has fetch but no EventSource).
class NodeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;

  readonly url: string;
  readonly withCredentials = false;
  readyState = 0;
  onopen: ((event: any) => void) | null = null;
  onmessage: ((event: any) => void) | null = null;
  onerror: ((event: any) => void) | null = null;

  private listeners = new Map<string, Set<(event: any) => void>>();
  private controller = new AbortController();
  private closed = false;

  constructor(url: string | URL) {
    this.url = String(url);
    void this.connect();
  }

  addEventListener(type: string, listener: (event: any) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: any) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  close(): void {
    this.closed = true;
    this.readyState = 2;
    this.controller.abort();
  }

  private dispatch(event: any): void {
    const type = event.type;
    const propertyHandler = (this as any)[`on${type}`];
    if (typeof propertyHandler === 'function') propertyHandler.call(this, event);
    const set = this.listeners.get(type);
    if (set) {
      for (const listener of Array.from(set)) listener.call(this, event);
    }
  }

  private async connect(): Promise<void> {
    try {
      const response = await fetch(this.url, {
        method: 'GET',
        headers: { Accept: 'text/event-stream', 'Cache-Control': 'no-cache' },
        cache: 'no-store',
        signal: this.controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`EventSource request failed with status ${response.status}`);
      }
      this.readyState = 1;
      this.dispatch({ type: 'open' });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!this.closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let match: RegExpExecArray | null;
        while ((match = /\r?\n\r?\n/.exec(buffer)) !== null) {
          const block = buffer.slice(0, match.index);
          buffer = buffer.slice(match.index + match[0].length);
          this.handleBlock(block);
        }
      }
      if (!this.closed) {
        throw new Error('EventSource stream ended');
      }
    } catch (err) {
      if (!this.closed) {
        this.readyState = 0;
        this.dispatch({ type: 'error', error: err });
      }
    }
  }

  private handleBlock(block: string): void {
    let eventType = 'message';
    const dataLines: string[] = [];
    let lastEventId = '';

    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') eventType = value;
      else if (field === 'data') dataLines.push(value);
      else if (field === 'id') lastEventId = value;
    }

    if (eventType === 'message' && dataLines.length === 0) return;
    this.dispatch({
      type: eventType,
      data: dataLines.join('\n'),
      lastEventId,
      origin: '',
    });
  }
}

if (typeof (globalThis as any).EventSource === 'undefined') {
  (globalThis as any).EventSource = NodeEventSource;
}
