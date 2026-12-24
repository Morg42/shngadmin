import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { JwtHelperService } from '@auth0/angular-jwt';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, take } from 'rxjs/operators';

import { AppConfigService } from './app-config.service';
import { LogService } from './log.service';

interface DecodedJwtToken {
  exp: number;
  iat: number;
  name?: string;
  admin?: boolean;
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  public jwtHelper = inject(JwtHelperService);
  private appConfig = inject(AppConfigService);
  private readonly log = inject(LogService);

  // Token is stored in sessionStorage so it survives page reloads within the
  // same browser tab but is discarded when the tab is closed.
  private _token: string | null = null;

  /** Emits whenever the login state changes (login success / logout). */
  readonly loggedIn$ = new BehaviorSubject<boolean>(false);

  currentUser!: DecodedJwtToken | null;
  expiredLogin!: boolean;

  ttl: number = 0;
  renewAfter: number = 0;
  tokenRenewal: boolean;
  isRenewing: boolean;

  logTimestamp: number = 0;

  // Caches the in-flight (or last-settled) anonymous login request so
  // concurrent callers of ensureLoggedIn() - authGuard and
  // TopNavigationComponent - share one request instead of each firing
  // their own anonymous login POST.
  private ensureLoggedIn$: Observable<boolean> | null = null;

  constructor() {
    this.tokenRenewal = true;
    this.isRenewing = false;

    const stored = sessionStorage.getItem('token');
    if (stored && !this.jwtHelper.isTokenExpired(stored)) {
      this._token = stored;
      this.currentUser = this.jwtHelper.decodeToken(stored);
      this.loggedIn$.next(true);
    }
  }

  getTimestamp() {
    return Math.round(new Date().getTime() / 1000);
  }

  login(credentials: { username: string; password: string }) {
    this.log.log('authService.login() entering');
    this.logTimestamp = this.getTimestamp();

    // sent as-is: the API is only ever meant to be reachable over https, per the admin module's TLS docs
    const send_credentials = { username: credentials.username, password: credentials.password };

    const apiUrl = '/api/';
    this.log.log('login', apiUrl + 'authenticate/user', { username: send_credentials.username });
    return this.http
      .post<{ token?: string }>(apiUrl + 'authenticate/user', JSON.stringify(send_credentials))
      .pipe(
        map((response) => {
          const result = response;

          let anon = '';
          if (credentials.username === '') {
            anon = 'anonymous ';
          }
          if (result && result.token) {
            this._token = result.token;
            sessionStorage.setItem('token', this._token);
            this.currentUser = this.jwtHelper.decodeToken(this._token);
            const decodedToken = this.currentUser!;
            this.ttl = Math.round(((decodedToken.exp - decodedToken.iat) / 60 / 60) * 100) / 100;
            this.renewAfter = decodedToken.iat + (this.ttl * 60 * 60) / 2;
            this.tokenRenewal = true;
            this.log.log(anon + 'login:', 'success');
            this.expiredLogin = false;
            this.loggedIn$.next(true);
            return true;
          } else {
            this.log.log(anon + 'login:', 'fail');
            return false;
          }
        }),
        catchError((err: HttpErrorResponse) => {
          if (err.status === 401) {
            this.log.log('login:', 'rejected');
            return of(false);
          }
          return throwError(() => err);
        }),
      );
  }

  /**
   * Resolves once an anonymous login attempt has settled - immediately with
   * `true` if already logged in (real or anonymous), otherwise triggers (or
   * joins an already in-flight) anonymous login and resolves with its
   * result. Use this instead of calling login() directly wherever a caller
   * merely needs a token to exist before proceeding (as opposed to actually
   * submitting user-entered credentials, which is what the login form does).
   */
  ensureLoggedIn(): Observable<boolean> {
    if (this.isLoggedIn()) {
      return of(true);
    }
    if (!this.ensureLoggedIn$) {
      this.ensureLoggedIn$ = this.login({ username: '', password: '' }).pipe(shareReplay(1));
    }
    return this.ensureLoggedIn$;
  }

