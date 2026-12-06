/**
 * ItemsApiService tests
 *
 * Covers:
 *   - getItemList() — GET /api/items/list/
 *     Returns the response; of([]) on HTTP error
 *   - getCoreItemAttributes() — GET /api/items/attributes
 *     Returns the response; of({}) on HTTP error
 *   - getItemTree() — GET /api/items/tree
 *     Returns the response; of([]) on HTTP error
 *   - getItemDetails(itemPath) — GET /api/items/{itemPath}
 *     Returns the response; of([]) on HTTP error
 *   - changeItemValue(itemPath, value) — PUT /api/items/{itemPath}, errors reach the caller
 *     Sends JSON body { value: ... }; returns the response; of({}) on HTTP error
 *     Tests string, number, and boolean value types
 *   - createItem(itemPath, config, persist?, filename?) — POST /api/items/{itemPath}
 *     Sends JSON body { config, persist, [filename] }; persist defaults to true;
 *     filename is omitted from the body entirely when not given. Returns the
 *     response; errors propagate (no catchError)
 *   - editItem(itemPath, config) — PATCH /api/items/{itemPath}
 *     Sends JSON body { config }; returns the response; errors propagate (no catchError)
 *   - renameItem(itemPath, newPath, filename?) — POST /api/items/{itemPath}/rename
 *     Sends JSON body { new_path, [filename] }; filename omitted from the
 *     body entirely when not given. Returns the response; errors propagate
 *     (no catchError)
 *   - deleteItem(itemPath, persist?) — DELETE /api/items/{itemPath}?persist=...
 *     Sends persist as a query param (not a JSON body — cherrypy doesn't
 *     process DELETE bodies); persist defaults to true. Returns the
 *     response; errors propagate (no catchError)
 *   - getItemReferences(itemPath) — GET /api/items/{itemPath}/references
 *     Returns the response; of(null) on HTTP error
 *   - removeReferences(itemPath) — POST /api/items/{itemPath}/remove_references
 *     Sends an empty body; returns the response; errors propagate (no catchError)
 *   - getItemSyncPlan() — GET /api/items/sync
 *     Returns the plan; failures arrive as ItemSyncError (kind 'other')
 *   - applyItemSync(digest) — POST /api/items/sync
 *     Sends JSON body { digest }; returns the result; 409 tree_changed / 409 busy /
 *     422 parse_errors (with the file errors) / anything else arrive as ItemSyncError
 */
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { createMockAppConfigService } from '../../../testing/test-helpers';
import { ItemSyncError, ItemSyncPlan, ItemSyncResult } from '../models/item-sync';
import { AppConfigService } from './app-config.service';
import { ItemsApiService } from './items-api.service';

