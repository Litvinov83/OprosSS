import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {google} from 'googleapis';
import QRCode from 'qrcode';
const auth = new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']});
const api = google.sheets({version:'v4',auth}).spreadsheets.values;
const spreadsheetId = '1aJ29XYlFSXSMMWtj6FPHlJhuKAYspFSVw2oMd_LKFFA';
const tab = "'Экспресс 27.11 · 10 баллов'";
const files = {'/':'index','/qr':'report','/results':'report'};
const publicUrl = new URL(process.env.PUBLIC_URL).origin + '/';
const rating = v => Number.isInteger(v) && v >= 1 && v <= 10;
let pending = Promise.resolve();
async function save(d) {
  const ids = await api.get({spreadsheetId,range:tab+'!U2:U'});
  if(ids.data.values?.some(row=>row[0]===d.cid)) return;
  const row = Array(24).fill('');
  row[0]=new Date().toISOString(); row[4]=d.a1; row[14]=d.b4;
  row[20]=d.cid; row[21]=d.comment.trim(); row[22]=d.table; row[23]=d.c1.trim();
  await api.append({spreadsheetId,range:tab+'!A:X',valueInputOption:'RAW',insertDataOption:'INSERT_ROWS',requestBody:{values:[row]}});
}
http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  function send(code,type,value){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(value);}
  try {
    if(req.method==='GET' && Object.hasOwn(files,path))return send(200,'text/html; charset=utf-8',await readFile(new URL('./public/'+files[path]+'.html',import.meta.url)));
    if(req.method==='GET' && path==='/qr.svg')return send(200,'image/svg+xml',await QRCode.toString(publicUrl,{type:'svg',margin:5}));
    if(req.method==='GET' && path==='/api/results'){
      const {data}=await api.get({spreadsheetId,range:tab+'!A2:O',valueRenderOption:'UNFORMATTED_VALUE'});
      const rows=(data.values||[]).filter(r=>r[0]);
      function mean(col){const v=rows.map(r=>r[col]).filter(rating);return v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length*10)/10:null;}
      return send(200,'application/json',JSON.stringify({count:rows.length,format:mean(4),eff:mean(14),updated:new Date().toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow'})}));
    }
    if(req.method==='POST' && path==='/api/answers'){
      let body='';req.setEncoding('utf8');
      for await(const part of req){body+=part;if(body.length>16000)return send(413,'text/plain','Too large');}
      let d;try{d=JSON.parse(body);}catch{return send(400,'text/plain','JSON');}
      if(!d||![d.table,d.a1,d.b4].every(rating)||typeof d.c1!=='string'||!d.c1.trim()||d.c1.length>2000||typeof d.comment!=='string'||d.comment.length>2000||typeof d.cid!=='string'||!(/^[a-zA-Z0-9-]{3,64}$/).test(d.cid))return send(400,'text/plain','Invalid answer');
      const operation=pending.then(()=>save(d));pending=operation.catch(()=>{});await operation;
      return send(200,'application/json','{"ok":true}');
    }
    send(404,'text/plain','Not found');
  } catch(e){console.error('Request failed',e.code||e.name);send(503,'text/plain','Service unavailable');}
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
