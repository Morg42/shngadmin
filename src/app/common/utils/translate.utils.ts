import { DestroyRef, inject, Signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs/operators';

/** Translates a key into the current language. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

/**
 * Translation function for computed signals: a new function after every change
 * of the language, so that texts built with it are built again. Needs an
 * injection context.
 */
export function injectTranslate(): Signal<Translate> {
  const translate = inject(TranslateService);
  return toSignal(
    translate.onLangChange.pipe(
      startWith(undefined),
      map((): Translate => (key, params) => translate.instant(key, params) as string),
    ),
    { requireSync: true },
  );
}

/** Re-runs `rebuild` once the new language's translation file has finished
 *  loading. translate.use() is async, so anything built eagerly from
 *  translate.instant() (e.g. a signal populated at construction) can't be
 *  trusted to reflect a language switch until onLangChange fires - call
 *  this alongside the initial build to keep it in sync. Unsubscribes with
 *  the calling component/service via destroyRef. */
export function rebuildOnLangChange(
  translate: TranslateService,
  destroyRef: DestroyRef,
  rebuild: () => void,
): void {
  translate.onLangChange.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => rebuild());
}
