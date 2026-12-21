import { lazy, Suspense } from 'react';
import { cssVariables } from '@core/theme/cssVariables';
import { loadPageBody } from './loadPageBody';
import styles from './PageBody.module.css';

// The page and its objects draw at once; the text appears when the TipTap chunk arrives.

const PageBodyLazy = lazy(() => loadPageBody().then((m) => ({ default: m.PageBody })));

interface PageBodySlotProps {
  pageId: string;
  margin: number;
  editable: boolean;
}

// The page text, loaded lazily. Its own Suspense keeps the rest of the page on screen while it loads.
export function PageBodySlot(props: PageBodySlotProps) {
  return (
    <Suspense fallback={<div className={`${styles.body} ${styles.loading}`} data-page-body style={cssVariables({ '--page-margin': `${props.margin}mm` })} />}>
      <PageBodyLazy {...props} />
    </Suspense>
  );
}
