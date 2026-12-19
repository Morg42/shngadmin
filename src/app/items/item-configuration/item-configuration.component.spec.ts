import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Toast } from 'primeng/toast';
import { of, throwError } from 'rxjs';
import fixtureFileList from '../../../testing/fixtures/api/files/items/default.json';
import {
  createMockAppConfigService,
  createMockAuthService,
  translateTestingModule,
} from '../../../testing/test-helpers';
import { FileEditorLayoutComponent } from '../../common/components/file-editor-layout/file-editor-layout.component';
import { AppConfigService } from '../../common/services/app-config.service';
import { AuthService } from '../../common/services/auth.service';
import { FilesApiService } from '../../common/services/files-api.service';
import { ItemsApiService } from '../../common/services/items-api.service';
import { ServicesApiService } from '../../common/services/services-api.service';
import { ItemSyncDialogComponent } from '../item-sync-dialog/item-sync-dialog.component';
import { ItemConfigurationComponent } from './item-configuration.component';

describe('ItemConfigurationComponent', () => {
  let component: ItemConfigurationComponent;
  let fixture: ComponentFixture<ItemConfigurationComponent>;

  const mockFilesApi = {
    getfileList: () => of(fixtureFileList),
    readFile: () => of(''),
    saveFile: () => of(true),
    deleteFile: () => of(true),
  };

  const mockServicesApi = {
    CheckYamlText: () => of('OK'),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ItemConfigurationComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FilesApiService, useValue: mockFilesApi },
        { provide: ServicesApiService, useValue: mockServicesApi },
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        MessageService,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ItemConfigurationComponent, {
        set: { imports: [TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ItemConfigurationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should populate filelist from fixture', () => {
    expect(component.filelist().length).toBe(fixtureFileList.length);
  });

  it('should populate itemFiles SelectItem list with fixture entries', () => {
    expect(component.itemFiles().length).toBe(fixtureFileList.length);
  });

  it('should set first itemFile label to first fixture filename', () => {
    expect(component.itemFiles()[0].label).toBe(fixtureFileList[0]);
  });

  it('should set first itemFile value to first fixture filename', () => {
    expect(component.itemFiles()[0].value).toBe(fixtureFileList[0]);
  });
});

describe('ItemConfigurationComponent with a file query param', () => {
  let component: ItemConfigurationComponent;
  let fixture: ComponentFixture<ItemConfigurationComponent>;

  const requestedFilename = 'test_mqtt';
  const fileContents = '# test_mqtt.yaml\n';

  const mockFilesApi = {
    getfileList: () => of(fixtureFileList),
    readFile: () => of(fileContents),
    saveFile: () => of(true),
    deleteFile: () => of(true),
  };

  const mockServicesApi = {
    CheckYamlText: () => of('OK'),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ItemConfigurationComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FilesApiService, useValue: mockFilesApi },
        { provide: ServicesApiService, useValue: mockServicesApi },
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => (key === 'file' ? requestedFilename : null),
              },
            },
          },
        },
        MessageService,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ItemConfigurationComponent, {
        set: { imports: [TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ItemConfigurationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads the requested file into the editor', () => {
    expect(component.myEditFilename()).toBe(requestedFilename);
    expect(component.myTextarea()).toBe(fileContents);
    expect(component.cmReadOnly()).toBe(false);
  });

  it('preselects the requested file in the file listbox', () => {
    expect(component.selectedItemfile.value).toBe(requestedFilename + '.yaml');
  });
});