  logout() {
    this._token = null;
    sessionStorage.removeItem('token');
    this.currentUser = null;
    this.ensureLoggedIn$ = null;
    this.loggedIn$.next(false);
  }

  /**
   * Ends the session for the plugin web interfaces, which the server keeps in a cookie scripts cannot read.
   * Call this when the user logs out; logout() alone only drops the token of this tab.
   */
  endWebifSession(): void {
    this.http.delete('/api/authenticate/session').subscribe({
      error: (error: HttpErrorResponse) =>
        this.log.warn('endWebifSession: failed, status', error.status),
    });
  }

  /** Whether the server demands a password login; true until the server has said otherwise. */
  loginRequired(): boolean {
    return this.appConfig.snapshot.loginRequired !== false;
  }

  getNewToken() {
    const apiUrl = '/api/';
    this.log.log('getNewToken', apiUrl + 'authenticate/renew');
    return this.http
      .put<{ token: string }>(apiUrl + 'authenticate/renew', '')
      .pipe(map((response) => response.token));
  }

  renewToken() {
    this.log.warn('authService.renewToken()');

    if (this.isRenewing) {
      this.log.warn('renewToken: Already renewing');
      return;
    }

    this.logTimestamp = this.getTimestamp();
    const oldToken = this._token ?? '';
    let newToken: string = oldToken;
    this.isRenewing = true;
    this.getNewToken()
      .pipe(
        take(1),
        finalize(() => (this.isRenewing = false)),
      )
      .subscribe({
        next: (response) => {
          newToken = response;
          const decodedNewToken = this.jwtHelper.decodeToken(newToken);
          if (oldToken === newToken) {
            this.log.warn('- Token renewal is disabled');
            this.tokenRenewal = false;
          } else {
            this._token = newToken;
            sessionStorage.setItem('token', newToken);
            this.ttl =
              Math.round(((decodedNewToken.exp - decodedNewToken.iat) / 60 / 60) * 100) / 100;
            this.renewAfter = decodedNewToken.iat + (this.ttl * 60 * 60) / 2;
          }
        },
        error: (error: HttpErrorResponse) =>
          this.log.warn('renewToken: Renewal failed, status', error.status),
      });
  }

  isLoggedIn(): boolean {
    this.log.log('AuthService.isLoggedIn() entered');
    const token = this._token;
    if (token === null) {
      this.log.log('AuthService.isLoggedIn() no token --> leaving');
      return false;
    }

    const decodedToken = this.jwtHelper.decodeToken(token);
    const timestamp = this.getTimestamp();
    if (this.ttl === 0) {
      this.ttl = Math.round(((decodedToken.exp - decodedToken.iat) / 60 / 60) * 100) / 100;
      this.renewAfter = decodedToken.iat + (this.ttl * 60 * 60) / 2;
    }
    if (this.renewAfter === 0) {
      this.renewAfter = decodedToken.iat + (this.ttl * 60 * 60) / 2;
    }

    const loggedIn = !this.jwtHelper.isTokenExpired(token);

    if (loggedIn && this.logTimestamp < timestamp) {
      this.log.log(
        'Login expires in ' + Math.round((decodedToken.exp - timestamp) / 6) / 10 + ' Min',
      );
      if (this.tokenRenewal) {
        this.log.log(
          'Login renew in ' + Math.round((this.renewAfter - timestamp) / 6) / 10 + ' Min',
        );
      }
      this.logTimestamp = timestamp + 60;
    }

    if (decodedToken.exp !== null) {
      if (!this.expiredLogin) {
        this.expiredLogin = this.jwtHelper.isTokenExpired(token);
        if (this.expiredLogin) {
          this.log.warn('Token expired', { decodedToken });
        }
      } else {
        this.log.warn('Token already expired');
      }

      if (this.tokenRenewal && loggedIn && this.renewAfter < timestamp) {
        this.renewToken();
      }
      this.log.log('AuthService.isLoggedIn() return ', { loggedIn });
      return loggedIn;
    }

    return false;
  }

  getToken(): string | null {
    return this._token;
  }

  isSecuredByLogin(): boolean {
    return true;
  }
}
