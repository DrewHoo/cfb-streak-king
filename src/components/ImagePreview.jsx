// The preview of a page's card, over the page, before anything is saved: a sheet from the bottom on a phone (vaul, the
// site's own sheet, which closes on a swipe down), a box in the middle on a desktop (Radix's dialog, which vaul is
// built on). Either keeps the keyboard inside it, closes on the ×, Escape and a tap on the page behind, and stops the
// page behind from scrolling. Under the card: "Save image", "Copy link" and the credit.
import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Drawer } from 'vaul';
import { CloseIcon } from './Icons.jsx';
import { trackImage } from './SaveImage.jsx';
import { CREDIT_NAME, SITE_ADDRESS } from '../lib/cardPaths.ts';

/** Copies text where the browser will: the clipboard, else a selected box. False where neither works. */
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const box = document.createElement('textarea');
  box.value = text;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.append(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  box.remove();
  return copied;
}

/** Saves a file the page already holds, as a link that downloads does. */
function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // after the browser has taken the address, which a click doesn't wait for
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function Body({ href, file, alt, from, props, saveRef, Close, Title }) {
  const [copied, setCopied] = useState('no');
  // the card as a file, for a phone's share sheet: read as the preview opens, since a share has to follow its tap at
  // once. The browser has the card from the picture above, so this asks the network for nothing more
  const shared = useRef(null);
  useEffect(() => {
    let stale = false;
    fetch(href)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => { if (blob && !stale) shared.current = new File([blob], file, { type: 'image/png' }); })
      .catch(() => {});
    return () => { stale = true; shared.current = null; };
  }, [href, file]);

  // a phone's share sheet with the file, on a touch screen whose browser says it shares one; anywhere else the link's
  // own download, and where a browser ignores `download`, the card opens as the plain link would
  const save = (e) => {
    const f = shared.current;
    const sheet = !!f && matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [f] });
    trackImage('save', from, props, { how: sheet ? 'share sheet' : 'download' });
    if (!sheet) return;
    e.preventDefault();
    // a reader who shuts the share sheet has changed their mind; any other refusal downloads the file instead
    navigator.share({ files: [f] }).catch((refused) => { if (refused?.name !== 'AbortError') download(f); });
  };
  // the page's own address as the screen has it, never the card's
  const copyLink = async () => {
    trackImage('copy link', from, props);
    setCopied((await copy(location.href)) ? 'yes' : 'failed');
  };
  return (
    <>
      <Title className="sr-only">Save image</Title>
      <Close className="preview-x" aria-label="Close"><CloseIcon /></Close>
      <img className="preview-image" src={href} alt={alt} width={1200} height={630} draggable={false} />
      <div className="preview-acts">
        <a ref={saveRef} className="preview-btn first" href={href} download={file} onClick={save}>Save image</a>
        <button type="button" className="preview-btn" onClick={copyLink}>
          {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Couldn’t copy' : 'Copy link'}
        </button>
      </div>
      {/* the rule is drawn, never a character, so the space before it keeps the two apart for a screen reader */}
      <p className="preview-credit">{`Source: ${CREDIT_NAME} `}<span className="preview-rule" aria-hidden="true" />{SITE_ADDRESS}</p>
    </>
  );
}

export function ImagePreview({ open, onOpenChange, opener, isMobile, ...card }) {
  const saveRef = useRef(null);
  // the keyboard's place goes to what the reader came to do, and back to the button that opened the preview
  const focusSave = (e) => { e.preventDefault(); saveRef.current?.focus({ preventScroll: true }); };
  const focusOpener = (e) => { e.preventDefault(); opener?.focus({ preventScroll: true }); };
  if (isMobile) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange}>
        <Drawer.Portal>
          <Drawer.Overlay className="preview-ov" />
          <Drawer.Content className="sheet preview" aria-describedby={undefined} onOpenAutoFocus={focusSave} onCloseAutoFocus={focusOpener}>
            <Body {...card} saveRef={saveRef} Close={Drawer.Close} Title={Drawer.Title} />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="preview-ov box" />
        <Dialog.Content className="preview box" aria-describedby={undefined} onOpenAutoFocus={focusSave} onCloseAutoFocus={focusOpener}>
          <Body {...card} saveRef={saveRef} Close={Dialog.Close} Title={Dialog.Title} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
