
const el=id=>document.getElementById(id),root=el('workspace');
const paths={
  items:'M4 6l8-4 8 4v12l-8 4-8-4zM4 6l8 4 8-4M12 10v12M8 4l8 4',
  groups:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  specs:'M3 6h7m4 0h7M3 18h3m4 0h11M3 12h12m4 0h2M10 4h4v4h-4zM15 10h4v4h-4zM6 16h4v4H6z',
  stands:'M4 3h16v14H4zM4 8h16M4 13h16M8 17l-2 4m10-4 2 4',
  qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 1v3h3m4-8v1m0 7h-1',
  check:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 13l3 3 5-6',
  excel:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11m6-11v11',
  settings:'M3 3h18v18H3zM8 3v18M12 9h5m-5 5h4',
  release:'M3 15v5h18v-5M12 16V3m-6 6 6-6 6 6',
  open:'M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8z',
  save:'M4 20V4h12l4 4v12zM8 4v6h8V4m-8 16v-6h8v6',
  view:'M2 12Q12 -3 22 12Q12 27 2 12M9 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0',
  undo:'M3 10h12q6 0 6 5t-6 5h-4M9 4l-6 6 6 6',
  add:'M4 12h16M12 4v16',zip:'M5 3h14v18H5zM11 3h2v3h-2zM11 10h2V8h-2zM11 14h2v3h-2z'
};
const names={items:'Товары',groups:'Группы и серии',specs:'Характеристики',stands:'Стенды',qr:'QR-коды',check:'Проверка',excel:'Excel',settings:'Настройки',release:'Выгрузка сайта'};
const icon=k=>paths[k]?`<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`:'';
const brand='<div class="logo"><b>ЭРА</b><div><strong>Стенды</strong><small>Редактор каталога</small></div></div>';
let c,assets,base,source,dirty=false,historyList=[],callbacks=[],page='items',section='card',current='',stand='',qstand='',qsku='',queryText='',groupFilter='',standFilter='',lost='',reportType='any',reportStand='',picked=new Set(),merged=new Set(),cache=new Map(),toastTimer;
const product=id=>c.products.find(x=>x.id===id);
const groups=()=>c.groups.filter(g=>g.id!=='all');
const activeStands=()=>Object.keys(c.stands).filter(k=>!c.stands[k].archived);
const standOptions=(keys=Object.keys(c.stands))=>Object.fromEntries(keys.map(k=>[k,c.stands[k].name+(c.stands[k].archived?' · архив':'')]));
const stamp=()=>new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
function notify(text){const node=el('toast');clearTimeout(toastTimer);node.textContent=text;node.hidden=false;toastTimer=setTimeout(()=>node.hidden=true,5100)}
function updateLabel(){const n=el('status');if(n)n.textContent=dirty?'Есть несохранённые изменения':source;const b=el('undo');if(b)b.disabled=!historyList.length}
function remember(){
  historyList.push(copy(c));if(historyList.length>30)historyList.shift();
  dirty=true;updateLabel();
}
function edit(fn){remember();fn();render()}
function undo(){if(!historyList.length)return;c=historyList.pop();dirty=true;merged.clear();picked.clear();render();notify('Последнее изменение отменено.')}
function go(key){page=key;if(key!=='card')current='';window.scrollTo(0,0);render()}
function showProduct(p,tab='card'){current=p.id;section=tab;go('card')}
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function save(){download(makeZip(projectFiles(c,assets,base)),'ERA-project-'+stamp()+'.zip');dirty=false;source='Проект выгружен';updateLabel();notify('Проверьте загрузку ZIP проекта перед закрытием.')}
function blobFor(p){return new Blob([assets.get(p)],{type:mime(p)})}
function urlFor(p){if(!assetPath(p)||!assets.has(p))return '';if(!cache.has(p))cache.set(p,URL.createObjectURL(blobFor(p)));return cache.get(p)}
const photo=p=>urlFor(p.media.product)?`<img class="pic" src="${urlFor(p.media.product)}" alt="" loading="lazy">`:'<span class="muted">—</span>';
function fail(e){alert(e?.message||String(e))}
async function busy(fn){el('busy').hidden=false;try{await new Promise(r=>setTimeout(r,25));await fn()}catch(err){fail(err)}finally{el('busy').hidden=true}}
function choose(accept,fn,multiple=false,folder=false){
  const input=document.createElement('input');input.type='file';input.multiple=multiple;
  if(folder)input.webkitdirectory=true;else input.accept=accept;
  input.onchange=()=>{if(input.files.length)busy(()=>fn([...input.files]))};input.click();
}
function openPackage(folder){
  if(c&&dirty&&!confirm('Открыть другой каталог? Несохранённые изменения будут потеряны.'))return;
  choose('.zip',async files=>{
    let raw;
    if(folder){raw=new Map();for(const f of files){const path=f.webkitRelativePath||f.name;
      if(/(?:^|\/)(?:project\.json|index\.html|app\.js|styles\.css|data\/[\w-]+\.json|assets\/.+\.(?:mp4|mp3|jpg|jpeg|png|webp))$/i.test(path))raw.set(path,await asBytes(f))}
    }else raw=await unzip(files[0]);
    const data=readPackage(raw);validate(data.catalog,data.assets);
    cache.forEach(url=>URL.revokeObjectURL(url));cache.clear();({catalog:c,assets,base,source}=data);
    current=qsku=queryText=groupFilter=standFilter=lost=reportStand='';stand=qstand=c.defaultStand;reportType='any';
    dirty=false;historyList=[];picked.clear();merged.clear();go('items');
  },folder,folder);
}
const cb=fn=>callbacks.push(fn)-1;
const btn=(label,fn,style='',ico='',disabled=false,title='')=>`<button type="button" class="${style}" data-act="${cb(fn)}" ${disabled?'disabled':''} ${title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':''}>${icon(ico)}${esc(label)}</button>`;
const tag=(t,sty='')=>`<span class="chip ${sty}">${esc(t)}</span>`;
const note=(t,sty='info')=>`<div class="note ${sty}">${esc(t)}</div>`;
const panel=(title,body,more='')=>`<section class="card stack"><div class="line"><h2>${esc(title)}</h2>${more}</div>${body}</section>`;
const heading=(t,d='',actions='')=>`<div class="line title"><div><h1>${esc(t)}</h1>${d?'<p>'+esc(d)+'</p>':''}</div><div class="row">${actions}</div></div>`;
const list=(heads,rows,empty='Ничего не найдено')=>`<div class="sheet"><table><thead><tr>${heads.map(h=>'<th>'+esc(h)+'</th>').join('')}</tr></thead><tbody>${rows||'<tr><td class="empty" colspan="'+heads.length+'">'+esc(empty)+'</td></tr>'}</tbody></table></div>`;
const grid=(body,cl='grid')=>`<div class="${cl}">${body}</div>`;
function input(label,value,onchange,o={}){
  const listener=cb(e=>onchange(e.target.value,e.target)),hook=`data-field="${listener}"`;
  const txt=esc(value),hint=esc(o.placeholder||'');
  const box=o.options?`<select ${hook}>${Object.entries(o.options).map(([v,t])=>`<option value="${esc(v)}" ${String(value)===v?'selected':''}>${esc(t)}</option>`).join('')}</select>`:
    o.area?`<textarea rows="${o.area}" ${hook} placeholder="${hint}">${txt}</textarea>`:
    `<input type="${o.type||'text'}" ${hook} value="${txt}" placeholder="${hint}" ${o.live?'id="search" data-live="1"':''}>`;
  return `<label class="field ${o.cls||''}">${label?'<span>'+esc(label)+'</span>':''}${box}${o.hint?'<small>'+esc(o.hint)+'</small>':''}</label>`;
}
function field(label,obj,key,o={}){
  return input(label,o.value!==undefined?o.value:obj[key]??'',(value,node)=>{
    try{
      const v=o.read?o.read(value):value.trim();
      if(JSON.stringify(v)===JSON.stringify(obj[key]))return;
      remember();obj[key]=v;if(o.after)o.after(v);
      if(o.refresh)render();
    }catch(err){node.value=o.value??obj[key]??'';fail(err)}
  },o);
}
const select=(label,v,options,fn)=>input(label,v,x=>{fn(x);render()},{options});
function check(label,on,fn){return `<label class="check"><input aria-label="${esc(label||'Выбрать')}" type="checkbox" ${on?'checked':''} data-field="${cb(e=>fn(e.target.checked))}">${esc(label)}</label>`}
const flag=(label,obj,key,refresh=false)=>check(label,obj[key],v=>{remember();obj[key]=v;if(refresh)render()});
function arrows(arr,i,m=0,after){
  function move(delta){edit(()=>{const a=arr.splice(i,1)[0];arr.splice(i+delta,0,a);after?.()})}
  return `<div class="rail">${btn('↑',()=>move(-1),'mini','',i<=m,'Выше')}${btn('↓',()=>move(1),'mini','',i>=arr.length-1||i<m,'Ниже')}</div>`;
}
function resetFilters(){groupFilter=standFilter=lost=queryText='';picked.clear();render()}
function welcome(){
  return `<main class="welcome"><section class="start"><div class="intro">${brand}<div><h1>Редактор стендов</h1><p>Товары, фотографии и QR-коды для торговых стендов ЭРА.</p></div><small>Работает локально · Версия 3.0</small></div>
  <div class="stack"><div class="step">Открыть каталог</div><h2>С чего начать</h2><p>При первом запуске выберите папку <b>site</b> рядом с файлом <b>admin.html</b>. Разрешите прочитать файлы из этой папки.</p>
  ${btn('Выбрать папку сайта',()=>openPackage(true),'primary','open')}
  ${btn('Открыть ZIP проекта или сайта',()=>openPackage(false),'','zip')}
  <small>Для продолжения работы откройте последний ZIP проекта. Обработка файлов идёт на вашем компьютере. Редактор ничего не отправляет на сервер.</small></div></section></main>`;
}


