/** Tab of a page. Labels are translation keys. */
export interface PageTab {
  /** Value of the `tab` query parameter; the first tab of a page is its default and has none in the URL. */
  id: string;
  /** Caption in the tab bar. */
  label: string;
  /** Name of the tab where it stands without its page, if the caption is not clear there. */
  title?: string;
}

/** Page that the menu leads to. */
export interface NavigationPage {
  path: string;
  /** Translation key of the menu entry. */
  label: string;
  tabs?: readonly PageTab[];
}

/** Page below another one, reached from there and not from the menu. */
export interface NavigationSubPage {
  /** Path without the last segment, which names what the page shows. */
  path: string;
  /** Path of the page that the back arrow leads to. */
  parent: string;
}

/** Top-level menu entry; a section without pages is a page itself. */
export interface NavigationSection {
  path: string;
  /** Translation key of the menu entry. */
  label: string;
  pages: readonly NavigationPage[];
}
