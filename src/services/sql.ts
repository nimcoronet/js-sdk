import type PocketBase from 'pocketbase';
import type { CommonOptions } from 'pocketbase';
import type { SqlResult } from '../types';

/**
 * Coronet SQL console service (`POST /api/sql`, superuser only).
 */
export class SqlService {
  readonly client: PocketBase;

  constructor(client: PocketBase) {
    this.client = client;
  }

  /**
   * Executes a raw SQLite query through `POST /api/sql`.
   *
   * @param sql The SQL query string.
   * @param options Additional request options (e.g. `fields`, `headers`, `query`).
   */
  async query(sql: string, options: CommonOptions = {}): Promise<SqlResult> {
    return this.client.send<SqlResult>('/api/sql', {
      ...options,
      method: 'POST',
      body: { query: sql },
    });
  }
}
