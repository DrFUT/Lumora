import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {openDb} from '../repository/db.ts';
import {insertSource,insertLibrary} from '../repository/library.ts';
import {insertWork} from '../repository/work.ts';
import {insertMediaFile} from '../repository/media_file.ts';
import {insertSeason,insertEpisode} from '../repository/episode.ts';

export function seed(folder) {
  mkdirSync(folder,{recursive:true});
  const dbPath=join(folder,'isolated.db'),db=openDb({path:dbPath});
  const source=insertSource(db,{kind:'local',name:'isolated history test'});
  const library=insertLibrary(db,{source_id:source,name:'test',root_path:folder});
  const work=insertWork(db,{kind:'movie',title:'history test'});
  const other=insertWork(db,{kind:'movie',title:'other work'});
  const series=insertWork(db,{kind:'series',title:'series'});
  const season=insertSeason(db,{work_id:series,season_number:1});
  const episode=insertEpisode(db,{work_id:series,season_id:season,episode_number:1});
  const wrongEpisode=insertEpisode(db,{work_id:other,season_id:null,episode_number:1});
  const file=(name,work_id,is_primary=false,episode_id=null)=>{
    writeFileSync(join(folder,name),'isolated fake media; never launch a real player');
    return insertMediaFile(db,{source_id:source,library_id:library,rel_path:name,file_name:name,work_id,is_primary,episode_id});
  };
  const primary=file('primary.mp4',work,true),selected=file('selected.mp4',work);
  const foreign=file('foreign.mp4',other),episodeFile=file('episode.mp4',series,false,episode);
  const malformed=file('malformed.mp4',work,false,wrongEpisode);
  db.close();
  return {dbPath,folder,work,other,series,episode,wrongEpisode,primary,selected,foreign,episodeFile,malformed};
}