describe('ItemConfigurationComponent item sync', () => {
  let component: ItemConfigurationComponent;
  let fixture: ComponentFixture<ItemConfigurationComponent>;
  let messageService: MessageService;
  let mockFilesApi: {
    getfileList: jest.Mock;
    readFile: jest.Mock;
    saveFile: jest.Mock;
    createFile: jest.Mock;
  };
  let mockItemsApi: { getItemSyncPlan: jest.Mock };

  beforeEach(async () => {
    mockFilesApi = {
      getfileList: jest.fn().mockReturnValue(of(fixtureFileList)),
      readFile: jest.fn().mockReturnValue(of('')),
      saveFile: jest.fn().mockReturnValue(of(true)),
      createFile: jest.fn().mockReturnValue(of(true)),
    };
    mockItemsApi = {
      getItemSyncPlan: jest
        .fn()
        .mockReturnValue(of({ digest: 'd', errors: [], new: [], changed: [], removed: [] })),
    };

    await TestBed.configureTestingModule({
      imports: [ItemConfigurationComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FilesApiService, useValue: mockFilesApi },
        { provide: ServicesApiService, useValue: { CheckYamlText: () => of('OK') } },
        { provide: ItemsApiService, useValue: mockItemsApi },
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        MessageService,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ItemConfigurationComponent, {
        set: {
          imports: [TranslatePipe, FileEditorLayoutComponent, ItemSyncDialogComponent, Toast],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    messageService = TestBed.inject(MessageService);
    fixture = TestBed.createComponent(ItemConfigurationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.innerHTML = '';
  });

  function syncDialog(): ItemSyncDialogComponent {
    return fixture.debugElement.query(By.directive(ItemSyncDialogComponent)).componentInstance;
  }

  function syncToastCalls(addSpy: jest.SpyInstance) {
    return addSpy.mock.calls.filter(([message]) => message.key === component.syncToastKey);
  }

  it('the toolbar button opens the sync dialog, which loads its plan', () => {
    const button = fixture.nativeElement.querySelector('#btn-item-sync') as HTMLButtonElement;
    button.click();
    expect(syncDialog().visible()).toBe(true);
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(1);
  });

  it('saving an items file offers the sync in a toast and applies nothing', () => {
    const add = jest.spyOn(messageService, 'add');
    component.myEditFilename.set('test_mqtt');
    component.myTextarea.set('a:\n  type: num\n');

    component.saveConfig();

    expect(mockFilesApi.saveFile).toHaveBeenCalledWith('items', 'test_mqtt', 'a:\n  type: num\n');
    expect(syncToastCalls(add)).toHaveLength(1);
    expect(mockItemsApi.getItemSyncPlan).not.toHaveBeenCalled();
    expect(syncDialog().visible()).toBe(false);
  });

  it('creating an items file offers the sync in a toast', () => {
    const add = jest.spyOn(messageService, 'add');
    component.newFilename = 'brand_new';

    component.addFile();

    expect(mockFilesApi.createFile).toHaveBeenCalledWith(
      'items',
      'brand_new',
      '# brand_new.yaml\n',
    );
    expect(syncToastCalls(add)).toHaveLength(1);
  });

  it('a failed save or create shows no sync toast', () => {
    const add = jest.spyOn(messageService, 'add');
    mockFilesApi.saveFile.mockReturnValue(throwError(() => new Error('disk full')));
    mockFilesApi.createFile.mockReturnValue(throwError(() => ({ status: 500 })));
    component.myEditFilename.set('test_mqtt');
    component.myTextarea.set('a: 1\n');
    component.newFilename = 'brand_new';

    component.addFile();
    component.myEditFilename.set('test_mqtt');
    component.saveConfig();

    expect(syncToastCalls(add)).toHaveLength(0);
  });

  it('the toast action opens the sync dialog and closes the toast', () => {
    const clear = jest.spyOn(messageService, 'clear');
    messageService.add({
      key: component.syncToastKey,
      severity: 'info',
      summary: 's',
      detail: 'd',
    });
    fixture.detectChanges();

    const action = document.querySelector('.item-sync-toast-action') as HTMLButtonElement;
    expect(action).not.toBeNull();
    action.click();

    expect(clear).toHaveBeenCalledWith(component.syncToastKey);
    expect(syncDialog().visible()).toBe(true);
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(1);
  });
});
