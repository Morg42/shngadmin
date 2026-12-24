import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { createMockAppConfigService } from '../../../testing/test-helpers';
import { AppConfigService } from './app-config.service';
import { ConfigApiService, SaveResult } from './config-api.service';

describe('ConfigApiService', () => {
  let service: ConfigApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        ConfigApiService,
      ],
    });
    service = TestBed.inject(ConfigApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('getConfig() sends a GET to /api/config/', () => {
    service.getConfig().subscribe();
    const req = http.expectOne('/api/config/');
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('saveConfig() sends a PUT to /api/config/core/', () => {
    service.saveConfig({ key: 'value' }).subscribe();
    const req = http.expectOne('/api/config/core/');
    expect(req.request.method).toBe('PUT');
    req.flush(true);
  });

  it.each([
    [{ result: 'ok' }, { saved: true }],
    [
      { result: 'error', description: 'duplicate key' },
      { saved: false, reason: 'duplicate key' },
    ],
    [{ result: 'error' }, { saved: false }],
  ])('saveConfig() maps the answer %j to %j', (answer, expected) => {
    let result: SaveResult | undefined;
    service.saveConfig({ key: 'value' }).subscribe((r) => (result = r));
    http.expectOne('/api/config/core/').flush(answer);

    expect(result).toEqual(expected);
  });

  it('saveConfig() reports the reason of a failed request', () => {
    let result: SaveResult | undefined;
    service.saveConfig({ key: 'value' }).subscribe((r) => (result = r));
    http
      .expectOne('/api/config/core/')
      .flush({ error: 'disk full' }, { status: 500, statusText: 'Internal Server Error' });

    expect(result).toEqual({ saved: false, reason: 'disk full' });
  });
});