function createItem(from){
  const v=prompt('Введите уникальный артикул');if(!v?.trim())return;
  if(c.products.some(p=>codeKey(p.article)===codeKey(v)))throw Error('Этот артикул уже есть в каталоге.');
  const name=prompt('Наименование товара',from?.name||'');if(!name?.trim())return;
  const p=newItem(v,name.trim());
  if(from){
    for(const k of ['kind','shape','summary','chips','attributes','series'])if(from[k]!=null)p[k]=copy(from[k]);
    setGroups(p,groupsOf(from));
  }
  remember();c.products.push(p);showProduct(p);notify('Создан черновик. Добавьте фото, выберите стенд и задайте статус.');
}
function removeItem(p){
  if(!confirm('Удалить '+p.article+' из проекта и со всех стендов? Ссылки на товар перестанут открывать его карточку.'))return;
  remember();c.products=c.products.filter(x=>x!==p);
  for(const s of Object.values(c.stands))membership(s,p.id,false);
  for(const x of c.products)for(const k of ['relatedProductIds','manualRelatedIds'])if(x[k])x[k]=x[k].filter(id=>id!==p.id);
  picked.delete(p.id);go('items');
}
function makeSeries(value){
  const targets=c.products.filter(x=>picked.has(x.id));
  const series=value??prompt('Название общей серии. Уточните варианты в карточках товаров.',targets[0]?.series||'');
  if(series===null||(value===undefined&&!series.trim()))return;
  edit(()=>{for(const p of targets){p.series=series.trim();if(!p.series)p.variant='';else if(!p.variant)p.variant=p.attributes.powerW?p.attributes.powerW+' Вт':p.article}picked.clear()});
}
function massBar(){
  if(!picked.size)return '';
  const pick=(title,opts,fn)=>select('', '',{'':title,...opts},v=>{if(!v)return;remember();for(const id of picked)fn(product(id),v);picked.clear()});
  return panel('Выбрано товаров · '+picked.size,grid(
    pick('Добавить в группу',Object.fromEntries(groups().map(g=>[g.id,g.label])),(p,v)=>setGroups(p,[...groupsOf(p),v]))+
    pick('Добавить на стенд',standOptions(),(p,v)=>membership(c.stands[v],p.id,true))+
    grid(btn('В общую серию',()=>makeSeries(),'','',picked.size<2)+btn('Убрать из серии',()=>makeSeries('')),'row'),'grid3'),btn('Снять выделение',()=>{picked.clear();render()},'link'));
}
function itemsPage(){
  const rows=c.products.filter(p=>(!groupFilter||groupsOf(p).includes(groupFilter))&&(!standFilter||assigned(c,p).includes(standFilter))&&(!lost||(lost==='any'?missing(p).length:lost==='hidden'?!isLive(c,p):missing(p).includes(lost)))&&
    codeKey([p.article,p.id,p.name,p.shortName,p.sku,p.series,p.gtin].join(' ')).includes(codeKey(queryText)));
  const filters=input('Поиск',queryText,v=>{queryText=v;render()},{placeholder:'Артикул, название, серия…',live:true})+
    select('Группа',groupFilter,{'':'Все группы',...Object.fromEntries(groups().map(g=>[g.id,g.label]))},v=>groupFilter=v)+
    select('Стенд',standFilter,{'':'Все стенды',...standOptions()},v=>standFilter=v)+
    select('Отбор',lost,{'':'Все товары',hidden:'Скрытые',any:'Есть пропуски',...Object.fromEntries(Object.entries(missingLabels).map(([k,v])=>[k,'Нет · '+v]))},v=>lost=v)+btn('Сбросить',resetFilters);
  const all=rows.length&&rows.every(p=>picked.has(p.id));
  const tab=list(['','Фото','Товар','Группы','Стенды','Отзывы','Показ'],rows.map(p=>{
    const a=content(p),live=isLive(c,p);
    return `<tr><td>${check('',picked.has(p.id),on=>{if(on)picked.add(p.id);else picked.delete(p.id);render()})}</td><td>${photo(p)}</td>
    <td>${btn(p.shortName||p.name||p.article,()=>showProduct(p),'link')}<small>${esc([p.article,p.series].filter(Boolean).join(' · '))}</small></td>
    <td>${esc(groupsOf(p).map(k=>c.groups.find(g=>g.id===k)?.label||k).join(', ')||'—')}</td><td>${assigned(c,p).length}</td>
    <td>${a.text} текст. <small>${a.video} видео</small></td><td>${tag(live?'К показу':isActive(c,p)?'Без стенда':statusOptions[p.status],live?'ok':'')}</td></tr>`;
  }).join(''));
  return heading('Товары','Всего '+c.products.length+' · К показу '+c.products.filter(p=>isLive(c,p)).length,btn('Excel',()=>go('excel'),'','excel')+btn('Добавить товар',()=>createItem(),'primary','add'))+
    grid(grid(filters,'filters')+massBar()+`<div class="line">${check('Выбрать все показанные',all,on=>{for(const p of rows)if(on)picked.add(p.id);else picked.delete(p.id);render()})}<small>Найдено · ${rows.length}</small></div>`+tab,'stack');
}
function infoTab(p){
  const fields=field('Артикул',p,'article',{read:v=>v.trim()})+field('Модель',p,'sku')+field('Полное наименование',p,'name',{cls:'span'})+field('Краткое название',p,'shortName')+field('GTIN',p,'gtin')+
    field('Статус',p,'status',{options:statusOptions,refresh:true})+field('Тип товара',p,'kind',{options:{grow_light:'Светильник',accessory:'Аксессуар'}})+
    field('Форма',p,'shape',{options:stockShapes})+field('Метки через |',p,'chips',{value:p.chips.join(' | '),read:splitList})+
    field('Описание',p,'summary',{area:3,cls:'span'})+
    field('Общая серия',p,'series',{placeholder:'Название для объединения моделей'})+field('Вариант',p,'variant',{placeholder:'Например, 15 Вт или 1,2 м'});
  const g=groups().map(g=>check(g.label,groupsOf(p).includes(g.id),v=>{remember();setGroups(p,v?[...groupsOf(p),g.id]:groupsOf(p).filter(k=>k!==g.id))})).join('');
  const st=Object.entries(c.stands).map(([k,s])=>check(s.name+(s.archived?' · архив':''),s.uniqueProductIds.includes(p.id),v=>{remember();membership(s,p.id,v)})).join('');
  return panel('Информация о товаре',grid(fields),tag('ID · '+p.id))+
    grid(panel('Группы',g||'Создайте группу товаров.')+panel('Стенды',st))+
    note('В одну серию входят товары с одинаковым названием серии. Укажите различия в поле «Вариант». Черновики и архивные товары скрыты на всех стендах.')+
    grid(btn('Создать копию',()=>createItem(p))+btn('Удалить товар',()=>removeItem(p),'danger'),'row');
}
function attrTab(p){
  return ['main','more','hide'].map((key,i)=>{
    const rows=c.attributes.filter(d=>d.section===key).map(d=>field(d.label+(d.unit?' · '+d.unit:''),p.attributes,d.key,{value:attrText(d,p.attributes[d.key]),read:v=>attrValue(d,v),
      placeholder:({list:'Значения через |',num:'Число',range:'220–240'})[d.type]||'',options:d.type==='bool'?{'':'Не задано','Да':'Да','Нет':'Нет'}:undefined})).join('');
    return rows?panel(['Основные характеристики','Дополнительные','Скрыты на сайте'][i],grid(rows)):''}).join('');
}
function upload(kind,apply,multi=false){
  const formats={image:'.jpg,.jpeg,.png,.webp',audio:'.mp3',video:'.mp4'};
  choose(formats[kind],async files=>{
    const incoming=[];
    for(const file of files){
      const ext=file.name.split('.').pop().toLowerCase(),path='assets/editor/'+token(kind)+'.'+ext;
      const bytes=await asBytes(file);
      if(!mime(path).startsWith(kind+'/')||!validMedia(path,bytes))throw Error('Проверьте формат файла «'+file.name+'». Подходят '+formats[kind]);
      incoming.push([path,bytes]);
    }
    remember();for(const [p,b] of incoming)assets.set(p,b);apply(incoming.map(v=>v[0]));render();
  },multi);
}
function mediaBox(label,obj,k,kind='image',after,extra=''){
  const path=obj[k],url=urlFor(path);
  const body=!url?`<div class="drop">${path?'Файл не найден':kind==='image'?'JPG · PNG · WEBP':kind==='video'?'MP4':'MP3'}</div>`:kind==='image'?`<img class="media" alt="${esc(label)}" src="${url}">`:kind==='video'?`<video class="media" src="${url}" controls playsinline preload="metadata"></video>`:`<audio src="${url}" controls preload="metadata"></audio>`;
  const set=v=>{if(v)obj[k]=v;else delete obj[k];after?.(v)};
  return `<div class="tile stack"><strong>${esc(label)}</strong>${body}${path?`<small title="${esc(path)}">${esc(path.split('/').pop())} · ${fmtSize(assets.get(path)?.length||0)}</small>`:''}<div class="row">${btn(path?'Заменить':'Добавить',()=>upload(kind,([v])=>set(v)),'mini')+ (path?btn('Убрать',()=>edit(()=>set('')),'mini danger'):'')}</div>${extra}</div>`;
}
function imagesTab(p){
  const m=p.media,a=m.gallery;
  const gallery=a.map((path,i)=>`<div class="tile stack">${urlFor(path)?`<img class="media" src="${urlFor(path)}" alt="Фото ${i+1}">`:'Файл не найден'}<div class="line">${arrows(a,i)}${btn('Убрать',()=>edit(()=>a.splice(i,1)),'mini danger')}</div>${btn('Заменить',()=>upload('image',([v])=>a[i]=v),'mini')}</div>`).join('');
  const light=m.light?grid(mediaBox('Выключен',m.light,'off')+mediaBox('Включён',m.light,'on'))+(p.kind==='grow_light'?flag('Показывать переключатель света в карточке',m.light,'show'):''):btn('Добавить пару фотографий',()=>edit(()=>m.light={kind:'photo',show:true}));
  const details=(m.construction||[]).map((obj,i)=>panel('Деталь '+(i+1),grid(mediaBox('Оригинал',obj,'original')+mediaBox('Иллюстрация',obj,'image'))+field('Подпись',obj,'label'),btn('Убрать',()=>edit(()=>m.construction.splice(i,1)),'mini danger'))).join('');
  return panel('Фотографии',grid(mediaBox('Основное фото',m,'product')+mediaBox('Фото упаковки',m,'package','image',v=>p.purchase.showPackage=!!v,flag('Показывать на сайте',p.purchase,'showPackage'))+mediaBox('Обложка модели',m,'cover'),'grid3'))+
    panel('Галерея · '+a.length,grid(gallery,'tiles')+'<small>Порядок фотографий можно менять стрелками. Первое фото галереи используется в карусели.</small>',btn('Добавить фото',()=>upload('image',paths=>a.push(...paths),true),'','add'))+
    panel('Свет и монтаж',light+grid(mediaBox('Монтаж',m,'installation')+mediaBox('Крупный план',m,'detail')))+
    panel('Конструкция',details,btn('Добавить деталь',()=>edit(()=>{(m.construction??=[]).push({id:token('detail'),label:'Деталь'})}),'','add'));
}
function soundTab(p){
  const a=p.media.audio;
  return panel('Аудиогид',mediaBox('Запись',a,'src','audio',()=>delete a.durationSec)+field('Длительность, с',a,'durationSec',{read:v=>attrValue({type:'num',label:'Длительность'},v),hint:'Длительность для подписи до начала воспроизведения.'})+field('Расшифровка',a,'transcript',{area:7}));
}
function reviewsTab(p){
  const add=kind=>edit(()=>{p.reviews.unshift({kind,id:token('rev'),title:'',quote:''});syncReview(p)});
  return grid(btn('Текстовый отзыв',()=>add('text'),'','add')+btn('Видеоотзыв',()=>add('video'),'','add'),'row')+
    (p.reviews.length?p.reviews.map((r,i)=>{
      const isVideo=r.kind==='video';
      return panel((isVideo?'Видео':'Текст')+' · '+(i+1),grid(
        field('Заголовок',r,'title')+field('Дата',r,'date',{type:'date'})+field('Автор',r,'author')+field('Оценка от 1 до 5',r,'rating',{read:v=>attrValue({type:'num',label:'Оценка'},v)})+
        field('Текст отзыва',r,'quote',{area:3,cls:'span'})+(isVideo?mediaBox('Видео',r,'src','video')+mediaBox('Обложка',r,'poster'):'')),
        grid(arrows(p.reviews,i)+btn('Удалить',()=>{if(confirm('Удалить отзыв?'))edit(()=>{p.reviews.splice(i,1);syncReview(p)})},'mini danger'),'row'))
    }).join(''):note('К этой модели ещё не добавлены отзывы.'));
}
function relatedTab(p){
  const auto=!Array.isArray(p.manualRelatedIds);
  return panel('Совместимые товары',check('Определять совместимость автоматически',auto,v=>edit(()=>{if(v)delete p.manualRelatedIds;else p.manualRelatedIds=[...(p.relatedProductIds||[])]}))+
    (auto?'<p>Сайт подберёт совместимые товары из ассортимента стенда.</p>':grid(c.products.filter(x=>x.id!==p.id).map(x=>check(x.article+' · '+(x.shortName||x.name),p.manualRelatedIds.includes(x.id),v=>{remember();p.manualRelatedIds=v?[...p.manualRelatedIds,x.id]:p.manualRelatedIds.filter(id=>id!==x.id)})).join(''))));
}
function detailPage(){
  const p=product(current);
  const tabs={card:['Карточка',infoTab],images:['Фото и упаковка',imagesTab],attr:['Характеристики',attrTab],audio:['Аудиогид',soundTab],reviews:['Отзывы',reviewsTab],related:['Совместимость',relatedTab]};
  return heading(p.article||'Новый товар',p.name,btn('К списку',()=>go('items'))+btn('Готово',()=>go('items'),'dark'))+
    grid(grid(Object.entries(tabs).map(([key,[label]])=>btn(label,()=>{section=key;render()},key===section?'active':'')).join(''),'tabs')+tabs[section][1](p),'stack');
}


