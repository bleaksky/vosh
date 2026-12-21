import { useEffect, useState } from 'react';
import { cloudflareGet, cloudflareSet } from '../../ipc/session';
import { proxyReaches } from '../../lib/knownWorlds';
import { Row, Toggle } from '../../ui';
import { useShown } from '../shownProfile';

/** Whether the profile Settings shows connects through the game's proxy
 *  on Cloudflare. It shows only while the session dials The Forsaken
 *  Lands on its own port, the game the proxy reaches. It reads again
 *  when Settings moves to another profile, and a switch saves at once,
 *  back where it was when the save fails. */
export function CloudflareRow({
  host,
  port,
  onError,
}: {
  host: string;
  port: number;
  onError: (message: string | null) => void;
}) {
  const profile = useShown().profile ?? undefined;
  const reaches = proxyReaches(host, port);
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!reaches) return;
    let cancelled = false;
    setOn(null);
    cloudflareGet(profile)
      .then((next) => {
        if (!cancelled) setOn(next);
      })
      .catch((e) => {
        if (!cancelled) onError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [profile, onError, reaches]);

  if (!reaches) return null;

  const toggle = (next: boolean) => {
    setOn(next);
    cloudflareSet(next, profile).then(
      () => onError(null),
      (e) => {
        setOn((now) => (now === next ? !next : now));
        onError(String(e));
      },
    );
  };

  return (
    <Row
      label="Connect through Cloudflare"
      description="For an unstable connection. When your connection drops, the game keeps your character for 5 minutes, and you get the text you missed when Vosh connects again. Starts at your next connection."
      anchor="cloudflare"
    >
      <Toggle checked={on ?? false} onChange={toggle} disabled={on === null} />
    </Row>
  );
}
