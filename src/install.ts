// Starts everything that runs in the background while the editor is open. Importing a module never does anything by
// itself: a module that listens to something exports an `install…` function, and it is called here.
import { installFontLoader } from './engine/fonts';
import { installListener } from './engine/listener';
import { installPlayback } from './engine/playback';
import { installRecorder } from './engine/recorder';
import { installVoice } from './engine/voice';
import { installAssets } from './state/assets';
import { connect } from './state/live';
import { installMediaReload } from './state/mediaUrls';
import { installRequests } from './state/requests';
import { install3d } from './state/scene3d';
import { installScript } from './state/script';
import { installSync } from './state/sync';
import { installTranscripts } from './state/transcripts';
import { installRequestPaste } from './ui/assetPaste';
import { installShortcuts } from './ui/commands';

export function install() {
  // the server and the open project
  connect();
  installSync();
  installMediaReload();
  installFontLoader();
  installTranscripts();
  installScript();
  installAssets();
  installRequests();
  install3d();
  // playing and recording
  installPlayback();
  installRecorder();
  installVoice();
  installListener();
  // the keyboard
  installShortcuts();
  installRequestPaste();
}