function groupsPage(){
  const add=()=>{const name=prompt('Название новой группы');if(name?.trim())edit(()=>c.groups.push({id:token('group'),label:name.trim()}))};
  const merge=target=>{
    const ids=[...merged];if(ids.length<2)return;
    const g=c.groups.find(x=>x.id===target);
    if(confirm('Перенести товары из выбранных групп в «'+g.label+'» и удалить остальные выбранные группы?'))edit(()=>{mergeGroups(c,ids,target);merged.clear();groupFilter=''});
  };
  const rows=c.groups.map((g,i)=>{
    const total=c.products.filter(p=>groupsOf(p).includes(g.id)).length,all=g.id==='all';
    return `<tr><td>${all?'':check('',merged.has(g.id),v=>{if(v)merged.add(g.id);else merged.delete(g.id);render()})}</td><td>${field('',g,'label')}</td><td>${all?c.products.length:total}</td><td>${all?'':arrows(c.groups,i,1)}</td><td>${all?'Общая вкладка':merged.size>1&&merged.has(g.id)?btn('Объединить сюда',()=>merge(g.id),'mini dark'):btn('Удалить',()=>{if(confirm('Удалить пустую группу?'))edit(()=>{c.groups.splice(i,1);merged.delete(g.id);groupFilter=''})},'mini danger','',!!total,'Удалить пустую группу')}</td></tr>`;
  }).join('');
  const series=new Set(c.products.map(p=>p.series).filter(Boolean));
  const rows2=[...series].map(s=>{
    const members=c.products.filter(p=>p.series===s);
    const rename=()=>{const v=prompt('Новое название серии',s);if(v?.trim())edit(()=>members.forEach(p=>p.series=v.trim()))};
    return `<tr><td><strong>${esc(s)}</strong></td><td>${members.map(p=>btn(p.article+' · '+(p.variant||'уточнить вариант'),()=>showProduct(p),'link')).join(' ')}</td><td>${btn('Переименовать',rename,'mini')}</td><td>${btn('Разъединить',()=>{if(confirm('Показать модели серии по отдельности?'))edit(()=>members.forEach(p=>{p.series='';p.variant=''}))},'mini danger')}</td></tr>`;
  }).join('');
  return heading('Группы и серии','Группы задают вкладки каталога. Серии объединяют варианты товара.',btn('Добавить группу',add,'primary','add'))+grid(
   note('Для объединения отметьте две или более группы, затем нажмите «Объединить сюда» в строке итоговой группы.')+
   list(['','Группа','Товаров','Порядок','Действие'],rows)+
   panel('Серии товаров','<p>Для создания серии отметьте несколько товаров в списке и нажмите «В общую серию». В карточке каждого товара укажите его вариант.</p>'+list(['Серия','Модели','',''],rows2,'Серий пока нет'),btn('Выбрать товары',()=>go('items'))),'stack');
}
function specsPage(){
  function add(){
    const label=prompt('Название новой характеристики');if(!label?.trim())return;
    edit(()=>c.attributes.unshift({key:token('attr'),label:label.trim(),unit:'',section:'main',type:'text'}));
    notify('Выберите тип данных и единицу измерения до заполнения характеристики.');
  }
  const rows=c.attributes.map((d,i)=>{
    const n=c.products.filter(p=>p.attributes[d.key]!=null&&p.attributes[d.key]!=='').length;
    const builtin=preset.some(x=>x.key===d.key);
    return `<tr><td>${arrows(c.attributes,i)}</td><td style="min-width:200px">${field('',d,'label')}</td><td>${field('',d,'unit')}</td><td>${n||builtin?esc(attrNames[d.type]):field('',d,'type',{options:attrNames})}</td><td>${field('',d,'section',{options:{main:'Основная',more:'Подробнее',hide:'Скрыть'}})}</td><td>${n}</td><td>${builtin?'':btn('Удалить',()=>{if(confirm('Удалить характеристику у всех товаров, включая заполненные значения?'))edit(()=>{c.attributes.splice(i,1);for(const p of c.products)delete p.attributes[d.key]})},'mini danger')}</td></tr>`;
  }).join('');
  return heading('Характеристики','Название, единицы и порядок действуют для всего каталога.',btn('Добавить',add,'primary','add'))+
    grid(note('Значения заполняются в карточках товаров или через Excel. Тип можно выбрать для новой незаполненной характеристики. После изменения структуры скачайте свежую книгу.')+
    list(['Порядок','Наименование','Единица','Тип','На сайте','Заполнено',''],rows),'stack');
}
function newStand(copyFrom){
  const key=prompt('Код для QR-ссылки. Используйте латинские буквы, цифры и дефис.',copyFrom?copyFrom+'-2':'');if(!key)return;
  if(!safeID(key)||Object.hasOwn(c.stands,key)||c.retiredStands.includes(key))throw Error('Введите свободный код без пробелов. Архивные коды сохраняются за прежними стендами.');
  const name=prompt('Название стенда',copyFrom?c.stands[copyFrom].name+' 2':'');if(!name?.trim())return;
  edit(()=>{const s=copyFrom?copy(c.stands[copyFrom]):{uniqueProductIds:[],uniqueCount:0};s.name=name.trim();delete s.archived;c.stands[key]=s;stand=key});
}
function standsPage(){
  if(!Object.hasOwn(c.stands,stand))stand=Object.keys(c.stands)[0];
  const s=c.stands[stand];
  const top=heading('Стенды','У каждого стенда свой адрес и свой состав товаров.',btn('Создать стенд',()=>newStand(),'primary','add'));
  if(!s)return top;
  const tabs=grid(Object.entries(c.stands).map(([id,t])=>btn(t.name+' · '+activeIds(c,t).length+(t.archived?' · архив':''),()=>{stand=id;render()},stand===id?'active':'')).join(''),'tabs');
  const pin=stand===c.defaultStand;
  const actions=btn('Сделать основным',()=>edit(()=>c.defaultStand=stand),'mini','',s.archived||c.defaultStand===stand)+
    btn('Копировать',()=>newStand(stand),'mini')+btn(s.archived?'Восстановить':'В архив',()=>{
      if(s.archived||confirm('Скрыть стенд на сайте? При переходе по QR появится сообщение о недоступности стенда.'))edit(()=>s.archived=!s.archived)
    },'mini','',pin&&!s.archived)+
    btn('Удалить',()=>{if(confirm('Удалить стенд и его состав? Товары сохранятся. QR-код этого стенда перестанет открывать каталог.'))edit(()=>{c.retiredStands.push(stand);delete c.stands[stand];stand=c.defaultStand;standFilter=reportStand=''})},'mini danger','',pin);
  const title=grid(field('Название',s,'name')+grid(tag('Код · '+stand)+(c.defaultStand===stand?tag('Основной','ok'):'')+btn('QR-код',()=>{qstand=stand;qsku='';go('qr')},'mini','qr',!!s.archived),'row'));
  const ids=s.uniqueProductIds;
  const rows=[...ids.map(product).filter(Boolean),...c.products.filter(p=>!ids.includes(p.id))].map(p=>{
    const n=ids.indexOf(p.id),on=n>=0;
    return `<tr><td>${check('',on,v=>edit(()=>membership(s,p.id,v)))}</td><td>${photo(p)}</td><td>${esc(p.article)}</td><td>${btn(p.shortName||p.name,()=>showProduct(p),'link')}</td><td>${!isActive(c,p)?tag(statusOptions[p.status]):on?tag('В составе','ok'):'—'}</td><td>${on?arrows(ids,n,0,()=>s.manualOrder=true):''}</td></tr>`;
  }).join('');
  const setAll=on=>{if(on||confirm('Снять отметки у всех товаров стенда?'))edit(()=>{for(const p of c.products)membership(s,p.id,on)})};
  return top+grid(tabs+panel('Параметры стенда',title+grid(actions,'row'),tag('К показу · '+(s.archived?0:activeIds(c,s).length)))+
    grid(flag('Ручной порядок вместо сортировки по видеоотзывам',s,'manualOrder',true)+grid(btn('Добавить все',()=>setAll(true),'mini')+btn('Убрать все',()=>setAll(false),'mini'),'row'),'line')+
    list(['Показ','Фото','Артикул','Наименование','Статус','Порядок'],rows),'stack');
}
function settingsPage(){
  return heading('Настройки','Параметры сайта и оформление витрины.')+grid(panel('Адрес для QR-кодов',
    field('Полный адрес папки сайта',c,'publicUrl',{placeholder:'https://example.ru/stands/',hint:'Укажите будущий адрес со слешем в конце, без параметров, например https://example.ru/stands/.'})+grid(btn('Открыть QR-коды',()=>go('qr'),'','qr'),'row'))+
    panel('Оформление',grid(grid(field('Название вкладки',c,'project')+field('Подпись у логотипа',c.copy,'brand')+field('Подзаголовок',c.copy,'tag'),'stack')+mediaBox('Логотип',c.commonMedia,'logo'))+
    field('Заголовок каталога',c.copy,'heading')+field('Текст под заголовком',c.copy,'lead',{area:2})),'stack');
}
function qrPage(){
  const keys=activeStands();
  if(!keys.includes(qstand))qstand=keys[0];
  if(!qstand)return note('Создайте активный стенд.','warn');
  const ids=activeIds(c,c.stands[qstand]);
  if(!ids.includes(qsku))qsku='';
  const form=select('Стенд',qstand,standOptions(keys),v=>{qstand=v;qsku=''})+
    select('Куда ведёт код',qsku,{'':'Весь стенд',...Object.fromEntries(ids.map(id=>[id,product(id).article+' · '+(product(id).shortName||product(id).name)]))},v=>qsku=v);
  let link,svg;
  try{link=qrUrl(c.publicUrl,qstand,qsku);svg=qrSvg(link)}catch(err){return heading('QR-коды')+panel('Адрес сайта',note(err.message||'Сократите адрес сайта.','warn')+grid(btn('Задать адрес',()=>go('settings'),'primary','settings'),'row'))}
  const name='ERA-'+qstand+(qsku?'-'+qsku:'');
  function batch(withItems){
    const files=new Map();
    for(const k of keys){
      files.set(k+'/stand.svg',qrSvg(qrUrl(c.publicUrl,k)));
      if(withItems)for(const id of activeIds(c,c.stands[k]))files.set(k+'/items/'+id+'.svg',qrSvg(qrUrl(c.publicUrl,k,id)));
    }
    download(makeZip(files),'ERA-QR-'+stamp()+'.zip');
  }
  return heading('QR-коды','Коды создаются на этом компьютере.',btn('Изменить адрес',()=>go('settings'),'','settings'))+
    grid(panel('Назначение',form+`<div class="note info"><code>${esc(link)}</code></div>`+note('Перед печатью проверьте ссылку на телефоне после загрузки сайта. Сохраните тот же адрес и код стенда при следующих публикациях.','warn'))+
      panel('Предпросмотр',grid(svg,'qr')+btn('Скачать SVG',()=>download(new Blob([svg],{type:'image/svg+xml'}),name+'.svg'),'primary')))+
    '<br>'+panel('Массовая выгрузка',grid(btn('Все стенды',()=>batch(false),'','zip')+btn('Стенды и все товары',()=>batch(true),'','zip'),'row'));
}


