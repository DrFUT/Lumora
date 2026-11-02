import type { Db } from '../repository/db.ts';
import { tx } from '../repository/db.ts';
import { getWork, updateWork } from '../repository/work.ts';
import { localSeasonNumbers, savePresentation } from '../repository/presentation.ts';
import { getAsset, findAssetBySource, insertAsset, linkWorkAsset, setPrimaryWorkAsset, changeRefCount } from '../repository/asset.ts';
import type { TmdbProvider } from './tmdb_client.ts';

/** Enrich independently of confirmed field locks. Recheck identity after remote reads. */
export async function refreshPresentation(db: Db, workId: number, client: TmdbProvider) {
  const before = getWork(db,workId);
  if (!before || before.deleted_at != null || !before.tmdb_id || ['other','homevideo'].includes(before.kind)) return 'unbound';
  const kind = ['series','anime','variety'].includes(before.kind) ? 'tv' : 'movie';
  const data = await client.presentation(kind,before.tmdb_id,localSeasonNumbers(db,workId));
  tx(db,()=>{
    const current = getWork(db,workId);
    if (!current || current.deleted_at != null || current.tmdb_id!==before.tmdb_id || current.kind!==before.kind) throw new Error('作品绑定已变化，请重试');
    savePresentation(db,workId,before.tmdb_id!,data);
    let locked: string[] = [];
    try { locked=JSON.parse(current.locked_fields || '[]'); } catch { /* default */ }
    const canUpdateLogo=!locked.includes('logo') && !locked.includes('logo_asset_id') &&
      (!current.logo_asset_id || getAsset(db,current.logo_asset_id)?.origin==='tmdb');
    if (!data.logo && current.logo_asset_id && canUpdateLogo) {
      updateWork(db,workId,{logo_asset_id:null});
      db.prepare("UPDATE work_asset SET is_primary=0 WHERE work_id=? AND role='logo'").run(workId);
    }
    if (data.logo && canUpdateLogo) {
      const sourceHash='logo:'+data.logo;
      const assetId=findAssetBySource(db,'tmdb',sourceHash)?.id ?? insertAsset(db,{kind:'logo',origin:'tmdb',remote_url:data.logo,source_hash:sourceHash});
      const linked=db.prepare('SELECT 1 FROM work_asset WHERE work_id=? AND asset_id=?').get(workId,assetId);
      linkWorkAsset(db,{work_id:workId,asset_id:assetId,role:'logo',origin:'tmdb'});
      setPrimaryWorkAsset(db,workId,assetId,'logo');
      if (!linked) changeRefCount(db,assetId,1);
    }
  });
  return 'ready';
}
