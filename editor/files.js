'use strict';
const utf = new TextEncoder(), textOf = v=>new TextDecoder().decode(v).replace(/^\uFEFF/,'');
const asBytes = async v=>v instanceof Uint8Array?v:typeof v==='string'?utf.encode(v):new Uint8Array(await v.arrayBuffer());
const copy = obj=>JSON.parse(JSON.stringify(obj));
const esc = v=>String(v??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const safeID = id=>typeof id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id) && !Object.hasOwn(Object.prototype,id);
const token = prefix=>prefix+'_'+Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('');
const fmtSize = n=>n<1024?n+' Б':n<1048576?(n/1024).toFixed(1)+' КБ':(n/1048576).toFixed(1)+' МБ';
const mime = p=>({'jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp','png':'image/png','mp3':'audio/mpeg','mp4':'video/mp4','svg':'image/svg+xml','json':'application/json','css':'text/css','html':'text/html','js':'text/javascript'}[p.split('.').pop().toLowerCase()]||'application/octet-stream');
const assetPath=p=>typeof p==='string' && /^assets\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.(jpe?g|png|webp|mp4|mp3)$/i.test(p)&&!p.split('/').some(v=>v==='..'||v==='.');
const strJson=obj=>JSON.stringify(obj,null,2)+'\n';
const crcTable=Uint32Array.from({length:256},(_,i)=>{let x=i;for(let j=0;j<8;j++)x=(x&1)?(x>>>1)^0xedb88320:x>>>1;return x>>>0});
const knownCrc=new WeakMap();
function checksum(bytes){
  if(knownCrc.has(bytes))return knownCrc.get(bytes);
  let num=0xffffffff;
  for(let i=0;i<bytes.length;i++)num=crcTable[(num^bytes[i])&255]^(num>>>8);
  const c=(num^0xffffffff)>>>0;knownCrc.set(bytes,c);return c;
}
function makeZip(files,type='application/zip'){
  let offset=0,central=0;
  const data=[],dir=[],count=files.size;
  if(count>60000)throw Error('Слишком много файлов для ZIP.');
  const now=new Date(),date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  function block(sig,size,fields){
    const hdr=new Uint8Array(size),dv=new DataView(hdr.buffer);
    dv.setUint32(0,sig,true);
    let at=4;
    for(const [val,sz=2] of fields){if(sz===4)dv.setUint32(at,val,true);else dv.setUint16(at,val,true);at+=sz}
    return hdr;
  }
  for(const [path,value] of files){
    const b=typeof value==='string'?utf.encode(value):value;
    if(!(b instanceof Uint8Array))throw Error('Некорректный файл '+path);
    const name=utf.encode(path),f=[[20],[2048],[0],[time],[date],[checksum(b),4],[b.length,4],[b.length,4],[name.length],[0]];
    const head=block(0x04034b50,30,f),dh=block(0x02014b50,46,[[20],...f,[0],[0],[0],[0,4],[offset,4]]);
    data.push(head,name,b);dir.push(dh,name);central+=dh.length+name.length;offset+=head.length+name.length+b.length;
    if(offset+central>1900000000)throw Error('Для одного архива слишком много данных. Сократите объём медиа.');
  }
  const end=block(0x06054b50,22,[[0],[0],[count],[count],[central,4],[offset,4],[0]]);
  return new Blob([...data,...dir,end],{type});
}
async function unzip(input,limit=1500*1024*1024){
  const b=await asBytes(input),dv=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=n=>dv.getUint16(n,true),u32=n=>dv.getUint32(n,true);
  let end=b.length-22;
  while(end>=Math.max(0,b.length-65557)&&u32(end)!==0x06054b50)end--;
  if(end<0||end<b.length-65557)throw Error('Ожидается ZIP или XLSX без пароля.');
  const count=u16(end+10);let pos=u32(end+16),size=0;const out=new Map();
  if(count>=65535)throw Error('ZIP64 не поддерживается.');
  for(let i=0;i<count;i++){
    if(u32(pos)!==0x02014b50)throw Error('Неверная структура архива.');
    const method=u16(pos+10),len=u32(pos+20),n=u32(pos+24),crc=u32(pos+16),k=u16(pos+28),head=u32(pos+42);
    const path=textOf(b.subarray(pos+46,pos+46+k)).replaceAll('\\','/').replace(/^(?:\.\/)+/,'');
    if(u16(pos+8)&1)throw Error('Снимите пароль с файла.');
    pos+=46+k+u16(pos+30)+u16(pos+32);
    if(!path||path.endsWith('/')||path.startsWith('__MACOSX/'))continue;
    if(path.startsWith('/')||path.split('/').includes('..')||out.has(path))throw Error('Некорректный путь в архиве.');
    if((size+=n)>limit)throw Error('Распакованный файл слишком большой.');
    const start=head+30+u16(head+26)+u16(head+28);
    let raw=b.subarray(start,start+len);
    if(method===8){
      if(typeof DecompressionStream==='undefined')throw Error('Для распаковки откройте редактор в Chrome или Edge либо выберите папку.');
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      raw=new Uint8Array(n);let cursor=0;
      for(;;){const {done,value}=await reader.read();if(done)break;if(cursor+value.length>n){await reader.cancel();throw Error('Ошибка размера файла.')}raw.set(value,cursor);cursor+=value.length}
      if(cursor!==n)throw Error('Сбой распаковки '+path);
    }else if(method!==0)throw Error('Выберите обычный ZIP без пароля.');
    if(raw.length!==n||checksum(raw)!==crc)throw Error('Повреждён файл '+path);
    out.set(path,raw);
  }
  return out;
}
function fileMap(map){
  const roots=[...map.keys()].filter(p=>/(^|\/)(?:project\.json|data\/catalog\.json)$/.test(p));
  if(roots.length!==1)throw Error('Выберите папку site, полный ZIP сайта или проект редактора. Обновление отдельно открыть нельзя.');
  const prefix=roots[0].replace(/(?:project\.json|data\/catalog\.json)$/,'');
  const files=new Map();
  for(const [path,data] of map){
    if(!path.startsWith(prefix))continue;
    const name=path.slice(prefix.length);
    if(assetPath(name)||/^data\/[\w-]+\.json$/.test(name)||['project.json','index.html','app.js','styles.css'].includes(name))files.set(name,data);
  }
  return files;
}
function signature(files){
  return Object.fromEntries([...files].map(([k,b])=>[k,b.length+':'+checksum(b)]));
}
function changeSet(files,base){
  const sign=signature(files);
  return {changed:new Map([...files].filter(([p])=>base[p]!==sign[p])),obsolete:Object.keys(base).filter(p=>assetPath(p)&&!files.has(p))};
}
function getAssetNames(obj,names=new Set()){
  if(typeof obj==='string'&&assetPath(obj))names.add(obj);
  else if(obj && typeof obj==='object')for(const v of Object.values(obj))getAssetNames(v,names);
  return names;
}
function qrUrl(root,stand,sku){
  let u;
  try{u=new URL(root)}catch{throw Error('Сначала укажите полный адрес сайта в настройках.')}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('Укажите адрес сайта без параметров и якоря.');
  u.searchParams.set('stand',stand);
  if(sku)u.searchParams.set('sku',sku);
  return u.href;
}
function qrSvg(url){
  const qr=new QRCode(0,0);
  qr.addData(url);qr.make();
  const n=qr.getModuleCount();let path='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(n+8)*12}" height="${(n+8)*12}" viewBox="0 0 ${n+8} ${n+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black"/></svg>`;
}

