// "Save image": the way to the card a page unfurls as, so a number saved off the page says where it came from
// (puttingupnumbers' specs/shareable-images.spec.md, chunk 6). In the page's HTML it's a plain link to the card with
// `download`, so it works with no script and a reader of the text alone gets the address. With script, a tap shows the
// card over the page first (ImagePreview.jsx), where it's saved or the page's link is copied. The preview's code loads
// on the first tap, or in idle time on a page that has the button.
import { useState } from 'react';
import { track } from '../lib/analytics.ts';

let previewModule = null;
let previewLoading = null;
const loadPreview = () => (previewLoading ??= import('./ImagePreview.jsx').then((m) => (previewModule = m.ImagePreview)));
/** Start loading the preview's code; main.jsx calls this in idle time when the page has the button. */
export const preloadPreview = () => {
  if (document.querySelector('.save-image')) loadPreview();
};

/**
 * `save image`: the preview opened, the card saved, the page's link copied (`step`), from the page's button or the
 * open team's (`from`), with the state props the page's `share` event sends.
 */
export const trackImage = (step, from, props, extra = {}) => track('save image', { step, from, ...props, ...extra });

/** a small picture, in the stroke of the icon bar's icons */
export const PictureIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.5" />
    <circle cx="5.6" cy="6.4" r="1.1" fill="currentColor" stroke="none" />
    <path d="M2.3 11.6l3.9-3.2 2.6 2.1 1.9-1.4 3 2.4" />
  </svg>
);

/**
 * The button. `href` is the card's address under the site's base, `file` the name it saves as, `alt` the card in
 * words, `from` which button it is (`page`, `panel`), `props` the page's state for the count. `inRow`: it's the last
 * item in a page's icon row, where its lead is centered, and takes the row's look.
 */
export function SaveImage({ href, file, alt, from, props, isMobile, inRow = false }) {
  const [open, setOpen] = useState(false);
  const [Preview, setPreview] = useState(() => previewModule);
  const [opener, setOpener] = useState(null);
  const show = (e) => {
    // a click that asks for a new tab or a download is the plain link's
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setOpener(e.currentTarget);
    setOpen(true);
    trackImage('preview', from, props);
    if (!Preview) loadPreview().then((loaded) => setPreview(() => loaded));
  };
  return (
    <>
      <a className={`save-image${inRow ? ' in-row' : ''}${open && !Preview ? ' loading' : ''}`} href={href} download={file} onClick={show} aria-haspopup="dialog">
        <PictureIcon />
        Save image
      </a>
      {Preview && <Preview open={open} onOpenChange={setOpen} href={href} file={file} alt={alt} from={from} props={props} opener={opener} isMobile={isMobile} />}
    </>
  );
}
