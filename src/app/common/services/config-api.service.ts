import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AppConfigService } from './app-config.service';
import { LogService } from './log.service';

/** Outcome of saving the configuration. */
export interface SaveResult {
  saved: boolean;
  /** Why the server or the request refused to save, if known. */
  reason?: string;
}

@Injectable({
  providedIn: 'root',
})
export class ConfigApiService {
  private http = inject(HttpClient);
  private appConfig = inject(AppConfigService);
  private readonly log = inject(LogService);

  getConfig() {
    // this.log.log('ConfigApiService.getConfig');

    const apiUrl = this.appConfig.apiUrl;
    let url = apiUrl + 'config/';
    return this.http.get(url).pipe(
      catchError((err: HttpErrorResponse) => {
        this.log.error(
          'ConfigApiService (getConfig): Could not read schedulers data' + ' - ' + err.error.error,
        );
        return of({});
      }),
    );
  }

  /**
   * Save all configuration sections.
   *
   * @param data configuration by section, in the shape the server expects
   * @returns the outcome; a refused or failed request is reported in it, not as an error
   */
  saveConfig(data: unknown): Observable<SaveResult> {
    // this.log.log('ConfigApiService.saveConfig');

    const apiUrl = this.appConfig.apiUrl;
    const url = apiUrl + 'config/core/';
    return this.http.put<{ result?: string; description?: string }>(url, JSON.stringify(data)).pipe(
      map((result): SaveResult => {
        if (result?.result === 'ok') {
          this.log.log('ConfigApiService.saveConfig', 'success', { result });
          return { saved: true };
        }
        this.log.warn('ConfigApiService.saveConfig', 'fail', { result });
        return { saved: false, reason: result?.description };
      }),
      catchError((err: HttpErrorResponse) => {
        this.log.error('ConfigApiService (saveConfig): Could not save', err);
        return of<SaveResult>({ saved: false, reason: err.error?.error });
      }),
    );
  }

  checkConfigEtc() {
    const url = this.appConfig.apiUrl + 'config/check_config_etc/';
    return this.http.get(url).pipe(
      catchError((err: HttpErrorResponse) => {
        this.log.error('ConfigApiService (checkConfigEtc): ' + err.message);
        return of({ result: 'error', description: err.message });
      }),
    );
  }

  enableConfigEtc() {
    const url = this.appConfig.apiUrl + 'config/enable_config_etc/';
    return this.http.put(url, '{}').pipe(
      catchError((err: HttpErrorResponse) => {
        this.log.error('ConfigApiService (enableConfigEtc): ' + err.message);
        return of({ result: 'error', description: err.message });
      }),
    );
  }
}
