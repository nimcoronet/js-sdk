// Tiny EventSource shim for Node versions that don't expose a global
// EventSource (Node has fetch/streams but no built-in SSE client).
if (typeof globalThis.EventSource === 'undefined') {
  class NodeEventSource {
    constructor(url) {
      this.url = String(url);
      this.readyState = 0;
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this._listeners = new Map();
      this._closed = false;
      this._controller = new AbortController();
      this._connect();
    }

    addEventListener(type, listener) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(listener);
    }

    removeEventListener(type, listener) {
      const list = this._listeners.get(type) || [];
      const index = list.indexOf(listener);
      if (index >= 0) list.splice(index, 1);
    }

    close() {
      this._closed = true;
      this.readyState = 2;
      this._controller.abort();
    }

    _dispatch(type, event) {
      const handler = this[`on${type}`];
      if (typeof handler === 'function') handler.call(this, event);
      for (const listener of [...(this._listeners.get(type) || [])]) {
        listener.call(this, event);
      }
    }

    async _connect() {
      try {
        const response = await fetch(this.url, {
          headers: { Accept: 'text/event-stream' },
          signal: this._controller.signal,
        });
        if (!response.ok || !response.body) {
          throw new Error(`EventSource request failed: ${response.status}`);
        }
        this.readyState = 1;
        this._dispatch('open', { type: 'open' });
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!this._closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let match;
          while ((match = /\r?\n\r?\n/.exec(buffer)) !== null) {
            const block = buffer.slice(0, match.index);
            buffer = buffer.slice(match.index + match[0].length);
            this._handleBlock(block);
          }
        }
        if (!this._closed) throw new Error('EventSource stream ended');
      } catch (error) {
        if (!this._closed) {
          this.readyState = 0;
          this._dispatch('error', { type: 'error', error });
        }
      }
    }

    _handleBlock(block) {
      let type = 'message';
      let lastEventId = '';
      const data = [];
      for (const line of block.split(/\r?\n/)) {
        if (!line || line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        let value = colon === -1 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'event') type = value;
        else if (field === 'data') data.push(value);
        else if (field === 'id') lastEventId = value;
      }
      if (type === 'message' && data.length === 0) return;
      this._dispatch(type, {
        type,
        data: data.join('\n'),
        lastEventId,
        origin: '',
      });
    }
  }

  globalThis.EventSource = NodeEventSource;
}
