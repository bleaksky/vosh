import { useMemo, useState, type ReactNode } from 'react';
import type { UiConfig } from '../ipc/uiConfig';
import { isMacPlatform } from '../lib/shortcuts';
import { panelFontFamily } from '../panel/panelFont';
import { panelWidthFloor } from '../panel/paneLayout';
import { panelWidthOf, usePanelLayout } from '../panel/panelLayoutStore';
import { panelVitals } from '../panel/vitalsView';
import { usePanelText } from '../settings/layout/usePanelVitals';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { BlocksEditor } from './blocks/BlocksEditor';
import { vitalsDesk } from './blocks/desks';
import type { VitalsPlaceView } from './blocks/VitalsPreview';
import { EditorWindow } from './EditorWindow';
import { usePromptShow } from './showState';
import { vitalsNotice } from './vitalsNotice';

// Edit your vitals text, in a window of its own beside the game, so you
// see your real vitals change as you edit them. It is the editor of your
// prompt, and both can be open at once.

export function VitalsTextWindow() {
  const [desk] = useState(vitalsDesk);
  return (
    <EditorWindow title="Edit your vitals text">
      {({ session, look, config, close }) =>
        config && (
          <WithVitals config={config}>
            {(vitals) => (
              <BlocksEditor
                key={session}
                desk={desk}
                vitals={vitals}
                session={session}
                {...look}
                onSteps={() => {}}
                onDone={close}
              />
            )}
          </WithVitals>
        )
      }
    </EditorWindow>
  );
}

/** Where your vitals show, as the panel and the status line have it now. */
function WithVitals({
  config,
  children,
}: {
  config: UiConfig;
  children: (vitals: VitalsPlaceView) => ReactNode;
}) {
  const layout = usePanelLayout();
  const options = useVitalsOptions();
  const { style, place } = options;
  const promptShow = usePromptShow();
  const width = Math.max(panelWidthFloor(isMacPlatform()), panelWidthOf(layout));
  const { cols } = usePanelText(config, width);
  // With the panel closed your vitals move to the status line.
  const inPanel = place === 'panel' && layout?.panel_open !== false;
  // As the panel decides it. The status line always shows the text.
  const hides = inPanel && panelVitals(promptShow, options) === 'opponent';
  const family = panelFontFamily(config.panel_font) ?? 'var(--font-panel-game)';
  const vitals = useMemo<VitalsPlaceView>(
    () => ({
      cols: inPanel ? cols : null,
      family,
      notice: vitalsNotice(style, hides),
    }),
    [inPanel, cols, family, style, hides],
  );
  return children(vitals);
}
