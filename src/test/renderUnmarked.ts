import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/** `node` as markup without the data-vital marks, which tell the preview
 *  in Settings what you clicked. The tests of the vitals styles read the
 *  classes and the text, and VitalsLayout.test.tsx reads the marks. */
export function renderUnmarked(node: ReactNode): string {
  return renderToStaticMarkup(node).replace(/ data-vital="\w+"/g, '');
}
