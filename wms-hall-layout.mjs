import './wms-hall-model.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const {presets,valid,analyse}=globalThis.WmsHallModel;

// The local Windows PDF renderer operates on memory streams. No client file path or
// content becomes part of the command. Only the first page is needed for tracing.
const renderPdf = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$pdf=[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType=WindowsRuntime]
$inputStream=[IO.MemoryStream]::new([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$outputStream=[IO.MemoryStream]::new()
$ext=[System.IO.WindowsRuntimeStreamExtensions]
$op=$pdf::LoadFromStreamAsync($ext::AsRandomAccessStream($inputStream))
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetGenericArguments().Length -eq 1 } | Select-Object -First 1
$doc=$asTask.MakeGenericMethod($pdf).Invoke($null,@($op)).GetAwaiter().GetResult()
$page=$doc.GetPage(0)
$options=[Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]::new()
$ratio=2000/[Math]::Max([double]$page.Size.Width,[double]$page.Size.Height)
$options.DestinationWidth=[Math]::Max(1,[int]($ratio*$page.Size.Width))
$options.DestinationHeight=[Math]::Max(1,[int]($ratio*$page.Size.Height))
$target=$ext::AsRandomAccessStream($outputStream)
$action=$page.RenderToStreamAsync($target,$options)
$wait=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and !$_.IsGenericMethod -and $_.GetParameters().Length -eq 1 } | Select-Object -First 1
[void]$wait.Invoke($null,@($action)).GetAwaiter().GetResult()
[Console]::Write([string]$doc.PageCount+':'+[Convert]::ToBase64String($outputStream.ToArray()))
`;
let converting=false;
async function pdf(data) {
  if(process.platform!=='win32'||converting||typeof data!=='string'||!/^JVBERi0[A-Za-z0-9+/]+=*$/.test(data))throw Error('pdf');
  converting=true;
  try {
    return await new Promise((resolve,reject)=>{
      const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',renderPdf],{windowsHide:true,timeout:20000});
      let output='';
      child.stdin.on('error',()=>{});
      child.on('error',reject);
      child.stdout.on('data',chunk=>{output+=chunk;if(output.length>24000000)child.kill()});
      child.stderr.resume();
      child.on('close',code=>{
        const [pages,content]=output.split(':');
        if(code!==0||!Number(pages)||!content?.startsWith('iVBOR'))return reject(Error('pdf'));
        resolve({pages:Number(pages),dataURL:'data:image/png;base64,'+content});
      });
      child.stdin.end(data);
    });
  } finally {converting=false;}
}

export function hallRoutes({dir,readBody,writeJsonAtomic,sendJson}) {
  const file=path.join(dir,'hall-layout-data.json');
  const defaults=()=>({published:presets[0],draft:null,revision:0});
  return async (req,res,pathname)=>{
    const action=pathname.slice('/api/hall-layout'.length);
    const send=(status,body)=>sendJson(res,status,body);
    const post=req.method==='POST';
    if(!(post&&['/save','/publish','/reset','/pdf'].includes(action))&&!(req.method==='GET'&&!action))
      return send(404,{ok:false,error:'route'});
    const body=post?await readBody(req,16*1024*1024):{};
    if(action==='/pdf'){
      try{return send(200,await pdf(body.data))}catch{return send(422,{ok:false,error:'pdf'})}
    }
    const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):defaults();
    if(post){
      if(body?.revision!=null&&body.revision!==state.revision)return send(409,{ok:false,error:'conflict'});
      const layout=body?.layout??body?.draft??body;
      if(action==='/reset')Object.assign(state,{published:presets[0],draft:null});
      else{
        if(!valid(layout))return send(400,{ok:false,error:'schema'});
        if(action==='/publish'){
          const {errors}=analyse(layout);
          if(errors.length)return send(422,{ok:false,error:'invalid',errors:errors.map(e=>[e.reason,e.a.id,e.b?.id])});
          state.published=layout;
          state.draft=null;
        }else state.draft=layout;
      }
      state.revision++;
      writeJsonAtomic(file,state);
    }
    send(200,{ok:true,...state,presets,stats:analyse(state.published).stats,draftStats:state.draft?analyse(state.draft).stats:null});
  };
}