function alerts(result){
  return [['errors','Ошибки публикации','bad'],['warnings','Предупреждения','warn']].map(([key,title,style])=>{
    const a=result[key];if(!a.length)return '';
    return `<details open class="note ${style}"><summary>${title} · ${a.length}</summary>${a.map(v=>`<div>${product(v.id)?btn(v.message,()=>showProduct(product(v.id)),'link'):esc(v.message)}</div>`).join('')}</details>`;
  }).join('')||note('Структура каталога и ссылки на файлы прошли проверку.','ok');
}
function reportPage(){
  const data=validate(c,assets),pool=c.products.filter(p=>!reportStand||assigned(c,p).includes(reportStand));
  const rows=pool.filter(p=>!reportType||reportType==='any'&&missing(p).length||missing(p).includes(reportType));
  const stats=Object.entries(missingLabels).map(([k,t])=>`<button class="stat ${reportType===k?'active':''}" data-act="${cb(()=>{reportType=k;render()})}"><small>${esc(t)}</small><b>${pool.filter(p=>!content(p)[k]).length}</b></button>`).join('');
  return heading('Проверка','Ошибки блокируют выгрузку сайта. Предупреждения и необязательные материалы можно исправить позже.',btn('Отчёт по всем товарам',()=>download(exportBook(c,true),'ERA-report-'+stamp()+'.xlsx'),'','excel'))+
    grid(alerts(data)+grid('<h2>Сколько карточек без материала</h2>'+select('',reportStand,{'':'Все стенды',...standOptions()},v=>reportStand=v),'line')+
    grid(stats,'stats')+grid(`<strong>Карточки · ${rows.length} из ${pool.length}</strong>`+select('',reportType,{'':'Все карточки',any:'Любой пропуск',...missingLabels},v=>reportType=v),'line')+
    list(['Артикул','Наименование','Фото','Галерея','Упаковка','Аудиогид','Текст','Видео'],rows.map(p=>{
      const a=content(p);
      return `<tr><td>${btn(p.article,()=>showProduct(p),'link')}</td><td>${esc(p.shortName||p.name)}</td>${Object.entries(a).map(([k,val])=>`<td>${val?tag(val===true?'Да':val,'ok'):btn('Нет',()=>showProduct(p,({audio:'audio',text:'reviews',video:'reviews'})[k]||'images'),'mini warn')}</td>`).join('')}</tr>`;
    }).join(''),'Пропусков по выбранным условиям нет.'),'stack');
}
function loadXlsx(){
  choose('.xlsx',async ([file])=>{
    const sheets=await readSheets(file),next=importBook(c,sheets);
    if(JSON.stringify(next.catalog)===JSON.stringify(c))return notify('Изменений в книге нет.');
    const {errors}=validate(next.catalog,assets);
    const msg=['Изменено карточек — '+next.changed+', в том числе новых — '+next.added+'.',
      next.articles.slice(0,10).join(', ')+(next.articles.length>10?'…':''),'Групп — '+groupsCount(next.catalog)+'. Стендов — '+Object.keys(next.catalog.stands).length+'.',
      errors.length?'Обнаружено ошибок — '+errors.length+'. '+errors.slice(0,3).map(e=>e.message).join('\n'):'Проверка пройдена.',
      'Применить изменения из книги? Данные из файла заменят значения в совпавших строках.'].filter(Boolean).join('\n\n');
    if(confirm(msg)){remember();c=next.catalog;merged.clear();picked.clear();go('check');notify('Импорт завершён. Его можно отменить одной кнопкой.')}
  });
}
function groupsCount(catalog){return catalog.groups.filter(g=>g.id!=='all').length}
function excelPage(){
  return heading('Excel','Массовое обновление карточек и состава стендов.')+grid(
    grid(panel('1. Выгрузите каталог','<p>В книге восемь листов с текущими данными. Сохраните ID и названия столбцов, чтобы при импорте сохранились ссылки и связи.</p>'+
      btn('Скачать Excel',()=>download(exportBook(c),'ERA-catalog-'+stamp()+'.xlsx'),'primary','excel'))+
    panel('2. Загрузите изменения','<p>Сохраните файл в формате XLSX. Редактор покажет сводку перед применением. После проверки сохраните проект.</p>'+btn('Выбрать файл XLSX',loadXlsx,'dark','open')))+
    panel('Что можно менять',list(['Лист','Правила заполнения'],[
      ['Товары','Новая строка с уникальным артикулом и пустым ID создаст черновик, если статус не указан. Для скрытия укажите «В архиве». Для публикации укажите «Опубликован».'],
      ['Состав','Да или Нет в колонках с кодами стендов. Для новых стендов сначала добавьте их в редакторе и выгрузите книгу ещё раз.'],
      ['Характеристики','Одна колонка на характеристику. Диапазон записывается как 220–240, список через |. Единицы заданы в заголовке.'],
      ['Разделы и Стенды','Названия и новые строки с уникальным кодом. Существующие коды сохраняйте. Группу для товара можно указать по названию или коду.'],
      ['Медиа','Пути к файлам проекта, текст аудиогида и длительность. Новые фото, видео и аудио сначала добавьте через карточку.'],
      ['Отзывы','Одна строка на отзыв. Для нового оставьте ID отзыва пустым. Для удаления укажите Да в последней колонке.'],
      ['Контроль','Сводка наличия материалов. Лист обновляется при выгрузке и не участвует в импорте.']
    ].map(a=>'<tr><td><strong>'+a[0]+'</strong></td><td>'+a[1]+'</td></tr>').join('')))+
    note('Используйте последнюю выгрузку. Отсутствующие строки сохраняются, пустая ячейка может очистить поле. Вставляйте значения без формул. Для нескольких групп и меток используйте разделитель |.','warn'),'stack');
}
const sizeOf=files=>fmtSize([...files.values()].reduce((s,v)=>s+v.length,0));
function releasePage(){
  const result=validate(c,assets),blocked=!!result.errors.length;
  const files=buildFiles(c,assets),{changed,obsolete}=changeSet(files,base);
  const oldSite=!Object.hasOwn(base,'data/products.json');
  function mark(){
    if(!confirm('Содержимое сайта уже загружено на сервер и проверено? Текущая версия станет основой сравнения для следующих обновлений.'))return;
    base=signature(files);dirty=true;save();render();
  }
  const action=(files,name)=>()=>download(makeZip(files),'ERA-'+name+'-'+stamp()+'.zip');
  return heading('Выгрузка сайта','Архивы сохраняются на компьютере. Загрузку на сервер вы выполняете самостоятельно.')+
    grid(alerts(result)+(blocked?grid(btn('Перейти к проверке',()=>go('check'),'','check'),'row'):'')+
    grid(panel('Весь сайт','<p>Для первой публикации и полной замены. Включает страницы, данные и используемые медиафайлы.</p><strong>'+files.size+' файлов · '+sizeOf(files)+'</strong>'+btn('Скачать сайт',action(files,'site'),'primary','zip',blocked))+
    panel('Только изменения','<p>Для обновления уже загруженной версии. Пути совпадают с папками на сервере.</p><strong>'+changed.size+' файлов · '+sizeOf(changed)+'</strong>'+btn('Скачать обновление',action(changed,'update'),'dark','zip',blocked||!changed.size||oldSite)))+
    (oldSite?note('Для перехода на новый формат сначала загрузите весь сайт.','warn'):'')+
    (changed.size?`<details class="card"><summary>Изменённые и новые файлы · ${changed.size}</summary>${[...changed].map(([p,b])=>`<div class="line"><code>${esc(p)}</code><small>${fmtSize(b.length)}</small></div>`).join('')}</details>`:note('По сравнению с сохранённой основой файлы сайта не изменились.'))+
    (obsolete.length?panel('Больше не используются · '+obsolete.length,'<p>После проверки публикации эти файлы можно отдельно убрать с сервера. Архив обновления сам их не удаляет.</p>'+grid(btn('Скачать список',()=>download(new Blob([obsolete.join('\r\n')],{type:'text/plain;charset=utf-8'}),'ERA-unused-'+stamp()+'.txt')),'row')):'')+
    panel('После загрузки на сервер','<ol><li>Сохраните резервную копию. Распакуйте архив и перенесите содержимое в папку сайта с сохранением путей.</li><li>Проверьте адреса и QR-коды на телефоне. Нажмите кнопку ниже, пока в редакторе открыта та же версия.</li><li>Сохраните полученный ZIP проекта. Откройте его при следующем запуске редактора.</li></ol>'+
      grid(btn('Отметить опубликованным и сохранить проект',mark,'','save',blocked),'row')+note('Кнопка запоминает текущую версию для сравнения. ZIP проекта содержит и скрытые товары. Храните его отдельно от сайта.','warn')),'stack');
}


