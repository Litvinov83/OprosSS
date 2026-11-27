import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {google} from 'googleapis';
import QRCode from 'qrcode';
const auth = new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']});
const api = google.sheets({version:'v4',auth}).spreadsheets.values;
const spreadsheetId = '1aJ29XYlFSXSMMWtj6FPHlJhuKAYspFSVw2oMd_LKFFA';
const tab = "'Экспресс 27.11 · 10 баллов'";
const files = {'/':'index','/qr':'report','/results':'report'};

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
    if (path === '/dashboard' || path === '/api/dashboard') {
      if (req.method !== 'GET') return send(405,'text/plain','Method not allowed');
      if (path === '/dashboard') return send(200,'text/html; charset=utf-8',dashboardPage);
      const {data} = await api.get({spreadsheetId,range:tab+'!A2:X',valueRenderOption:'FORMATTED_VALUE'});
      const score = value => rating(Number(value)) ? Number(value) : null;
      const records = (data.values || []).filter(r=>r[0]).map(r => ({
        time: r[0], table: score(r[22]) ? String(r[22]) : 'Без номера',
        format: score(r[4]), eff: score(r[14]),
        scaling: r[23] || [r[16],r[17],r[18],r[19]].filter(Boolean).join(' · '),
        comment: r[21] || ''
      }));
      return send(200,'application/json; charset=utf-8',JSON.stringify(records));
    }
    if(req.method==='GET' && Object.hasOwn(files,path))return send(200,'text/html; charset=utf-8',await readFile(new URL('./public/'+files[path]+'.html',import.meta.url)));
    if(req.method==='GET' && path==='/qr.svg')return send(200,'image/svg+xml',await QRCode.toString(new URL('/', 'https://' + req.headers.host).href,{type:'svg',margin:5}));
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

const dashboardPage = "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Итоги стратсессии</title>\n<style>\n*{box-sizing:border-box}body{margin:0;background:#f0f4fa;color:#17283e;font:16px/1.5 system-ui,sans-serif}header{background:#172e56;color:white;padding:28px max(5vw,18px)}main{max-width:1250px;margin:auto;padding:20px}h1,h2,p{margin:0}h2{font-size:19px;margin-bottom:12px}header p{color:#d0e2ff}section,.metric{background:white;border:1px solid #d9e2ee;border-radius:14px;padding:18px;margin-bottom:15px}.cards,.pair{display:grid;gap:12px}.cards{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}.pair{grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))}.metric strong{display:block;font-size:30px;color:#2458a3}.controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px}select,input{font:inherit;padding:8px;border-radius:8px;border:1px solid #adbbcc}.bar{display:grid;grid-template-columns:2ch 1fr 9ch;gap:12px;align-items:center;font-variant-numeric:tabular-nums}.track{background:#edf1f8;height:10px;border-radius:6px}.fill{height:100%;background:#3867c9;border-radius:6px}.pair section+section .fill{background:#008176}table{width:100%;border-collapse:collapse}td,th{text-align:left;border-bottom:1px solid #e3e9f2;padding:8px}.scroll{overflow-x:auto}article{border-top:1px solid #dce4ef;padding:14px 0}article p{white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0}article small{color:#4e647e}#status{font-size:14px}\n</style>\n<header><h1>Итоги стратсессии</h1><p id=\"status\" role=\"status\">Загрузка ответов…</p></header><main>\n<div class=\"controls\"><label>Стол <select id=\"filter\"><option value=\"\">Все столы</option></select></label></div>\n<div id=\"cards\" class=\"cards\"></div><div id=\"charts\" class=\"pair\"></div>\n<section><h2>По столам</h2><div class=\"scroll\"><table><thead><tr><th>Стол</th><th>Ответов</th><th>Формат / 10</th><th>Команда / 10</th></tr></thead><tbody id=\"groups\"></tbody></table></div></section>\n<section><h2>Ответы участников</h2><label>Поиск по тексту <input id=\"search\" type=\"search\" placeholder=\"Слово или фраза\"></label><div id=\"answers\"></div></section></main>\n<script>\nconst byId=id=>document.getElementById(id);\nfunction el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}\nlet rows=[];\nfor(const k of [...Array.from({length:10},(_,i)=>String(i+1)),'Без номера'])byId('filter').add(new Option(k,k));\nfunction avg(items,key){const v=items.map(r=>r[key]).filter(Number.isFinite);return v.length?(v.reduce((a,b)=>a+b,0)/v.length).toLocaleString('ru-RU',{maximumFractionDigits:2}):'—'}\nfunction selection(){return rows.filter(r=>!byId('filter').value||r.table===byId('filter').value)}\nfunction texts(){\n const q=byId('search').value.trim().toLocaleLowerCase('ru');const list=byId('answers');list.replaceChildren();\n const found=selection().filter(r=>[r.scaling,r.comment].some(s=>s.toLocaleLowerCase('ru').includes(q))).reverse();\n list.append(el('p','Показано ответов: '+found.length));\n for(const r of found){const a=el('article');a.append(el('small','Стол: '+r.table+' · Формат: '+(r.format??'—')+' · Команда: '+(r.eff??'—')+' · '+r.time),el('p','Дальнейшее масштабирование: '+(r.scaling||'—')));if(r.comment)a.append(el('p','Комментарий: '+r.comment));list.append(a)}\n}\nfunction render(){\n const items=selection(),cards=byId('cards'),charts=byId('charts'),groups=byId('groups');cards.replaceChildren();charts.replaceChildren();groups.replaceChildren();\n for(const [name,value] of [['Анкет',items.length],['Формат / 10',avg(items,'format')],['Команда / 10',avg(items,'eff')],['О масштабировании',items.filter(r=>r.scaling).length],['Комментариев',items.filter(r=>r.comment).length]]){const card=el('div',null,'metric');card.append(el('span',name),el('strong',value));cards.append(card)}\n for(const [key,title] of [['format','Оценка формата'],['eff','Эффективность команды']]){const box=el('section');box.append(el('h2',title));const total=items.filter(r=>Number.isFinite(r[key])).length;\n for(let i=1;i<=10;i++){const count=items.filter(r=>r[key]===i).length,pct=total?100*count/total:0;const line=el('div',null,'bar'),track=el('div',null,'track'),fill=el('div',null,'fill');fill.style.width=pct+'%';track.append(fill);line.append(el('span',i),track,el('small',count+' · '+Math.round(pct)+'%'));box.append(line)}charts.append(box)}\n for(const opt of Array.from(byId('filter').options).slice(1)){if(byId('filter').value&&opt.value!==byId('filter').value)continue;const sub=items.filter(r=>r.table===opt.value);if(!sub.length&&opt.value==='Без номера')continue;const tr=el('tr');for(const val of [opt.value,sub.length,avg(sub,'format'),avg(sub,'eff')])tr.append(el('td',val));groups.append(tr)}texts()\n}\nasync function load(){try{const res=await fetch('/api/dashboard',{cache:'no-store'});if(!res.ok)throw Error();rows=await res.json();render();byId('status').textContent='Обновлено в '+new Date().toLocaleTimeString('ru-RU')+' · обновление каждые 30 с'}catch{byId('status').textContent='Не удалось обновить данные. Повтор через 30 секунд.'}finally{setTimeout(load,30000)}}\nbyId('filter').onchange=render;byId('search').oninput=texts;load()\n</script></html>\n";