describe('ItemsApiService', () => {
  let service: ItemsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        ItemsApiService,
      ],
    });
    service = TestBed.inject(ItemsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // getItemList — GET /api/items/list/
  // -------------------------------------------------------------------------

  it('getItemList() sends GET /api/items/list/', () => {
    service.getItemList().subscribe();
    const req = http.expectOne('/api/items/list/');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('getItemList() returns the response', () => {
    let result: unknown;
    service.getItemList().subscribe((r) => (result = r));
    http.expectOne('/api/items/list/').flush(['item1', 'item2']);
    expect(result).toEqual(['item1', 'item2']);
  });

  it('getItemList() returns [] on HTTP error', () => {
    let result: unknown;
    service.getItemList().subscribe((r) => (result = r));
    http
      .expectOne('/api/items/list/')
      .flush({ error: 'err' }, { status: 500, statusText: 'Server Error' });
    expect(result).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // getItemTree — GET /api/items/tree
  // -------------------------------------------------------------------------

  it('getItemTree() sends GET /api/items/tree', () => {
    service.getItemTree().subscribe();
    const req = http.expectOne('/api/items/tree');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('getItemTree() returns the response', () => {
    let result: unknown;
    service.getItemTree().subscribe((r) => (result = r));
    http.expectOne('/api/items/tree').flush({ root: {} });
    expect(result).toEqual({ root: {} });
  });

  it('getItemTree() returns [] on HTTP error', () => {
    let result: unknown;
    service.getItemTree().subscribe((r) => (result = r));
    http
      .expectOne('/api/items/tree')
      .flush({ error: 'err' }, { status: 500, statusText: 'Server Error' });
    expect(result).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // getCoreItemAttributes — GET /api/items/attributes
  // -------------------------------------------------------------------------

  it('getCoreItemAttributes() sends GET /api/items/attributes', () => {
    service.getCoreItemAttributes().subscribe();
    const req = http.expectOne('/api/items/attributes');
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('getCoreItemAttributes() returns the response', () => {
    let result: unknown;
    service.getCoreItemAttributes().subscribe((r) => (result = r));
    http
      .expectOne('/api/items/attributes')
      .flush({ autotimer: { type: 'str' }, type: { type: 'str', valid_list: ['bool', 'str'] } });
    expect(result).toEqual({
      autotimer: { type: 'str' },
      type: { type: 'str', valid_list: ['bool', 'str'] },
    });
  });

  it('getCoreItemAttributes() returns {} on HTTP error', () => {
    let result: unknown;
    service.getCoreItemAttributes().subscribe((r) => (result = r));
    http
      .expectOne('/api/items/attributes')
      .flush({ error: 'err' }, { status: 500, statusText: 'Server Error' });
    expect(result).toEqual({});
  });

  // -------------------------------------------------------------------------
  // getItemDetails — GET /api/items/{itemPath}
  // -------------------------------------------------------------------------

  it('getItemDetails() sends GET /api/items/{itemPath}', () => {
    service.getItemDetails('home.light.switch').subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('getItemDetails() returns the response', () => {
    let result: unknown;
    service.getItemDetails('home.light.switch').subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch').flush({ value: true, type: 'bool' });
    expect(result).toEqual({ value: true, type: 'bool' });
  });

  it('getItemDetails() returns [] on HTTP error', () => {
    let result: unknown;
    service.getItemDetails('missing.item').subscribe((r) => (result = r));
    http
      .expectOne('/api/items/missing.item')
      .flush({ error: 'not found' }, { status: 404, statusText: 'Not Found' });
    expect(result).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // changeItemValue — PUT /api/items/{itemPath}
  // -------------------------------------------------------------------------

  it('changeItemValue() sends PUT /api/items/{itemPath}', () => {
    service.changeItemValue('home.light.switch', true).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(req.request.method).toBe('PUT');
    req.flush({ result: 'ok' });
  });

  it('changeItemValue() sends boolean value in body', () => {
    service.changeItemValue('home.light.switch', true).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(JSON.parse(req.request.body)).toEqual({ value: true });
    req.flush({ result: 'ok' });
  });

  it('changeItemValue() sends string value in body', () => {
    service.changeItemValue('home.temp', 'warm').subscribe();
    const req = http.expectOne('/api/items/home.temp');
    expect(JSON.parse(req.request.body)).toEqual({ value: 'warm' });
    req.flush({ result: 'ok' });
  });

  it('changeItemValue() sends numeric value in body', () => {
    service.changeItemValue('home.brightness', 75).subscribe();
    const req = http.expectOne('/api/items/home.brightness');
    expect(JSON.parse(req.request.body)).toEqual({ value: 75 });
    req.flush({ result: 'ok' });
  });

  it('changeItemValue() returns the response', () => {
    let result: unknown;
    service.changeItemValue('home.light.switch', false).subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch').flush({ result: 'ok' });
    expect(result).toEqual({ result: 'ok' });
  });

  it('changeItemValue() passes a rejected value (422) on to the caller', () => {
    let status: number | undefined;
    let message: unknown;
    service.changeItemValue('home.temp', 'abc').subscribe({
      error: (err: HttpErrorResponse) => {
        status = err.status;
        message = err.error?.error;
      },
    });
    http
      .expectOne('/api/items/home.temp')
      .flush(
        { error: 'value does not match type num' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    expect(status).toBe(422);
    expect(message).toBe('value does not match type num');
  });

  // -------------------------------------------------------------------------
  // createItem — POST /api/items/{itemPath}
  // -------------------------------------------------------------------------

  it('createItem() sends POST /api/items/{itemPath} with config and default persist:true in body', () => {
    service.createItem('home.light.switch', { type: 'bool' }).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(req.request.method).toBe('POST');
    expect(JSON.parse(req.request.body)).toEqual({ config: { type: 'bool' }, persist: true });
    req.flush({ result: 'ok' });
  });

  it('createItem() sends persist:false when given', () => {
    service.createItem('home.light.switch', { type: 'bool' }, false).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(JSON.parse(req.request.body)).toEqual({ config: { type: 'bool' }, persist: false });
    req.flush({ result: 'ok' });
  });

  it('createItem() includes filename in body when given', () => {
    service.createItem('home.light.switch', { type: 'bool' }, true, 'living_room').subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(JSON.parse(req.request.body)).toEqual({
      config: { type: 'bool' },
      persist: true,
      filename: 'living_room',
    });
    req.flush({ result: 'ok' });
  });

  it('createItem() omits filename from body when not given', () => {
    service.createItem('home.light.switch', { type: 'bool' }).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(Object.keys(JSON.parse(req.request.body))).not.toContain('filename');
    req.flush({ result: 'ok' });
  });

  it('createItem() includes create_missing_parents:true in body when given', () => {
    service.createItem('a.b.c', { type: 'bool' }, true, undefined, true).subscribe();
    const req = http.expectOne('/api/items/a.b.c');
    expect(JSON.parse(req.request.body)).toEqual({
      config: { type: 'bool' },
      persist: true,
      create_missing_parents: true,
    });
    req.flush({ result: 'ok' });
  });

  it('createItem() omits create_missing_parents from body when not given (default false)', () => {
    service.createItem('home.light.switch', { type: 'bool' }).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(Object.keys(JSON.parse(req.request.body))).not.toContain('create_missing_parents');
    req.flush({ result: 'ok' });
  });

  it('createItem() returns the response', () => {
    let result: unknown;
    service.createItem('home.light.switch', { type: 'bool' }).subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch').flush({ result: 'ok' });
    expect(result).toEqual({ result: 'ok' });
  });

  it('createItem() propagates HTTP errors (no catchError)', () => {
    let error: unknown;
    service.createItem('home.light.switch', { type: 'bool' }).subscribe({
      error: (e) => (error = e),
    });
    http
      .expectOne('/api/items/home.light.switch')
      .flush({ error: 'duplicate path' }, { status: 409, statusText: 'Conflict' });
    expect(error).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // editItem — PATCH /api/items/{itemPath}
  // -------------------------------------------------------------------------

  it('editItem() sends PATCH /api/items/{itemPath} with JSON body { config }', () => {
    service.editItem('home.light.switch', { type: 'bool' }).subscribe();
    const req = http.expectOne('/api/items/home.light.switch');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toBe(JSON.stringify({ config: { type: 'bool' } }));
    req.flush({ result: 'ok' });
  });

  it('editItem() returns the response', () => {
    let result: unknown;
    service.editItem('home.light.switch', { type: 'bool' }).subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch').flush({ result: 'ok' });
    expect(result).toEqual({ result: 'ok' });
  });

  it('editItem() propagates HTTP errors (no catchError)', () => {
    let error: unknown;
    service.editItem('home.light.switch', { type: 'bool' }).subscribe({
      error: (e) => (error = e),
    });
    http
      .expectOne('/api/items/home.light.switch')
      .flush({ error: 'collision' }, { status: 400, statusText: 'Bad Request' });
    expect(error).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // renameItem — POST /api/items/{itemPath}/rename
  // -------------------------------------------------------------------------

  it('renameItem() sends POST /api/items/{itemPath}/rename with JSON body { new_path }', () => {
    service.renameItem('home.old', 'home.new').subscribe();
    const req = http.expectOne('/api/items/home.old/rename');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(JSON.stringify({ new_path: 'home.new' }));
    req.flush({
      result: 'ok',
      new_path: 'home.new',
      rewritten_references: [],
      failed_references: [],
    });
  });

  it('renameItem() includes filename in the body only when given', () => {
    service.renameItem('home.old', 'home.new', 'custom').subscribe();
    const req = http.expectOne('/api/items/home.old/rename');
    expect(req.request.body).toBe(JSON.stringify({ new_path: 'home.new', filename: 'custom' }));
    req.flush({
      result: 'ok',
      new_path: 'home.new',
      rewritten_references: [],
      failed_references: [],
    });
  });

  it('renameItem() returns the response', () => {
    let result: unknown;
    service.renameItem('home.old', 'home.new').subscribe((r) => (result = r));
    http.expectOne('/api/items/home.old/rename').flush({
      result: 'ok',
      new_path: 'home.new',
      rewritten_references: ['home.other'],
      failed_references: [],
    });
    expect(result).toEqual({
      result: 'ok',
      new_path: 'home.new',
      rewritten_references: ['home.other'],
      failed_references: [],
    });
  });

  it('renameItem() propagates HTTP errors (no catchError)', () => {
    let error: unknown;
    service.renameItem('home.old', 'home.new').subscribe({
      error: (e) => (error = e),
    });
    http
      .expectOne('/api/items/home.old/rename')
      .flush({ error: 'collision' }, { status: 400, statusText: 'Bad Request' });
    expect(error).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // deleteItem — DELETE /api/items/{itemPath}
  // -------------------------------------------------------------------------

  it('deleteItem() sends DELETE /api/items/{itemPath}?persist=true by default', () => {
    service.deleteItem('home.light.switch').subscribe();
    const req = http.expectOne('/api/items/home.light.switch?persist=true&recursive=false');
    expect(req.request.method).toBe('DELETE');
    req.flush({ result: 'ok' });
  });

  it('deleteItem() sends persist=false as a query param when given', () => {
    service.deleteItem('home.light.switch', false).subscribe();
    const req = http.expectOne('/api/items/home.light.switch?persist=false&recursive=false');
    req.flush({ result: 'ok' });
  });

  it('deleteItem() sends recursive=true as a query param when given', () => {
    service.deleteItem('home.light.switch', true, true).subscribe();
    const req = http.expectOne('/api/items/home.light.switch?persist=true&recursive=true');
    req.flush({ result: 'ok' });
  });

  it('deleteItem() returns the response', () => {
    let result: unknown;
    service.deleteItem('home.light.switch').subscribe((r) => (result = r));
    http
      .expectOne('/api/items/home.light.switch?persist=true&recursive=false')
      .flush({ result: 'ok' });
    expect(result).toEqual({ result: 'ok' });
  });

  it('deleteItem() propagates HTTP errors (no catchError)', () => {
    let error: unknown;
    service.deleteItem('home.light.switch').subscribe({
      error: (e) => (error = e),
    });
    http
      .expectOne('/api/items/home.light.switch?persist=true&recursive=false')
      .flush({ error: 'refused' }, { status: 409, statusText: 'Conflict' });
    expect(error).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // getItemReferences — GET /api/items/{itemPath}/references
  // -------------------------------------------------------------------------

  it('getItemReferences() sends GET /api/items/{itemPath}/references', () => {
    service.getItemReferences('home.light.switch').subscribe();
    const req = http.expectOne('/api/items/home.light.switch/references');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('getItemReferences() returns the response', () => {
    let result: unknown;
    service.getItemReferences('home.light.switch').subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch/references').flush([
      {
        item: 'home.other',
        attribute: 'eval',
        value: 'sh.home.light.switch()',
        unambiguous: true,
      },
    ]);
    expect(result).toEqual([
      { item: 'home.other', attribute: 'eval', value: 'sh.home.light.switch()', unambiguous: true },
    ]);
  });

  it('getItemReferences() returns null on HTTP error', () => {
    let result: unknown;
    service.getItemReferences('home.light.switch').subscribe((r) => (result = r));
    http
      .expectOne('/api/items/home.light.switch/references')
      .flush({ error: 'err' }, { status: 500, statusText: 'Server Error' });
    expect(result).toBeNull();
  });

  // -------------------------------------------------------------------------
  // removeReferences — POST /api/items/{itemPath}/remove_references
  // -------------------------------------------------------------------------

  it('removeReferences() sends POST /api/items/{itemPath}/remove_references', () => {
    service.removeReferences('home.light.switch').subscribe();
    const req = http.expectOne('/api/items/home.light.switch/remove_references');
    expect(req.request.method).toBe('POST');
    req.flush({ removed: [], skipped_ambiguous: [] });
  });

  it('removeReferences() returns the response', () => {
    let result: unknown;
    service.removeReferences('home.light.switch').subscribe((r) => (result = r));
    http.expectOne('/api/items/home.light.switch/remove_references').flush({
      removed: [['home.other', ['eval']]],
      skipped_ambiguous: [],
    });
    expect(result).toEqual({
      removed: [['home.other', ['eval']]],
      skipped_ambiguous: [],
    });
  });

  it('removeReferences() propagates HTTP errors (no catchError)', () => {
    let error: unknown;
    service.removeReferences('home.light.switch').subscribe({
      error: (e) => (error = e),
    });
    http
      .expectOne('/api/items/home.light.switch/remove_references')
      .flush({ error: 'failed' }, { status: 500, statusText: 'Server Error' });
    expect(error).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // getItemSyncPlan / applyItemSync — /api/items/sync
  // -------------------------------------------------------------------------

  const syncPlan: ItemSyncPlan = {
    digest: 'abc123',
    errors: [],
    new: [{ path: 'a.b', attributes: [], descendants: ['a.b.c'] }],
    changed: [{ path: 'x', attributes: [{ name: 'cycle', old: '5', new: '7' }], descendants: [] }],
    removed: [{ path: 'y', attributes: [], descendants: [] }],
  };

  it('getItemSyncPlan() sends GET /api/items/sync/ and returns the plan', () => {
    let result: ItemSyncPlan | undefined;
    service.getItemSyncPlan().subscribe((r) => (result = r));
    const req = http.expectOne('/api/items/sync/');
    expect(req.request.method).toBe('GET');
    req.flush(syncPlan);
    expect(result).toEqual(syncPlan);
  });

  it('getItemSyncPlan() maps a failure to ItemSyncError of kind other', () => {
    let error: unknown;
    service.getItemSyncPlan().subscribe({ error: (e) => (error = e) });
    http
      .expectOne('/api/items/sync/')
      .flush({ error: 'Internal', status: '500' }, { status: 500, statusText: 'Server Error' });
    expect(error).toBeInstanceOf(ItemSyncError);
    expect((error as ItemSyncError).kind).toBe('other');
  });

  it('applyItemSync() sends POST /api/items/sync/ with { digest } and returns the result', () => {
    const syncResult: ItemSyncResult = { created: ['a.b', 'a.b.c'], not_created: [], errors: [] };
    let result: ItemSyncResult | undefined;
    service.applyItemSync('abc123').subscribe((r) => (result = r));
    const req = http.expectOne('/api/items/sync/');
    expect(req.request.method).toBe('POST');
    expect(JSON.parse(req.request.body as string)).toEqual({ digest: 'abc123' });
    req.flush(syncResult);
    expect(result).toEqual(syncResult);
  });

  function applyFailure(status: number, body: unknown): ItemSyncError {
    let error: unknown;
    service.applyItemSync('abc123').subscribe({ error: (e) => (error = e) });
    http.expectOne('/api/items/sync/').flush(body, { status, statusText: 'Error' });
    expect(error).toBeInstanceOf(ItemSyncError);
    return error as ItemSyncError;
  }

  it('applyItemSync() maps 409 tree_changed to kind tree_changed', () => {
    const error = applyFailure(409, {
      error: 'tree_changed',
      status: '409',
      message: 'files changed',
      expected: 'abc123',
      actual: 'def456',
    });
    expect(error.kind).toBe('tree_changed');
    expect(error.message).toBe('files changed');
  });

  it('applyItemSync() maps 409 busy to kind busy', () => {
    const error = applyFailure(409, { error: 'busy', status: '409', message: 'still running' });
    expect(error.kind).toBe('busy');
  });

  it('applyItemSync() maps 422 parse_errors to kind parse_errors and keeps the file errors', () => {
    const fileErrors = [{ filename: 'broken.yaml', message: 'bad yaml', path: null }];
    const error = applyFailure(422, {
      error: 'parse_errors',
      status: '422',
      message: 'errors',
      errors: fileErrors,
    });
    expect(error.kind).toBe('parse_errors');
    expect(error.fileErrors).toEqual(fileErrors);
  });

  it('applyItemSync() maps other failures (generic 400 body) to kind other with the error text', () => {
    const error = applyFailure(400, { error: 'digest missing', status: '400' });
    expect(error.kind).toBe('other');
    expect(error.message).toBe('digest missing');
  });

  it('applyItemSync() maps a non-JSON failure body to kind other', () => {
    const error = applyFailure(500, '<html>oops</html>');
    expect(error.kind).toBe('other');
  });
});
