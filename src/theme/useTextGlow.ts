import { useEffect } from 'react';
import { nativeSurfaceSetTextGlow } from '../ipc/nativeSurface';
import type { TextGlow } from '../ipc/uiConfig';
import { usePhosphorLook } from '../stores/config/phosphorLookStore';

// The glow around text and the scan lines from Settings, Theme, for the
// main window. The root carries data-text-glow and data-scan-lines, which
// the sheets read: a text shadow on the prompt dock, the glow filter below
// on xterm, and a striped layer over the terminal. data-panel-glow and
// data-panel-scan-lines carry them to the panel and the status line too,
// and each is set only while its own effect is on. The native renderer on
// a Mac draws its glow itself.

/** How strong the native glow draws for each choice. */
const NATIVE_STRENGTH: Record<TextGlow, number> = { off: 0, soft: 0.55, strong: 1 };

/** Mark the root with the text glow and scan lines, and tell the native
 *  renderer the glow. */
export function useTextGlow(): void {
  const { text_glow, scan_lines, panel_glow, panel_scan_lines } = usePhosphorLook();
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
    if (panel_glow) root.dataset.panelGlow = '';
    else delete root.dataset.panelGlow;
  }, [panel_glow]);
  useEffect(() => {
    const root = document.documentElement;
    if (panel_scan_lines) root.dataset.panelScanLines = '';
    else delete root.dataset.panelScanLines;
  }, [panel_scan_lines]);
}
