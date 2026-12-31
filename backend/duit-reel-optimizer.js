'use strict';
const fs=require('fs');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const crypto=require('crypto');
const META_MAX=300000000;
const SOURCE_MAX=1000000000;
const TARGET=280000000;
function rateOf(v){const [n,d]=String(v||'').split('/').map(Number);return d>0?n/d:0;}
function plan(info){
 const video=info.streams?.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);
 const duration=Number(info.format?.duration);
 if(!video||!Number.isFinite(duration)||duration<3||duration>900)throw Error('O Reel deve ter entre 3 segundos e 15 minutos.');
 if(!Number.isFinite(video.width)||!Number.isFinite(video.height)||video.width<2||video.height<2)throw Error('Não foi possível ler a resolução do vídeo.');
 // Preserve ordinary 1080p and source frame rate. Reduce only unsupported dimensions/rates.
 // Budget uses decimal MB, with room for audio, mux overhead and rate-control variance.
 const rate=Math.min(24000,Math.floor(TARGET*8/duration/1000)-160);
 if(rate<400)throw Error('Não foi possível preparar o vídeo dentro do limite do Instagram.');
 const fps=rateOf(video.avg_frame_rate)||rateOf(video.r_frame_rate);
 const filters=[];
 // Apply scale to decoded orientation, including phone rotation metadata.
 filters.push("scale=w='min(iw,1920)':h=-2:force_original_aspect_ratio=decrease:force_divisible_by=2");
 if(fps<23||fps>60)filters.push('fps='+ (fps>60?60:30));
 const args=['-map','0:'+video.index,'-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-vf',filters.join(','),
  '-c:v','libx264','-preset','fast','-crf','18','-maxrate',rate+'k','-bufsize',Math.max(500,rate*2)+'k',
  '-pix_fmt','yuv420p','-g','60','-flags','+cgop','-threads','2','-filter_threads','1',
  '-c:a','aac','-b:a','128k','-ar','48000','-ac','2','-movflags','+faststart','-use_editlist','0'];
 return {duration,args,rate};
}
async function optimize(input,output){
 const {stdout}=await exec('ffprobe',['-v','error','-show_format','-show_streams','-of','json',input],{timeout:30000,maxBuffer:2*1024*1024});
 const p=plan(JSON.parse(stdout));
 const opts={timeout:20*60*1000,maxBuffer:1024*1024};
 const base=['-hide_banner','-loglevel','error','-nostdin','-y','-i',input];
 await exec('ffmpeg',[...base,...p.args,output],opts);
 let size=fs.statSync(output).size;
 if(size>META_MAX){
  const reduced=Math.max(300,Math.floor(p.rate*TARGET/size*.92));
  const args=p.args.slice();args[args.indexOf('-maxrate')+1]=reduced+'k';args[args.indexOf('-bufsize')+1]=reduced*2+'k';
  await exec('ffmpeg',[...base,...args,output],opts);size=fs.statSync(output).size;
 }
 if(size<=0||size>META_MAX)throw Error('O vídeo preparado continua acima dos 300 MB. O original foi preservado.');
 return size;
}
function create({db,folder,mediaPath}){
 db.exec(`CREATE TABLE IF NOT EXISTS duit_reel_optimization(
 job_id INTEGER PRIMARY KEY REFERENCES duit_publish_jobs(id) ON DELETE CASCADE,
 source_name TEXT NOT NULL,source_bytes INTEGER NOT NULL,status TEXT NOT NULL,
 output_bytes INTEGER,error TEXT,started_at INTEGER,updated_at INTEGER NOT NULL
 )`);
 const row=id=>db.prepare('SELECT * FROM duit_reel_optimization WHERE job_id=?').get(id);
 const info=id=>{const r=row(id);return r?{status:r.status,source_bytes:r.source_bytes,output_bytes:r.output_bytes,error:r.error}:null;};
 const busy=id=>['queued','processing'].includes(row(id)?.status);
 const unlink=name=>{try{fs.unlinkSync(name);}catch(e){if(e.code!=='ENOENT')console.warn('[duit-reel] limpeza de ficheiro falhou');}};
 function clear(id){
  const r=row(id);if(!r)return;
  if(busy(id))throw Error('A preparação do Reel ainda está em curso.');
  db.prepare('DELETE FROM duit_reel_optimization WHERE job_id=?').run(id);
  unlink(mediaPath(id,r.source_name));
 }
 function enqueue(id,temp,bytes){
  if(busy(id))throw Error('Já existe um Reel em preparação.');
  const old=row(id),name=crypto.randomBytes(16).toString('hex')+'.mp4';
  const target=mediaPath(id,name);
  fs.renameSync(temp,target);
  try{
   db.prepare(`INSERT INTO duit_reel_optimization(job_id,source_name,source_bytes,status,updated_at) VALUES(?,?,?,'queued',?)
   ON CONFLICT(job_id) DO UPDATE SET source_name=excluded.source_name,source_bytes=excluded.source_bytes,
   status='queued',output_bytes=NULL,error=NULL,started_at=NULL,updated_at=excluded.updated_at`).run(id,name,bytes,Date.now());
  }catch(e){fs.renameSync(target,temp);throw e;}
  if(old)unlink(mediaPath(id,old.source_name));
 }
 function retry(id){
  const r=row(id);if(!r||r.status!=='failed'||!fs.existsSync(mediaPath(id,r.source_name)))return false;
  return !!db.prepare("UPDATE duit_reel_optimization SET status='queued',error=NULL,started_at=NULL,updated_at=? WHERE job_id=? AND status='failed'").run(Date.now(),id).changes;
 }
 let running=false;
 async function tick(){
  if(running)return;running=true;
  try{
   // An interrupted process can never be assumed to have produced a usable file.
   db.prepare("UPDATE duit_reel_optimization SET status='failed',error='A preparação foi interrompida. Pode voltar a tentar.',updated_at=? WHERE status='processing' AND started_at<?").run(Date.now(),Date.now()-50*60000);
   // One encoder across deployments sharing a database.
   if(db.prepare("SELECT 1 FROM duit_reel_optimization WHERE status='processing' LIMIT 1").get())return;
   const r=db.prepare("SELECT o.* FROM duit_reel_optimization o JOIN duit_publish_jobs j ON j.id=o.job_id WHERE o.status='queued' AND j.status='draft' AND j.kind='reel' ORDER BY o.updated_at LIMIT 1").get();
   if(!r)return;
   const stamp=Date.now();
   if(!db.prepare("UPDATE duit_reel_optimization SET status='processing',started_at=?,updated_at=? WHERE job_id=? AND status='queued' AND NOT EXISTS(SELECT 1 FROM duit_reel_optimization WHERE status='processing')").run(stamp,stamp,r.job_id).changes)return;
   const name=crypto.randomBytes(16).toString('hex')+'.mp4',out=mediaPath(r.job_id,name);
   try{
    if(fs.statfsSync){const stat=fs.statfsSync(folder);if(stat.bavail*stat.bsize<350000000)throw Error('Não existe espaço livre suficiente para preparar o Reel.');}
    const size=await optimize(mediaPath(r.job_id,r.source_name),out);
    const before=db.prepare('SELECT name FROM duit_publish_media WHERE job_id=? AND position=0').get(r.job_id);
    db.transaction(()=>{
     const j=db.prepare("SELECT id FROM duit_publish_jobs WHERE id=? AND status='draft' AND kind='reel'").get(r.job_id);
     if(!j||!db.prepare("UPDATE duit_reel_optimization SET status='ready',output_bytes=?,error=NULL,updated_at=? WHERE job_id=? AND source_name=? AND status='processing' AND started_at=?").run(size,Date.now(),r.job_id,r.source_name,stamp).changes)throw Error('O rascunho foi alterado.');
     db.prepare(`INSERT INTO duit_publish_media(job_id,name,mime,position) VALUES(?,?,'video/mp4',0)
       ON CONFLICT(job_id,position) DO UPDATE SET name=excluded.name,mime=excluded.mime`).run(r.job_id,name);
    })();
    if(before&&before.name!==r.source_name)unlink(mediaPath(r.job_id,before.name));
   }catch(e){
    unlink(out);
    // ffmpeg errors can include internal paths; keep the admin message generic.
    const msg=e.code||e.killed?'Não foi possível preparar o vídeo. Confirme se é um MP4 compatível e volte a tentar.':String(e.message).slice(0,200);
    db.prepare("UPDATE duit_reel_optimization SET status='failed',error=?,updated_at=? WHERE job_id=? AND source_name=? AND status='processing' AND started_at=?").run(msg,Date.now(),r.job_id,r.source_name,stamp);
   }
  }catch(e){console.warn('[duit-reel] fila:',e.message);}finally{running=false;}
 }
 function start(){setInterval(tick,5000).unref?.();setTimeout(tick,1000).unref?.();}
 return {info,busy,clear,enqueue,retry,start,sourceNames:()=>db.prepare('SELECT job_id,source_name AS name FROM duit_reel_optimization').all()};
}
module.exports={create,plan,optimize,META_MAX,SOURCE_MAX};
