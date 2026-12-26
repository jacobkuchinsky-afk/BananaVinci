import { useEffect, useState } from 'react';
import type { LibraryAsset } from '../../shared/protocol';
import { assetFileUrl } from '../../state/assets';

/** Play an asset's sound, one at a time. `playing` is the name of the asset that plays. */
export function useSoundPreview() {
  const [audio] = useState(() => new Audio());
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => {
    audio.onended = () => setPlaying(null);
    return () => audio.pause();
  }, [audio]);
  const toggle = (asset: LibraryAsset) => {
    if (playing === asset.name) {
      audio.pause();
      setPlaying(null);
      return;
    }
    audio.src = assetFileUrl(asset);
    audio.play().catch(() => setPlaying(null));
    setPlaying(asset.name);
  };
  return { playing, toggle };
}
