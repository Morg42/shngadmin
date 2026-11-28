import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { DialogKeysDirective } from './dialog-keys.directive';

@Component({
  imports: [Button, Dialog, DialogKeysDirective],
  template: `
    <p-dialog
      [(visible)]="formVisible"
      [closable]="false"
      (dialogSubmit)="submitted = submitted + 1"
    >
      <input id="first" type="text" />
      <input id="disabled" type="text" disabled />
      <input id="readonly" type="text" readonly />
      <input id="check" type="checkbox" />
      <input id="combo" type="text" [attr.aria-expanded]="comboExpanded" />
      <textarea id="area"></textarea>
      <input id="last" type="password" />
      <ng-template #footer>
        <button id="ok" type="button">OK</button>
      </ng-template>
    </p-dialog>
    <p-dialog
      [(visible)]="confirmVisible"
      [closable]="false"
      [closeOnEscape]="confirmCloseOnEscape"
    >
      <span>Really?</span>
      <ng-template #footer>
        <p-button id="delete" label="Delete" />
        <button id="abort" type="button" data-dialog-focus>Abort</button>
      </ng-template>
    </p-dialog>
  `,
})
class HostComponent {
  readonly formVisible = signal(false);
  readonly confirmVisible = signal(false);
  confirmCloseOnEscape = true;
  comboExpanded: string | null = null;
  submitted = 0;
}

describe('DialogKeysDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  function press(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  async function show(which: 'formVisible' | 'confirmVisible') {
    host[which].set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  describe('Enter', () => {
    it('moves from a text field to the next enabled, editable text field', async () => {
      await show('formVisible');
      const first = byId<HTMLInputElement>('first');
      first.focus();

      const event = press(first, 'Enter');

      expect(document.activeElement).toBe(byId('combo'));
      expect(event.defaultPrevented).toBe(true);
      expect(host.submitted).toBe(0);
    });

    it('submits from the last text field', async () => {
      await show('formVisible');

      press(byId('last'), 'Enter');

      expect(host.submitted).toBe(1);
    });

    it('leaves Enter in a textarea alone', async () => {
      await show('formVisible');

      const event = press(byId('area'), 'Enter');

      expect(event.defaultPrevented).toBe(false);
      expect(host.submitted).toBe(0);
    });

    it('leaves Enter to a combobox whose list is open', async () => {
      host.comboExpanded = 'true';
      await show('formVisible');
      const combo = byId<HTMLInputElement>('combo');
      combo.focus();

      press(combo, 'Enter');

      expect(document.activeElement).toBe(combo);
    });

    it('ignores Enter with a modifier key', async () => {
      await show('formVisible');

      press(byId('last'), 'Enter', { ctrlKey: true });

      expect(host.submitted).toBe(0);
    });
  });

  describe('Escape', () => {
    it('closes a non-closable dialog wherever the focus is', async () => {
      await show('formVisible');

      press(byId('ok'), 'Escape');

      expect(host.formVisible()).toBe(false);
    });

    it('closes only the topmost dialog', async () => {
      await show('formVisible');
      await show('confirmVisible');

      press(document.body, 'Escape');

      expect(host.confirmVisible()).toBe(false);
      expect(host.formVisible()).toBe(true);
    });

    it('keeps the dialog open when closeOnEscape is false', async () => {
      host.confirmCloseOnEscape = false;
      await show('confirmVisible');

      press(document.body, 'Escape');

      expect(host.confirmVisible()).toBe(true);
    });

    it('leaves Escape to a combobox whose list is open', async () => {
      host.comboExpanded = 'true';
      await show('formVisible');

      press(byId('combo'), 'Escape');

      expect(host.formVisible()).toBe(true);
    });
  });

  describe('focus on show', () => {
    it('focuses the [data-dialog-focus] element instead of the first focusable one', async () => {
      await show('confirmVisible');

      expect(document.activeElement).toBe(byId('abort'));
    });
  });
});

describe('DialogKeysDirective usage', () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
    });
  }

  it('is imported by every component that imports the PrimeNG Dialog', () => {
    const missing = sourceFiles(join(__dirname, '..', '..'))
      .filter((path) =>
        /import\s*\{[^}]*\bDialog\b[^}]*\}\s*from\s*'primeng\/dialog'/.test(
          readFileSync(path, 'utf8'),
        ),
      )
      .filter((path) => !readFileSync(path, 'utf8').includes('DialogKeysDirective'));

    expect(missing).toEqual([]);
  });
});