// Песочница получает данные и медиа. Для показа используем только встроенный шаблон.
function receivePreview(){
  window.addEventListener('message',function start(e){
    if(e.source!==window.parent||e.data?.mode!=='era-preview')return;
    window.removeEventListener('message',start);
    const urls=Object.create(null);
    for(const [path,file] of e.data.files)urls[path]=URL.createObjectURL(file);
    window.__ERA_LOCAL={catalog:e.data.catalog,search:e.data.search,urls};
    const script=document.createElement('script');script.type='module';script.textContent=e.data.ui;document.body.appendChild(script);
  });
}
let previewUrl;
function previewSite(){
  const p=page==='card'?product(current):null;
  if(p&&!isLive(c,p))return notify('Для предпросмотра товара выберите статус публикации и добавьте его на активный стенд.');
  const key=p?assigned(c,p).find(k=>!c.stands[k].archived):page==='stands'?stand:page==='qr'?qstand:c.defaultStand;
  if(!Object.hasOwn(c.stands,key)||c.stands[key].archived)return notify('Выберите активный стенд.');
  const catalog=publicCatalog(c);
  const search=new URLSearchParams({stand:key});if(p)search.set('sku',p.id);else if(page==='qr'&&qsku)search.set('sku',qsku);
  const html=TEMPLATE['index.html'].replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+TEMPLATE['styles.css']+'</style>')
    .replace(/<script type="module"[^>]*><\/script>/,'').replaceAll('./assets/brand/era_logo.webp','data:,')
    .replace('</body>',()=>'<script>('+receivePreview.toString()+')()</script></body>');
  const frame=document.createElement('iframe');frame.title='Предпросмотр витрины';frame.setAttribute('sandbox','allow-scripts');
  previewUrl=URL.createObjectURL(new Blob([html],{type:'text/html'}));
  frame.onload=()=>{
    const files=[...getAssetNames(catalog)].filter(k=>assets.has(k)).map(k=>[k,blobFor(k)]);
    frame.contentWindow.postMessage({mode:'era-preview',catalog,search:search.toString(),files,ui:TEMPLATE['app.js']},'*');
  };
  frame.src=previewUrl;el('frame').replaceChildren(frame);el('viewerTitle').textContent=c.stands[key].name+' · Предпросмотр';el('viewer').showModal();
}
el('closeView').addEventListener('click',()=>el('viewer').close());
el('viewer').addEventListener('close',()=>{el('frame').replaceChildren();if(previewUrl)URL.revokeObjectURL(previewUrl)});
function render(){
  callbacks=[];
  if(!c){root.innerHTML=welcome();return}
  if(page==='card'&&!product(current))page='items';
  const pages={items:itemsPage,card:detailPage,groups:groupsPage,specs:specsPage,stands:standsPage,qr:qrPage,check:reportPage,excel:excelPage,release:releasePage,settings:settingsPage};
  const nav=Object.entries(names).map(([k,label])=>(['items','check'].includes(k)?'<div class="step">'+(k==='items'?'Каталог':'Управление')+'</div>':'')+btn(label,()=>go(k),page===k||k==='items'&&page==='card'?'active':'',k)).join('');
  root.innerHTML=`<aside class="nav">${brand}${nav}<div class="foot"><small>Локальный редактор · 3.0</small>${btn('Открыть другой',()=>{if(!dirty||confirm('Закрыть текущий проект без сохранения изменений?')){cache.forEach(url=>URL.revokeObjectURL(url));cache.clear();dirty=false;c=assets=base=null;historyList=[];render()}},'','open')}</div></aside>
    <div class="body"><header class="top"><div><strong>${esc(c.project)}</strong><small id="status"></small></div>
    <div class="row"><button id="undo" data-act="${cb(undo)}" title="Отменить последнее изменение">${icon('undo')}Отменить</button>${btn('Предпросмотр',previewSite,'','view')}${btn('Сохранить проект',save,'dark','save')}</div></header>
    <main class="main">${pages[page]()}</main></div>`;
  updateLabel();
}
root.addEventListener('click',e=>{
  const target=e.target.closest('button[data-act]');if(!target||target.disabled)return;
  try{callbacks[Number(target.dataset.act)](e)}catch(err){fail(err)}
});
root.addEventListener('change',e=>{
  if(e.target.dataset.field==null||e.target.dataset.live)return;
  try{callbacks[Number(e.target.dataset.field)](e)}catch(err){fail(err)}
});
root.addEventListener('input',e=>{
  if(!e.target.dataset.live||e.isComposing)return;
  const pos=e.target.selectionStart;
  callbacks[Number(e.target.dataset.field)](e);
  const fresh=el('search');fresh.focus();fresh.setSelectionRange(pos,pos);
});
window.addEventListener('beforeunload',event=>{
  if(dirty||document.activeElement?.matches?.('input[data-field]:not([data-live]),textarea[data-field]')&&document.activeElement.value!==document.activeElement.defaultValue){event.preventDefault();event.returnValue=''}
});
render();

