import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import {
  createMockAppConfigService,
  createMockAuthService,
  translateTestingModule,
} from '../../../../testing/test-helpers';
import { ItemDetails } from '../../../common/models/item-details';
import { AppConfigService } from '../../../common/services/app-config.service';
import { AuthService } from '../../../common/services/auth.service';
import { ItemsApiService } from '../../../common/services/items-api.service';
import { ItemDetailComponent } from './item-detail.component';

describe('ItemDetailComponent', () => {
  let component: ItemDetailComponent;
  let fixture: ComponentFixture<ItemDetailComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ItemDetailComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        { provide: ItemsApiService, useValue: { changeItemValue: () => of({}) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ItemDetailComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('details', {} as ItemDetails);
    fixture.detectChanges();
  });

  it('updateValue() shows the backend message when the item rejects the value', () => {
    const rejection = new HttpErrorResponse({
      status: 422,
      error: { error: 'Item a.b: value "abc" does not match type list.' },
    });
    TestBed.inject(ItemsApiService).changeItemValue = jest
      .fn()
      .mockReturnValue(throwError(() => rejection));

    component.updateValue('a.b', { value: 'abc' }, 'list', 'old');

    expect(component.showItemAlert).toBe(true);
    expect(component.alertText).toBe('Item a.b: value "abc" does not match type list.');
    expect(component.enteredValue.value).toBe('abc');
  });

  it('updateValue() shows no alert when the value is accepted', () => {
    component.updateValue('a.b', { value: 'x' }, 'str', 'old');

    expect(component.showItemAlert).toBe(false);
  });

  describe('item details: description and remark', () => {
    const showDetails = (details: Partial<ItemDetails>): string => {
      fixture.componentRef.setInput('details', {
        path: 'a.b',
        name: 'b',
        type: 'num',
        config: {},
        editable_config: {},
        logics: [],
        ...details,
      } as ItemDetails);
      fixture.componentRef.setInput('loaded', true);
      fixture.detectChanges();
      return (
        (fixture.nativeElement as HTMLElement).querySelector('.item-details-table')?.textContent ??
        ''
      );
    };

    it('shows the remark if set', () => {
      expect(showDetails({ remark: 'check battery' })).toContain('check battery');
    });

    it('shows the description if set', () => {
      expect(showDetails({ description: 'Kitchen window' })).toContain('Kitchen window');
    });

    it('shows no remark row if the remark is empty or missing', () => {
      const withEmpty = showDetails({ remark: '' });
      const withMissing = showDetails({});

      expect(withEmpty).not.toContain('ITEMS.REMARK');
      expect(withMissing).not.toContain('ITEMS.REMARK');
    });
  });

  describe('item details: value editor', () => {
    const valueEditor = (type: string): HTMLTextAreaElement | null => {
      fixture.componentRef.setInput('details', {
        path: 'a.b',
        name: 'b',
        type,
        value: "{'a': 1}",
        config: {},
        editable_config: {},
        logics: [],
      } as unknown as ItemDetails);
      fixture.componentRef.setInput('loaded', true);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('textarea#item_value');
    };

    it.each(['str', 'list', 'dict', 'foo'])('offers a text editor for %s items', (type) => {
      expect(valueEditor(type)).not.toBeNull();
    });

    it('keeps the value of other types read-only', () => {
      expect(valueEditor('timestamp')).toBeNull();
    });
  });
});
