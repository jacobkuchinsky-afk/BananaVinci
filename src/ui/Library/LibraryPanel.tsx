// The left panel: this project's media, the asset library shared by all projects, and requests for media.
import { useState } from 'react';
import { openRequests, useRequests } from '../../state/requests';
import { loadSetting, saveSetting } from '../../state/storage';
import { Icon } from '../icons';
import { AssetBrowser } from './AssetBrowser';
import { AssetRequests } from './AssetRequests';
import { MediaPool } from './MediaPool';

type Tab = 'media' | 'assets';

export function LibraryPanel() {
  const [tab, setTab] = useState<Tab>(() => loadSetting('libTab', 'media'));
  const [requests, setRequests] = useState(false);
  const open = useRequests(openRequests);
  const show = (t: Tab) => {
    setTab(t);
    saveSetting('libTab', t);
  };
  const badge = open > 0 && <span className="badge req-badge">{open}</span>;
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="tabs lib-tabs">
          <button className={tab === 'media' ? 'on' : ''} onClick={() => show('media')} title="This project's media">
            <Icon name="folder" size={12} /> Media Pool
          </button>
          <button className={tab === 'assets' ? 'on' : ''} onClick={() => show('assets')} title="Shared asset library, usable in every project">
            <Icon name="image" size={12} /> Assets{badge}
          </button>
        </div>
      </div>
      {tab === 'media' && <MediaPool />}
      {tab === 'assets' && (
        <>
          <div className="seg asset-sub">
            <button className={requests ? '' : 'on'} onClick={() => setRequests(false)}>
              Library
            </button>
            <button className={requests ? 'on' : ''} onClick={() => setRequests(true)} title="Media someone (or an AI) asked you for">
              Requests{badge}
            </button>
          </div>
          {requests ? (
            <div className="panel-body">
              <AssetRequests />
            </div>
          ) : (
            <AssetBrowser />
          )}
        </>
      )}
    </div>
  );
}
