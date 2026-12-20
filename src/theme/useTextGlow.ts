import { useEffect } from 'react';
import { nativeSurfaceSetTextGlow } from '../ipc/nativeSurface';
import type { TextGlow } from '../ipc/uiConfig';
import { usePhosphorLook } from '../stores/config/phosphorLookStore';

// The glow around text and the scan lines from Settings, Theme, for the
// main window. The root carries data-text-glow and data-scan-lines, which
// the sheets read: a text shadow on the prompt dock, the glow filter below
// on xterm, and a striped layer over the terminal. data-status-glow and
// data-status-scan-lines put them on the status line. Each pane keeps its
// own glow and scan lines in its props. The native renderer on a Mac draws
// its glow itself.

/** How strong the native glow draws for each choice. */
const NATIVE_STRENGTH: Record<TextGlow, number> = { off: 0, soft: 0.55, strong: 1 };

/** Mark the root with the text glow and scan lines, and tell the native
 *  renderer the glow. */
export function useTextGlow(): void {
  const { text_glow, scan_lines, status_glow, status_scan_lines } = usePhosphorLook();
  useEffect(() => {
    const root = document.documentElement;
    if (text_glow === 'off') delete root.dataset.textGlow;
    else root.dataset.textGlow = text_glow;
    void nativeSurfaceSetTextGlow(NATIVE_STRENGTH[text_glow]).catch(() => {});
  }, [text_glow]);
  useEffect(() => {
    const root = document.documentElement;
    if (scan_lines) root.dataset.scanLines = '';
    else delete root.dataset.scanLines;
  }, [scan_lines]);
  useEffect(() => {
    const root = document.documentElement;
    if (status_glow) root.dataset.statusGlow = '';
    else delete root.dataset.statusGlow;
  }, [status_glow]);
  useEffect(() => {
    const root = document.documentElement;
    if (status_scan_lines) root.dataset.statusScanLines = '';
    else delete root.dataset.statusScanLines;
  }, [status_scan_lines]);
}
