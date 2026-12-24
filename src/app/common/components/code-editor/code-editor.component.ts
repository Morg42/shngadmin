import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostBinding,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewEncapsulation,
  inject,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CompletionContext,
  CompletionResult,
  autocompletion,
  closeBrackets,
  completionStatus,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentLess, insertTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import {
  bracketMatching,
  defaultHighlightStyle,
  foldCode,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  unfoldAll,
} from '@codemirror/language';
import { openSearchPanel, searchKeymap } from '@codemirror/search';
import {
  Compartment,
  EditorSelection,
  EditorState,
  Extension,
  Transaction,
} from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  EditorView,
  KeyBinding,
  ViewUpdate,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  showDialog,
} from '@codemirror/view';
import { ThemeService } from '../../services/theme.service';
import { logHighlighting } from './log-highlighting';

export type CmLanguage = 'python' | 'yaml' | 'javascript' | 'xml' | 'log' | 'text';
export type CmCompletionSource = (
  context: CompletionContext,
) => CompletionResult | null | Promise<CompletionResult | null>;

@Component({
  selector: 'app-code-editor',
  template: `<div #host class="cm-host"></div>`,
  styles: [
    `
      .cm-fullscreen {
        position: fixed !important;
        top: 0;
        left: 0;
        width: 100vw !important;
        height: 100dvh !important;
        z-index: 9999;
        background: Canvas;
      }
      .cm-host {
        height: 100%;
        width: 100%;
      }
      .cm-host .cm-editor {
        height: 100%;
      }
    `,
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeEditorComponent implements OnInit, AfterViewInit, OnChanges, OnDestroy {
  private readonly el = inject(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly themeService = inject(ThemeService);

  private readonly hostRef = viewChild.required<ElementRef<HTMLDivElement>>('host');

  readonly language = input<CmLanguage>('text');
  readonly readOnly = input(false);
  readonly lineNums = input(true);
  readonly lineWrapping = input(false);
  readonly foldable = input(false);
  readonly firstLineNumber = input(1);
  readonly value = model('');

  /** Extra keybindings specific to the hosting component. */
  readonly extraKeybindings = input<KeyBinding[]>([]);

  /** Emits the new fullscreen state whenever it changes (toggle or ESC exit). */
  readonly fullscreenChange = output<boolean>();

  /** Optional CM6 completion source for autocomplete (logics-edit). */
  readonly completionSource = input<CmCompletionSource>();

  /** If set, typed text matching this regex is blocked (watch-items editor). */
  readonly allowedCharsPattern = input<RegExp>();

  @HostBinding('style.display') readonly hostDisplay = 'block';

  @HostBinding('class.cm-fullscreen')
  protected _fullscreen = false;

  private _lineWrapping!: boolean;

  private readOnlyComp = new Compartment();
  private lineNumComp = new Compartment();
  private lineWrapComp = new Compartment();
  private completionComp = new Compartment();
  private themeComp = new Compartment();

  private _view?: EditorView;

  /** Close handle for an open goto-line dialog, so a second trigger toggles
   *  it shut instead of stacking a duplicate - @codemirror/search's own
   *  gotoLine command has no such guard, it just opens another every call. */
  private _gotoLineClose?: ReturnType<typeof showDialog>['close'];

  get view(): EditorView | undefined {
    return this._view;
  }

  ngOnInit() {
    this._lineWrapping = this.lineWrapping();
  }

  // Capture-phase document listener so Escape exits fullscreen regardless of
  // which element has focus, but yields to CM6 when its own panels are open.
  // Also acts as CSS-only fallback when native fullscreen is unavailable.
  private readonly _onDocKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this._fullscreen) return;
    const host = this.hostRef().nativeElement as HTMLElement;
    const cmPanelOpen = host.querySelector('.cm-search, .cm-dialog') !== null;
    if (!cmPanelOpen) {
      this.zone.run(() => this.exitFullscreen());
    }
  };

  // Sync CSS state when the user exits native fullscreen externally (Esc / F11 /
  // browser button) — fullscreenchange fires after the transition completes.
  private readonly _onFullscreenChange = () => {
    if (!document.fullscreenElement && this._fullscreen) {
      this.zone.run(() => this.exitFullscreen());
    }
  };

  ngAfterViewInit() {
    this._view = new EditorView({
      state: this._buildState(this.value()),
      parent: this.hostRef().nativeElement,
    });
    document.addEventListener('keydown', this._onDocKeydown, true);
    document.addEventListener('fullscreenchange', this._onFullscreenChange);

    this.themeService.darkMode$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this._view?.dispatch({
        effects: this.themeComp.reconfigure(this._themeExtension()),
      });
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!this._view) return;

    if (changes['value'] && !changes['value'].firstChange) {
      const current = this._view.state.doc.toString();
      const value = this.value();
      if (current !== value) {
        this._view.dispatch({
          changes: { from: 0, to: current.length, insert: value ?? '' },
        });
      }
    }
    if (changes['readOnly'] && !changes['readOnly'].firstChange) {
      this._view.dispatch({
        effects: this.readOnlyComp.reconfigure(this._readOnlyExtension()),
      });
    }
    if (changes['lineNums'] && !changes['lineNums'].firstChange) {
      this._view.dispatch({
        effects: this.lineNumComp.reconfigure(this._lineNumsExtension()),
      });
    }
    if (changes['firstLineNumber'] && !changes['firstLineNumber'].firstChange) {
      this._view.dispatch({
        effects: this.lineNumComp.reconfigure(this._lineNumsExtension()),
      });
    }
    if (changes['completionSource'] && !changes['completionSource'].firstChange) {
      this._view.dispatch({
        effects: this.completionComp.reconfigure(this._completionExtension()),
      });
    }
  }

  ngOnDestroy() {
    document.removeEventListener('keydown', this._onDocKeydown, true);
    document.removeEventListener('fullscreenchange', this._onFullscreenChange);
    this._view?.destroy();
  }

  // ---------------------------------------------------------------------------
  // Public API called by host components
  // ---------------------------------------------------------------------------

  toggleFullscreen() {
    this._fullscreen = !this._fullscreen;
    const host = this.el.nativeElement as HTMLElement;
    if (this._fullscreen) {
      host.classList.add('cm-fullscreen');
      this._view?.focus();
      document.documentElement.requestFullscreen().catch(() => {
        // Native fullscreen unavailable (e.g. iframe, security policy) — CSS overlay is sufficient
      });
    } else {
      host.classList.remove('cm-fullscreen');
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    this.fullscreenChange.emit(this._fullscreen);
  }

  exitFullscreen() {
    if (this._fullscreen) {
      this._fullscreen = false;
      (this.el.nativeElement as HTMLElement).classList.remove('cm-fullscreen');
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      this.fullscreenChange.emit(false);
    }
  }

  toggleLineWrapping() {
    this._lineWrapping = !this._lineWrapping;
    this._view?.dispatch({
      effects: this.lineWrapComp.reconfigure(this._lineWrapping ? EditorView.lineWrapping : []),
    });
  }

  scrollToEnd() {
    requestAnimationFrame(() => {
      const scroller = this.hostRef().nativeElement.querySelector(
        '.cm-scroller',
      ) as HTMLElement | null;
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      }
    });
  }

  openSearch() {
    if (this._view) {
      this._view.focus();
      openSearchPanel(this._view);
    }
  }

  /**
   * Opens the "go to line" dialog, or closes it if already open. Reimplements
   * @codemirror/search's `gotoLine` command (same input parsing: line number,
   * +/- relative offset, %  percentage, :column) via the public `showDialog`
   * API instead of calling that command directly, because `showDialog` allows
   * any number of simultaneous dialogs and `gotoLine` never guards against
   * opening a second one - each click stacks another input row rather than
   * toggling the existing one shut.
   */
  triggerGotoLine() {
    if (!this._view) return;
    if (this._gotoLineClose) {
      this._view.dispatch({ effects: this._gotoLineClose });
      this._gotoLineClose = undefined;
      return;
    }
    this._view.focus();
    const view = this._view;
    const state = view.state;
    const line = String(state.doc.lineAt(state.selection.main.head).number);
    const { close, result } = showDialog(view, {
      label: state.phrase('Go to line'),
      input: { type: 'text', name: 'line', value: line },
      focus: true,
      submitLabel: state.phrase('go'),
    });
    this._gotoLineClose = close;
    result.then((form) => {
      this._gotoLineClose = undefined;
      const lineInput = form?.elements.namedItem('line') as HTMLInputElement | null;
      const match = lineInput ? /^([+-])?(\d+)?(:\d+)?(%)?$/.exec(lineInput.value) : null;
      if (!match) {
        view.dispatch({ effects: close });
        return;
      }
      const startLine = state.doc.lineAt(state.selection.main.head);
      const [, sign, ln, cl, percent] = match;
      const col = cl ? +cl.slice(1) : 0;
      let target = ln ? +ln : startLine.number;
      if (ln && percent) {
        let pc = target / 100;
        if (sign) pc = pc * (sign === '-' ? -1 : 1) + startLine.number / state.doc.lines;
        target = Math.round(state.doc.lines * pc);
      } else if (ln && sign) {
        target = target * (sign === '-' ? -1 : 1) + startLine.number;
      }
      const docLine = state.doc.line(Math.max(1, Math.min(state.doc.lines, target)));
      const selection = EditorSelection.cursor(
        docLine.from + Math.max(0, Math.min(col, docLine.length)),
      );
      view.dispatch({
        effects: [close, EditorView.scrollIntoView(selection.from, { y: 'center' })],
        selection,
      });
    });
  }

  foldAtCursor() {
    if (this._view) foldCode(this._view);
  }

  unfoldAllCode() {
    if (this._view) unfoldAll(this._view);
  }

  /** Check whether the CM6 autocomplete dropdown is currently open. */
  get completionActive(): boolean {
    return this._view ? completionStatus(this._view.state) !== null : false;
  }

  // ---------------------------------------------------------------------------
  // State construction helpers
  // ---------------------------------------------------------------------------

  private _lineNumsExtension(): Extension {
    if (!this.lineNums()) return [];
    const offset = this.firstLineNumber() - 1;
    return offset > 0 ? lineNumbers({ formatNumber: (n) => String(n + offset) }) : lineNumbers();
  }

  /** Read-only text is no input field, so touch devices open no keyboard; it
   *  stays focusable for the key bindings (search, fullscreen, copy). */
  private _readOnlyExtension(): Extension {
    if (!this.readOnly()) return [];
    return [
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.contentAttributes.of({ tabindex: '0' }),
    ];
  }

  private _completionExtension(): Extension {
    const completionSource = this.completionSource();
    if (!completionSource) return autocompletion();
    return autocompletion({ override: [completionSource] });
  }

  /** oneDark bundles its own colour theme + syntax highlighting; the default
   * highlighting is only correct against a light background, so the two are
   * swapped as a pair rather than layered. */
  private _themeExtension(): Extension {
    return this.themeService.darkMode
      ? oneDark
      : syntaxHighlighting(defaultHighlightStyle, { fallback: true });
  }

  private _buildState(doc: string): EditorState {
    const self = this;
    const language = this.language();
    const useSpacesForTab = language === 'yaml' || language === 'python';

    // Pre-process loaded content: replace any existing tabs with 4 spaces
    if (useSpacesForTab) {
      doc = doc.replaceAll('\t', '    ');
    }

    const builtinKeys: KeyBinding[] = [
      {
        key: 'F11',
        run: () => {
          self.toggleFullscreen();
          return true;
        },
      },
      {
        key: 'Escape',
        run: () => {
          self.exitFullscreen();
          return false;
        },
      },
      {
        key: 'Ctrl-q',
        run: (view) => {
          foldCode(view);
          return true;
        },
      },
      {
        key: 'Shift-Ctrl-q',
        run: (view) => {
          unfoldAll(view);
          return true;
        },
      },
      {
        key: 'Ctrl-l',
        run: () => {
          self.toggleLineWrapping();
          return true;
        },
      },
      {
        key: 'Tab',
        run: useSpacesForTab
          ? (view) => {
              view.dispatch(
                view.state.changeByRange((range) => ({
                  changes: { from: range.from, to: range.to, insert: '    ' },
                  range: EditorSelection.cursor(range.from + 4),
                })),
              );
              return true;
            }
          : insertTab,
        shift: indentLess,
      },
      { key: 'Shift-Tab', run: indentLess },
    ];

    const extensions: Extension[] = [
      EditorView.theme({ '.cm-scroller': { overflow: 'auto' } }),
      this.readOnlyComp.of(this._readOnlyExtension()),
      this.lineNumComp.of(this._lineNumsExtension()),
      this.lineWrapComp.of(this._lineWrapping ? EditorView.lineWrapping : []),
      this.completionComp.of(this._completionExtension()),
      this._languageExtension(),
      this.themeComp.of(this._themeExtension()),
      history(),
      drawSelection(),
      highlightSpecialChars(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      this.foldable() ? foldGutter() : [],
      keymap.of([
        ...this.extraKeybindings(),
        ...builtinKeys,
        ...defaultKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...searchKeymap,
      ]),
      EditorView.updateListener.of((update: ViewUpdate) => {
        if (update.docChanged) {
          self.value.set(update.state.doc.toString());
        }
      }),
    ];

    const allowedCharsPattern = this.allowedCharsPattern();
    if (allowedCharsPattern) {
      const pattern = allowedCharsPattern;
      extensions.push(
        EditorState.transactionFilter.of((tr: Transaction) => {
          if (!tr.docChanged) return tr;
          let allowed = true;
          tr.changes.iterChanges((_from, _to, _fromB, _toB, inserted) => {
            const text = inserted.toString().replace(/\n/g, '');
            if (text.length > 0 && !pattern.test(text)) {
              allowed = false;
            }
          });
          return allowed ? tr : [];
        }),
      );
    }

    if (useSpacesForTab) {
      extensions.push(
        EditorState.transactionFilter.of((tr: Transaction) => {
          if (!tr.docChanged) return tr;
          let hasTab = false;
          tr.changes.iterChanges((_a, _b, _c, _d, inserted) => {
            if (inserted.toString().includes('\t')) hasTab = true;
          });
          if (!hasTab) return tr;
          const specs: { from: number; to: number; insert: string }[] = [];
          tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
            specs.push({ from, to, insert: inserted.toString().replaceAll('\t', '    ') });
          });
          return { changes: specs, scrollIntoView: tr.scrollIntoView };
        }),
      );
    }

    return EditorState.create({ doc, extensions });
  }

  private _languageExtension(): Extension {
    switch (this.language()) {
      case 'python':
        return python();
      case 'yaml':
        return yaml();
      case 'javascript':
        return javascript();
      case 'xml':
        return xml();
      case 'log':
        return logHighlighting();
      default:
        return [];
    }
  }
}
