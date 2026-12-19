import { locatePage, NAVIGATION } from './navigation';

describe('locatePage', () => {
  it('names a page without tabs by its menu entry', () => {
    expect(locatePage('/items/structs').title).toBe('MENU.ITEM_STRUCTS');
    expect(locatePage('/dashboard').title).toBe('MENU.DASHBOARD');
  });

  it('names a tab, and falls back to the first one', () => {
    expect(locatePage('/system/systemproperties?tab=pypi').title).toBe('SYSTEM.PYPI CHECK');
    expect(locatePage('/system/systemproperties').title).toBe('SYSTEM.SYSTEMINFO');
    expect(locatePage('/system/systemproperties?tab=unknown').tab?.id).toBe('info');
  });

  it('prefers the title of a tab over its caption', () => {
    expect(locatePage('/items?select=a.b').title).toBe('MENU.ITEM_TREE');
  });

  it('knows pages by their second path and with parameters', () => {
    expect(locatePage('/logs').page?.path).toBe('/logs/display');
    expect(locatePage('/logs/display/smarthome-warnings').page?.path).toBe('/logs/display');
  });

  it('names a sub-page by what it shows and leads to its parent', () => {
    expect(locatePage('/logics/edit/Wind%20Logic%7Cwind.py')).toEqual({
      title: 'Wind Logic',
      parent: '/logics/list',
    });
  });

  it('has no title for pages outside of the menu', () => {
    expect(locatePage('/login').title).toBe('');
  });

  it('gives every page its own path', () => {
    const paths = NAVIGATION.flatMap((s) => s.pages.map((p) => p.path));
    expect(new Set(paths).size).toBe(paths.length);
  });
});
