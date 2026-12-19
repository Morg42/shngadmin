import {
  NavigationPage,
  NavigationSection,
  NavigationSubPage,
  PageTab,
} from './common/models/navigation';

/** Tabs of the pages, by page; shared by the menu and the tab bars. */
export const PAGE_TABS = {
  systemProperties: [
    { id: 'info', label: 'SYSTEM.SYSTEMINFO' },
    { id: 'charts', label: 'SYSTEM.CHARTS' },
    { id: 'pypi', label: 'SYSTEM.PYPI CHECK' },
    { id: 'disclosures', label: 'SYSTEM.DISCLOSURES' },
  ],
  systemConfig: [
    { id: 'common', label: 'SYSTEM.COMMON_SETTINGS', title: 'MENU.SYSTEM_CONFIGURATION' },
    { id: 'http', label: 'SYSTEM.HTTP_SETTINGS' },
    { id: 'websocket', label: 'SYSTEM.WEBSOCKET_SETTINGS' },
    { id: 'admin', label: 'SYSTEM.ADMIN_SETTINGS' },
    { id: 'mqtt', label: 'SYSTEM.MQTT_SETTINGS' },
  ],
  services: [
    { id: 'services', label: 'SERVICES.SERVICES' },
    { id: 'eval', label: 'SERVICES.EVAL CHECKER' },
    { id: 'yaml', label: 'SERVICES.YAML CHECKER' },
    { id: 'converter', label: 'SERVICES.CONF TO YAML' },
    { id: 'cache', label: 'SERVICES.CACHE_CHECKER' },
  ],
  items: [
    { id: 'tree', label: 'ITEMS.ITEMS', title: 'MENU.ITEM_TREE' },
    { id: 'monitored', label: 'ITEMS.MONITORED ITEMS' },
  ],
  logics: [
    { id: 'user', label: 'LOGICS.USERLOGICS' },
    { id: 'system', label: 'LOGICS.SYSTEMLOGICS' },
  ],
  schedulers: [
    { id: 'items', label: 'SCHEDULERS.ITEM SCHEDULERS' },
    { id: 'logics', label: 'SCHEDULERS.LOGIC SCHEDULERS' },
    { id: 'plugins', label: 'SCHEDULERS.PLUGIN SCHEDULERS' },
    { id: 'other', label: 'SCHEDULERS.OTHER SCHEDULERS' },
    { id: 'triggers', label: 'SCHEDULERS.TRIGGERS' },
  ],
  loggers: [
    { id: 'logics', label: 'LOGGERS.LOGICS' },
    { id: 'plugins', label: 'LOGGERS.PLUGINS' },
    { id: 'items', label: 'LOGGERS.ITEMS' },
    { id: 'advanced', label: 'LOGGERS.ADVANCED' },
    { id: 'custom', label: 'LOGGERS.CUSTOM' },
  ],
} as const satisfies Record<string, readonly PageTab[]>;

/** Menu of the application, in display order. */
export const NAVIGATION: readonly NavigationSection[] = [
  { path: '/dashboard', label: 'MENU.DASHBOARD', pages: [] },
  {
    path: '/system/systemproperties',
    label: 'MENU.SYSTEM',
    pages: [
      {
        path: '/system/systemproperties',
        label: 'MENU.SYSTEM_PROPERTIES',
        tabs: PAGE_TABS.systemProperties,
      },
      { path: '/system/config', label: 'MENU.SYSTEM_CONFIGURATION', tabs: PAGE_TABS.systemConfig },
    ],
  },
  {
    path: '/services',
    label: 'MENU.SERVICES',
    pages: [
      { path: '/services', label: 'MENU.SERVICES', tabs: PAGE_TABS.services },
      { path: '/services/functions', label: 'MENU.FUNCTION_CONFIGURATION' },
    ],
  },
  {
    path: '/items',
    label: 'MENU.ITEMS',
    pages: [
      { path: '/items', label: 'MENU.ITEM_TREE', tabs: PAGE_TABS.items },
      { path: '/items/config', label: 'MENU.ITEM_CONFIGURATION' },
      { path: '/items/structs', label: 'MENU.ITEM_STRUCTS' },
      { path: '/items/struct_config', label: 'MENU.ITEM_STRUCT_CONFIGURATION' },
    ],
  },
  {
    path: '/logics/list',
    label: 'MENU.LOGICS',
    pages: [
      { path: '/logics/list', label: 'MENU.LOGICS_LIST', tabs: PAGE_TABS.logics },
      { path: '/logics/groups', label: 'MENU.LOGICS_GROUPS' },
    ],
  },
  {
    path: '/plugins',
    label: 'MENU.PLUGINS',
    pages: [
      { path: '/plugins', label: 'MENU.PLUGINS_LIST' },
      { path: '/plugins/config', label: 'MENU.PLUGINS_CONFIGURATION' },
    ],
  },
  {
    path: '/scenes/list',
    label: 'MENU.SCENES',
    pages: [
      { path: '/scenes/list', label: 'MENU.SCENE_LIST' },
      { path: '/scenes/config', label: 'MENU.SCENE_CONFIGURATION' },
    ],
  },
  {
    path: '/schedulers',
    label: 'MENU.SCHEDULERS',
    pages: [
      { path: '/schedulers', label: 'MENU.SCHEDULERS', tabs: PAGE_TABS.schedulers },
      { path: '/schedulers/threads', label: 'MENU.THREADS' },
    ],
  },
  {
    path: '/logs/display',
    label: 'MENU.LOGS',
    pages: [
      { path: '/logs/display', label: 'MENU.LOGS_DISPLAY' },
      { path: '/logs/logger-list', label: 'MENU.LOGGER_CONFIGURATION', tabs: PAGE_TABS.loggers },
      { path: '/logs/logging-configuration', label: 'MENU.LOGGING_CONFIGURATION' },
    ],
  },
];

/** Pages that are not in the menu. */
export const SUB_PAGES: readonly NavigationSubPage[] = [
  { path: '/logics/edit', parent: '/logics/list' },
];

/** Routes that show a page under a second path. */
const PATH_ALIASES: Record<string, string> = {
  '/system': '/system/systemproperties',
  '/logics': '/logics/list',
  '/scenes': '/scenes/list',
  '/logs': '/logs/display',
};

/** What the URL shows, see locatePage(). */
export interface PageLocation {
  /** Translation key of the title, or the name of what a sub-page shows. */
  title: string;
  page?: NavigationPage;
  tab?: PageTab;
  /** Set on sub-pages: path of the page above. */
  parent?: string;
}

/**
 * Finds the page and tab that a URL shows.
 *
 * @param url path with optional query string, as in Router.url
 * @returns the location; with an empty title for pages outside of the menu
 */
export function locatePage(url: string): PageLocation {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  const path = PATH_ALIASES[pathname] ?? pathname;

  const subPage = SUB_PAGES.find((p) => path.startsWith(p.path + '/'));
  if (subPage) {
    const name = decodeURIComponent(path.slice(subPage.path.length + 1)).split('|')[0];
    return { title: name, parent: subPage.parent };
  }

  const pages: NavigationPage[] = NAVIGATION.flatMap((section) =>
    section.pages.length ? section.pages : [{ path: section.path, label: section.label }],
  );
  const page =
    pages.find((p) => p.path === path) ?? pages.find((p) => path.startsWith(p.path + '/'));
  const tab = page?.tabs?.find((t) => t.id === searchParams.get('tab')) ?? page?.tabs?.[0];
  return { title: tab?.title ?? tab?.label ?? page?.label ?? '', page, tab };
}
