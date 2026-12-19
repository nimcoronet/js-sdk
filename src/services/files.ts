import { ClientResponseError } from 'pocketbase';
import type PocketBase from 'pocketbase';
import type { CommonOptions, FileOptions, RecordModel } from 'pocketbase';
import type { FileDownloadOptions } from '../types';

/**
 * Coronet file service extending the official PocketBase `FileService`.
 *
 * Instances are the same objects as `pb.files`: at client construction the
 * base service's prototype is upgraded in place, preserving every inherited
 * helper (`getURL`, `getUrl`, `getToken`) while adding `download()`.
 */
export class CoronetFileService {
  /**
   * Downloads a record file as a `Blob`.
   *
   * Supports an optional file `token`, thumbnail size and a byte `range` sent
   * via the `Range` request header.
   */
  async download(
    record: Pick<RecordModel, 'id' | 'collectionId' | 'collectionName'> &
      Record<string, any>,
    filename: string,
    options: FileDownloadOptions = {},
  ): Promise<Blob> {
    const query: Record<string, any> = {};
    if (options.token !== undefined) query.token = options.token;
    if (options.thumb !== undefined) query.thumb = options.thumb;

    const url = this.getURL(record, filename, query);
    if (!url) {
      throw new Error('Missing record or filename.');
    }

    const headers: Record<string, string> = {};
    if (options.range) {
      const [start, end] = options.range;
      headers.Range = `bytes=${start}-${end !== undefined ? end : ''}`;
    }

    let response: Response;
    try {
      response = await (this.client as any).fetchRaw(url, {
        method: 'GET',
        headers,
      });
    } catch (err: any) {
      if (err instanceof ClientResponseError) throw err;
      throw new ClientResponseError(err);
    }

    if (!response.ok) {
      let data: any = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      throw new ClientResponseError({
        url: response.url || url,
        status: response.status,
        response: data,
      });
    }

    return response.blob();
  }
}

// Type-only declarations of the methods inherited from the base FileService
// prototype (the base SDK does not export the FileService class itself).
export interface CoronetFileService {
  readonly client: PocketBase;
  /** @deprecated Please replace with `pb.files.getURL()`. */
  getUrl(
    record: { [key: string]: any },
    filename: string,
    queryParams?: FileOptions,
  ): string;
  /** Builds and returns an absolute record file url for the provided filename. */
  getURL(
    record: { [key: string]: any },
    filename: string,
    queryParams?: FileOptions,
  ): string;
  /** Requests a new private file access token for the current auth model. */
  getToken(options?: CommonOptions): Promise<string>;
}

/**
 * Upgrades `client.files` in place to a {@link CoronetFileService}.
 *
 * @internal
 */
export function upgradeFileService(client: PocketBase): CoronetFileService {
  const base = client.files as unknown as object;
  if (!(base instanceof CoronetFileService)) {
    const baseProto = Object.getPrototypeOf(base);
    if (Object.getPrototypeOf(CoronetFileService.prototype) === Object.prototype) {
      Object.setPrototypeOf(CoronetFileService.prototype, baseProto);
    }
    Object.setPrototypeOf(base, CoronetFileService.prototype);
  }
  return base as CoronetFileService;
}
