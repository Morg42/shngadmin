import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { JwtModule } from '@auth0/angular-jwt';
import { createMockAppConfigService } from '../../../testing/test-helpers';
import { AppConfigService } from './app-config.service';
import { AuthService } from './auth.service';
import { UserPreferencesService } from './user-preferences.service';

function tokenFactory(): string | null {
  return sessionStorage.getItem('token');
}

const PROVIDERS = [
  provideHttpClient(),
  provideHttpClientTesting(),
  AuthService,
  UserPreferencesService,
  { provide: AppConfigService, useValue: createMockAppConfigService() },
];

describe('AuthService (no token)', () => {
  let service: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [JwtModule.forRoot({ config: { tokenGetter: tokenFactory } })],
      providers: PROVIDERS,
    });
    service = TestBed.inject(AuthService);
  });

  afterEach(() => {
    sessionStorage.clear();
    TestBed.inject(HttpTestingController).verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('loggedIn$ starts false when no token in sessionStorage', () => {
    expect(service.loggedIn$.getValue()).toBe(false);
  });

  it('logout() removes token from sessionStorage and emits false', () => {
    sessionStorage.setItem('token', 'fake-token');
    service.logout();
    expect(sessionStorage.getItem('token')).toBeNull();
    expect(service.loggedIn$.getValue()).toBe(false);
  });

  it('endWebifSession() asks the server to remove the session cookie', () => {
    service.endWebifSession();
    const request = TestBed.inject(HttpTestingController).expectOne('/api/authenticate/session');
    expect(request.request.method).toBe('DELETE');
    request.flush({ result: 'ok' });
  });

  it('isLoggedIn() returns false when no token present', () => {
    expect(service.isLoggedIn()).toBe(false);
  });

  it('getToken() returns null when no token set', () => {
    expect(service.getToken()).toBeNull();
  });

  it('loginRequired() returns true (default constructor state)', () => {
    expect(service.loginRequired()).toBe(true);
  });

  it('ensureLoggedIn() triggers exactly one anonymous login POST for two concurrent callers', () => {
    // authGuard and TopNavigationComponent can both call this around the
    // same time on a fresh session - they must share one request, not each
    // fire their own anonymous login.
    const http = TestBed.inject(HttpTestingController);
    const results: boolean[] = [];

    service.ensureLoggedIn().subscribe((r) => results.push(r));
    service.ensureLoggedIn().subscribe((r) => results.push(r));

    const reqs = http.match('/api/authenticate/user');
    expect(reqs.length).toBe(1);
    reqs[0].flush({ token: VALID_JWT });

    expect(results).toEqual([true, true]);
  });

  it('login() resolves false when the server rejects the credentials with 401', () => {
    const http = TestBed.inject(HttpTestingController);
    let result: boolean | undefined;

    service.login({ username: 'admin', password: 'wrong' }).subscribe((r) => (result = r));
    http
      .expectOne('/api/authenticate/user')
      .flush(
        { error: 'invalid user name or password' },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(result).toBe(false);
    expect(service.isLoggedIn()).toBe(false);
  });

  it('ensureLoggedIn() resolves false when anonymous login is rejected with 401', () => {
    const http = TestBed.inject(HttpTestingController);
    let result: boolean | undefined;

    service.ensureLoggedIn().subscribe((r) => (result = r));
    http.expectOne('/api/authenticate/user').flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(result).toBe(false);
  });

  it('ensureLoggedIn() re-attempts login after logout() clears the cache', () => {
    const http = TestBed.inject(HttpTestingController);

    service.ensureLoggedIn().subscribe();
    http.expectOne('/api/authenticate/user').flush({ token: VALID_JWT });

    service.logout();
    service.ensureLoggedIn().subscribe();

    http.expectOne('/api/authenticate/user').flush({ token: VALID_JWT });
  });
});

// Valid JWT with no expiry claim — passes decodeToken without throwing.
const VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' +
  '.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ' +
  '.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('AuthService (token in sessionStorage)', () => {
  let service: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('token', VALID_JWT);
    TestBed.configureTestingModule({
      imports: [JwtModule.forRoot({ config: { tokenGetter: tokenFactory } })],
      providers: PROVIDERS,
    });
    service = TestBed.inject(AuthService);
  });

  afterEach(() => {
    sessionStorage.clear();
    TestBed.inject(HttpTestingController).verify();
  });

  it('loggedIn$ starts true when token is present in sessionStorage', () => {
    expect(service.loggedIn$.getValue()).toBe(true);
  });

  it('ensureLoggedIn() resolves immediately without an HTTP call when already logged in', () => {
    const http = TestBed.inject(HttpTestingController);
    let result: boolean | undefined;

    service.ensureLoggedIn().subscribe((r) => (result = r));

    expect(result).toBe(true);
    http.expectNone('/api/authenticate/user');
  });

  it('renewToken() can renew again after a failed renewal', () => {
    const http = TestBed.inject(HttpTestingController);

    service.renewToken();
    http
      .expectOne('/api/authenticate/renew')
      .flush({}, { status: 503, statusText: 'Service Unavailable' });
    expect(service.getToken()).toBe(VALID_JWT);

    service.renewToken();
    http.expectOne('/api/authenticate/renew').flush({ token: VALID_JWT });
  });
});

describe('AuthService.loginRequired() follows the server', () => {
  afterEach(() => sessionStorage.clear());

  it.each([true, false])('is %s for a restored token when the server says so', (required) => {
    sessionStorage.setItem('token', VALID_JWT);
    TestBed.configureTestingModule({
      imports: [JwtModule.forRoot({ config: { tokenGetter: tokenFactory } })],
      providers: [provideHttpClient(), provideHttpClientTesting(), AuthService],
    });
    TestBed.inject(AppConfigService).patch({ loginRequired: required });

    expect(TestBed.inject(AuthService).loginRequired()).toBe(required);
  });
});
