import type { Page, Route } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURES = join(__dirname, '../../src/testing/fixtures');

/** Overrides for the parts of the mocked backend a test may want to vary. */
export interface MockApiOptions {
  /** Language the server reports as its default. */
  language?: string;
  /** Logs this user in on a server that requires a login; unset means no login is required. */
  user?: string;
}

/** Body of a mocked response: an object is sent as JSON, a string as is. */
type MockBody = object | string;

/** Reads a file below src/testing/fixtures, undefined if it does not exist. */
function fixture(path: string): string | undefined {
  const file = join(FIXTURES, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

/** Builds an unsigned JWT that the client accepts as an unexpired admin session of the user. */
function sessionToken(user: string): string {
  const encode = (part: object): string => Buffer.from(JSON.stringify(part)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ iat: now, exp: now + 86400, name: user, admin: true }),
    'unsigned',
  ].join('.');
}

/** Details of a string item, as `GET /api/items/<path>` returns them. */
function itemDetails(path: string): object {
  return {
    path,
    name: path,
    type: 'str',
    value: 'fixture value',
    filename: 'fixture',
    update_age: 12,
    change_age: 12,
    previous_update_age: 0,
    previous_change_age: 0,
    logics: [],
    triggers: [],
    config: {},
  };
}

/** Responses that have no fixture file under the path of their endpoint. */
function specialResponse(url: URL, path: string, options: MockApiOptions): MockBody | undefined {
  switch (path) {
    case 'authenticate/user':
      return { token: sessionToken(options.user ?? '') };
    case 'server':
    case 'server/info':
      return {
        ...(JSON.parse(fixture(`api/${path}/default.json`) ?? '{}') as object),
        default_language: options.language ?? 'de',
        login_required: options.user !== undefined,
      };
    case 'items/tree':
      return fixture('items.json');
    case 'system/info':
      return fixture('systeminfo.json');
    case 'server/pypi':
      return fixture('pypi.json');
    case 'items/attributes':
    case 'database/info':
    case 'server/pull_status':
      return {};
    case 'server/services':
      return fixture('api/server/services/default.json');
    case 'functions':
      return [];
    case 'logics':
      return url.searchParams.get('infotype') === 'groups'
        ? fixture('api/logics/groups.json')
        : undefined;
  }
  if (/^items\/[^/]+\/editable_config$/.test(path)) {
    return {
      type: 'str',
      cache: true,
      cycle: 60,
      enforce_updates: 'yes',
      trigger: ['test.number', 'test.other'],
      remark: 'fixture remark',
    };
  }
  if (/^items\/(?!list$|structs$)[^/]+$/.test(path)) {
    return [itemDetails(decodeURIComponent(path.slice('items/'.length)))];
  }
  if (path.startsWith('logs/')) {
    return url.searchParams.has('count')
      ? { entries: [] }
      : fixture('api/logs/smarthome-develop.log_chunk0');
  }
  return undefined;
}

/** Response for an API request, undefined if neither a special case nor a fixture covers it. */
function responseFor(url: URL, options: MockApiOptions): MockBody | undefined {
  const path = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  return (
    specialResponse(url, path, options) ??
    // files are read as files/<type>/?filename=<name>
    fixture(`api/${path}/${url.searchParams.get('filename')}.txt`) ??
    fixture(`api/${path}/default.json`) ??
    fixture(`api/${path}.json`) ??
    fixture(`api/${path}/default.txt`)
  );
}

/**
 * Answers every `/api` request of the page from src/testing/fixtures, so pages
 * behind the login render without a running SmartHomeNG. Requests without a
 * fixture get a 404, the live data stream a 503.
 */
export async function mockApi(page: Page, options: MockApiOptions = {}): Promise<void> {
  if (options.user !== undefined) {
    await page.addInitScript(
      (token) => sessionStorage.setItem('token', token),
      sessionToken(options.user),
    );
  }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route: Route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/stream')) {
        await route.fulfill({ status: 503, body: '' });
        return;
      }
      const body = responseFor(url, options);
      if (body === undefined) {
        await route.fulfill({ status: 404, json: { error: 'no fixture' } });
        return;
      }
      const text = typeof body === 'string' ? body : JSON.stringify(body);
      const contentType = /^\s*[[{]/.test(text) ? 'application/json' : 'text/plain';
      await route.fulfill({ status: 200, contentType, body: text });
    },
  );
}
