import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MenuItem, MessageService, PrimeTemplate, SelectItem } from 'primeng/api';

import { NgStyle } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Bind } from 'primeng/bind';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { CodeEditorComponent } from '../../common/components/code-editor/code-editor.component';
import { FileEditorLayoutComponent } from '../../common/components/file-editor-layout/file-editor-layout.component';
import { DialogKeysDirective } from '../../common/directives/dialog-keys.directive';
import { FilesApiService } from '../../common/services/files-api.service';
import { FunctionsApiService } from '../../common/services/functions-api.service';
import { LogService } from '../../common/services/log.service';
import { ServicesApiService } from '../../common/services/services-api.service';
import { injectTranslate } from '../../common/utils/translate.utils';

@Component({
  selector: 'app-function-configuration',
  templateUrl: './function-configuration.component.html',
  styleUrls: ['./function-configuration.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Bind,
    ButtonDirective,
    FormsModule,
    CodeEditorComponent,
    Dialog,
    DialogKeysDirective,
    PrimeTemplate,
    InputText,
    NgStyle,
    TranslatePipe,
    FileEditorLayoutComponent,
  ],
})
export class FunctionConfigurationComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private translate = inject(TranslateService);
  private fileService = inject(FilesApiService);
  private functionApiService = inject(FunctionsApiService);
  private dataService = inject(ServicesApiService);
  private titleService = inject(Title);
  private readonly log = inject(LogService);
  private readonly messageService = inject(MessageService);

  // -----------------------------------------------------
  //  Vars for the YAML syntax checker
  //
  readonly codeEditor = viewChild<CodeEditorComponent>('codeeditor');

  readonly filelist = signal<string[]>([]);
  readonly functionFiles = signal<SelectItem<string>[]>([]);
  selectedFunctionfile!: SelectItem<string>;

  readonly reloadButtonDisabled = signal(false);
  readonly reloadAllButtonDisabled = signal(false);

  readonly myEditFilename = signal('');
  readonly myTextarea = signal('');
  readonly myTextareaOrig = signal('');

  readonly cmReadOnly = signal(true);

  editorHelp_display = false;

  private readonly translateKey = injectTranslate();
  /** Actions on the open file besides those of every file editor. */
  protected readonly fileActions = computed<MenuItem[]>(() => [
    {
      label: this.translateKey()('BUTTON.RELOAD_FUNCTION'),
      icon: 'fa fa-sync',
      disabled: this.myEditFilename() === '' || this.reloadButtonDisabled(),
      command: () => this.reloadFunction(this.myEditFilename()),
    },
  ]);
  /** Actions on all files besides creating one. */
  protected readonly pageActions = computed<MenuItem[]>(() => [
    {
      label: this.translateKey()('BUTTON.RELOAD_FUNCTIONS'),
      icon: 'fa fa-sync',
      disabled: this.reloadAllButtonDisabled(),
      command: () => this.reloadFunctions(),
    },
  ]);

  error_display = false;
  myTextOutput = '';
  newconfig_display = false;
  newFilename = '';
  add_enabled = false;
  fileExists = false;

  confirmdelete_display: boolean = false;
  delete_param!: {};

  public setTitle(newTitle: string) {
    this.titleService.setTitle(newTitle);
  }

  ngOnInit() {
    // this.log.log('LoggingConfigurationComponent.ngOnInit');

    this.setTitle(this.translate.instant('MENU.FUNCTION_CONFIGURATION'));

    this.getFunctionFile('');
    this.loadFileList();
  }

  private loadFileList() {
    this.fileService
      .getfileList('functions')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const files = <string[]>response;
        this.filelist.set(files);
        this.functionFiles.set(files.map((f) => <SelectItem>{ label: f, value: f }));
      });
  }

  newConfig() {
    this.newFilename = '';
    this.newconfig_display = true;
  }

  deleteConfig() {
    this.delete_param = { config: this.myEditFilename() };
    this.confirmdelete_display = true;
  }

  DeleteConfigConfirm() {
    // this.log.log('FunctionConfigurationComponent.DeleteConfigConfirm:');

    // close confirm dialog
    this.confirmdelete_display = false;

    // delete on backend server
    this.fileService
      .deleteFile('functions', this.myEditFilename())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: unknown) => {
        if (response) {
          // close configuration dialog
          this.confirmdelete_display = false;
          this.log.log('FunctionConfigurationComponent.DeleteConfigConfirm(): call ngOnInit()');
          this.ngOnInit();
          //            this.restart_core_button = true;
        }
      });

    return true;
  }

  checkInput() {
    this.fileExists = false;
    this.add_enabled = false;
    if (this.newFilename.length > 0) {
      this.add_enabled = true;
      for (const fname of this.filelist()) {
        const fn = fname.slice(0, -3); // '.py' = 3 chars
        if (this.newFilename === fn) {
          this.add_enabled = false;
          this.fileExists = true;
        }
      }
    }
  }

  addFile() {
    this.newconfig_display = false;

    // prefill file with template
    this.fileService
      .readFile('functions', 'uf.tpl')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        let text = response;
        if (text === '' || text.startsWith('{"result": "error"')) {
          text =
            '# Userfunctions - file: ' +
            this.newFilename +
            ".py   (template file 'uf.tpl' not found)\n";
        }

        this.myTextarea.set(text);
        this.myTextareaOrig.set(text);
        this.myEditFilename.set(this.newFilename);
        this.cmReadOnly.set(false);

        // create new file via POST (backend refuses to overwrite existing files)
        this.fileService
          .createFile('functions', this.myEditFilename(), this.myTextarea())
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.myTextareaOrig.set(this.myTextarea());
              this.loadFileList();
            },
            error: (err) => {
              if (err?.status === 409) {
                this.messageService.add({
                  severity: 'warn',
                  summary: this.translate.instant('COMMON.FILE_EXISTS_TITLE'),
                  detail: this.translate.instant('COMMON.FILE_EXISTS_HINT', {
                    filename: this.myEditFilename(),
                  }),
                  life: 5000,
                });
              }
              this.myEditFilename.set('');
              this.myTextarea.set('');
              this.cmReadOnly.set(true);
            },
          });
      });
  }

  functionFileSelected() {
    let filename = this.selectedFunctionfile.value;
    if (filename.toLowerCase().endsWith('.py')) {
      filename = filename.slice(0, -3);
      // this.log.log('functionFileSelected()' , {filename});
      this.getFunctionFile(filename);
    } else {
      this.myEditFilename.set('');
      this.cmReadOnly.set(true);
      this.myTextarea.set(this.translate.instant('FUNCTION_CONFIG.FILETYPE_UNSUPPORTED'));
    }
  }

  getFunctionFile(filename: string) {
    this.myEditFilename.set('');
    this.myTextarea.set('');
    this.cmReadOnly.set(true);
    if (filename === '') {
      return;
    }

    this.fileService
      .readFile('functions', filename)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.myTextarea.set(response);
        this.myTextareaOrig.set(response);
        if (response === '') {
          if (!filename.endsWith('.tpl')) {
            this.myTextarea.set(
              filename + ': ' + this.translate.instant('FUNCTION_CONFIG.FILE_NOT_FOUND'),
            );
          }
        } else {
          this.myEditFilename.set(filename);
          this.cmReadOnly.set(false);
        }
      });
  }

  saveConfig() {
    this.log.log('FunctionConfigurationComponent.saveConfig');

    this.myTextOutput = this.myTextarea();
    if (this.myTextOutput.startsWith('ERROR:')) {
      this.error_display = true;
    } else {
      this.fileService
        .saveFile('functions', this.myEditFilename(), this.myTextarea())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.myTextareaOrig.set(this.myTextarea());
        });
    }
  }

  reloadFunction(name: string) {
    // this.log.log('reloadPlugin', {pluginConfigName});

    this.log.log('reloadFunctions:', name);
    this.reloadButtonDisabled.set(true);
    this.functionApiService
      .reloadFunction(name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.log.log('reloadFunction', '\nresponse', { response });
        setTimeout(() => {
          this.reloadButtonDisabled.set(false);
        }, 200);
      });
  }

  reloadFunctions() {
    // this.log.log('reloadPlugin', {pluginConfigName});

    this.log.log('reloadFunctions: all');
    this.reloadAllButtonDisabled.set(true);
    this.functionApiService
      .reloadFunctions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.log.log('reloadFunctions', '\nresponse', { response });
        setTimeout(() => {
          this.reloadAllButtonDisabled.set(false);
        }, 200);
      });
  }
}
