const preset=[
['powerW','Мощность','Вт','num'],['photonFluxUmolS','Фотосинтетический фотонный поток','мкмоль/с','num'],
['photonFluxMethod','Метод расчёта потока'],['colorTemperatureK','Цветовая температура','К','num'],['base','Цоколь или патрон'],
['spectrum','Спектр'],['cableLengthM','Длина кабеля','м','num'],['lengthM','Длина ленты','м','num'],['timer','Таймер'],
['ratedLoadW','Предельная мощность нагрузки','Вт','num'],['maxWeightKg','Предельная масса','кг','num'],['warrantyYears','Гарантия','лет','num'],
['lightColor','Оттенок свечения'],['ra','Индекс цветопередачи Ra'],['panelCount','Количество лепестков','шт.','num'],
['panelRotationMaxDeg','Угол поворота лепестка','°','num'],['ledsPerPanel','Светодиоды на лепестке','шт.','num'],
['ledCount','Количество светодиодов','шт.','num'],['lifetimeHoursRated','Номинальный срок службы','ч','num'],
['voltageV','Напряжение','В','range'],['ip','Степень защиты'],['dimensionsMm','Габариты','мм'],['mounting','Крепление'],['dimmable','Диммирование','','bool'],
['bodyColor','Цвет корпуса'],['recommendedDistanceCm','Расстояние до растений','см','num'],['coverageM2','Площадь освещения','м²','num'],
['netWeightG','Масса нетто','г','num'],['features','Оснащение','','list']
].map(([key,label,unit='',type='text'],i)=>({key,label,unit,type,section:i<12?'main':'more'}));
const defaultCopy={brand:'Ближе к свету',tag:'Помощник у стенда ЭРА',heading:'Что есть на этом стенде',lead:'Выберите модель — внутри фото, аудиогид и отзывы покупателей.'};
const stockShapes={linear:'Линейный',clip:'Прищепка',flood:'Прожектор',strip:'Лента',bulb:'Лампа',kit:'Комплект',fold:'Лепестковая лампа',acc:'Аксессуар'};
const attrNames={num:'Число',text:'Текст',range:'Диапазон',bool:'Да или нет',list:'Список'};
const statusOptions={ready:'Опубликован',pilot_ready:'Пилот',pilot_accessory:'Аксессуар пилота',draft:'Черновик',archived:'В архиве'};
const codeKey=v=>String(v??'').trim().normalize('NFKC').toUpperCase().replace(/^B(?=\d)/,'Б');
const splitList=s=>String(s??'').split('|').map(v=>v.trim()).filter(Boolean);
const yes=v=>v?'Да':'Нет';
const groupsOf=p=>p.groupIds||[p.group].filter(Boolean);
function setGroups(p,ids){p.groupIds=[...new Set(ids)];p.group=p.groupIds[0]||''}
const assigned=(c,p)=>Object.keys(c.stands).filter(k=>c.stands[k].uniqueProductIds.includes(p.id));
const isActive=(c,p)=>!['archived','draft'].includes(p.status)&&c.publicStatuses.includes(p.status);
const isLive=(c,p)=>isActive(c,p)&&assigned(c,p).some(k=>!c.stands[k].archived);
const activeIds=(c,s)=>s.uniqueProductIds.filter(id=>c.products.some(p=>p.id===id&&isActive(c,p)));
function membership(s,id,on){
  if(on&&!s.uniqueProductIds.includes(id))s.uniqueProductIds.push(id);
  if(!on)s.uniqueProductIds=s.uniqueProductIds.filter(v=>v!==id);
  s.uniqueCount=s.uniqueProductIds.length;
}
function mergeGroups(c,ids,target){
  const merged=new Set(ids.filter(id=>id!==target&&id!=='all'));
  if(!c.groups.some(g=>g.id===target&&target!=='all'))throw Error('Выберите итоговую группу.');
  for(const p of c.products)setGroups(p,groupsOf(p).map(id=>merged.has(id)?target:id));
  c.groups=c.groups.filter(g=>!merged.has(g.id));
}
function newItem(article,name){
  return {id:token('sku'),article:codeKey(article),sku:'',kind:'grow_light',shape:'bulb',status:'draft',name,shortName:'',summary:'',chips:[],group:'',groupIds:[],media:{gallery:[],audio:{}},purchase:{showPackage:false},attributes:{},reviews:[],reviewsStatus:'none'};
}
function syncReview(p){if(p.reviews.length)delete p.reviewsStatus;else p.reviewsStatus='none'}
function normalize(c){
  if(!c||!Array.isArray(c.products)||!Array.isArray(c.groups)||!c.stands||!Array.isArray(c.publicStatuses))throw Error('Этот каталог не соответствует формату ЭРА.');
  c.copy={...defaultCopy,...c.copy};c.attributes??=copy(preset);
  c.publicUrl??='';c.commonMedia??={};c.retiredStands??=[];
  for(const p of c.products){
    p.media??={};p.media.gallery??=[];p.media.audio??={};p.purchase??={};p.attributes??={};p.reviews??=[];p.chips??=[];
    setGroups(p,groupsOf(p));
  }
  for(const s of Object.values(c.stands))s.uniqueCount=s.uniqueProductIds.length;
  return c;
}
function readPackage(raw){
  const files=fileMap(raw),assets=new Map([...files].filter(([p])=>assetPath(p)));
  const read=p=>{const f=files.get(p);if(!f)throw Error('Отсутствует '+p);return JSON.parse(textOf(f))};
  if(files.has('project.json')){
    const saved=read('project.json');
    if(saved.format!=='era-editor/3'||!saved.base)throw Error('Неизвестный формат проекта.');
    return {catalog:normalize(saved.catalog),assets,base:saved.base,source:'Проект редактора'};
  }
  if(!files.has('app.js')||!files.has('index.html')||!files.has('styles.css'))throw Error('Выберите папку site или полный архив сайта.');
  const c=read('data/catalog.json');
  if(c.layout==='stands-v3'){
    for(const part of ['groups','stands','products','attributes'])c[part]=read('data/'+part+'.json');
    const reviews=read('data/reviews.json');
    for(const p of c.products)p.reviews=reviews[p.id]||[];
  }
  c.publicUrl=files.has('data/deployment.json')?read('data/deployment.json').publicUrl||'':'';
  return {catalog:normalize(c),assets,base:signature(files),source:'Сайт'};
}
function publicCatalog(source){
  const c=copy(source);
  c.schemaVersion=3;c.layout='stands-v3';
  const hidden=Object.keys(c.stands).filter(k=>c.stands[k].archived);
  c.retiredStands=[...new Set([...c.retiredStands,...hidden])].filter(k=>!c.stands[k]||c.stands[k].archived);
  for(const k of hidden)delete c.stands[k];
  c.products=c.products.filter(p=>isLive(c,p));
  const ids=new Set(c.products.map(p=>p.id));
  for(const p of c.products){
    // Скрытые значения не должны появиться в быстрых подсказках и на фотографиях.
    for(const d of c.attributes)if(d.section==='hide')delete p.attributes[d.key];
    if(p.reviewsStatus==='none')p.reviews=[];
    for(const key of ['relatedProductIds','manualRelatedIds'])if(p[key])p[key]=p[key].filter(id=>ids.has(id));
    if(!p.purchase.showPackage)delete p.media.package;
  }
  if(!ids.has(c.defaultPilotProductId))delete c.defaultPilotProductId;
  for(const s of Object.values(c.stands)){
    s.uniqueProductIds=s.uniqueProductIds.filter(id=>ids.has(id));s.uniqueCount=s.uniqueProductIds.length;
    delete s.archived;
  }
  return c;
}
function buildFiles(c,assets){
  const publicData=publicCatalog(c);
  const allow=getAssetNames(publicData);
  const {products,groups,stands,attributes,publicUrl,...meta}=publicData;
  const reviews=Object.fromEntries(products.map(p=>[p.id,p.reviews]));
  products.forEach(p=>delete p.reviews);
  const out=new Map();
  for(const [name,value] of Object.entries(TEMPLATE))out.set(name,utf.encode(name==='index.html'&&assetPath(c.commonMedia.logo)?value.replaceAll('assets/brand/era_logo.webp',c.commonMedia.logo):value));
  for(const [name,data] of Object.entries({catalog:meta,products,groups,stands,attributes,reviews,deployment:{publicUrl:publicUrl||null,qrByStand:{}}}))out.set('data/'+name+'.json',utf.encode(strJson(data)));
  for(const p of allow)if(assets.has(p))out.set(p,assets.get(p));
  return out;
}
function projectFiles(c,assets,base){
  const out=new Map([['project.json',utf.encode(strJson({format:'era-editor/3',base,catalog:c}))]]);
  for(const p of getAssetNames(c))if(assets.has(p))out.set(p,assets.get(p));
  return out;
}
function content(p){
  const rev=p.reviewsStatus==='none'?[]:p.reviews.filter(r=>!r.isSlot);
  return {photo:!!p.media.product, gallery:p.media.gallery.length,pack:!!(p.media.package&&p.purchase.showPackage),
    audio:!!p.media.audio?.src,text:rev.filter(r=>r.kind==='text'&&r.quote?.trim()).length,video:rev.filter(r=>r.kind==='video'&&r.src).length};
}
const missingLabels={photo:'Главное фото',gallery:'Галерея',pack:'Упаковка',audio:'Аудиогид',text:'Текстовый отзыв',video:'Видеоотзыв'};
function missing(p){const v=content(p);return Object.keys(v).filter(k=>!v[k])}
function attrText(d,v){
  if(v==null)return '';
  if(d.type==='bool')return yes(v);
  if(d.type==='list')return Array.isArray(v)?v.join(' | '):String(v);
  if(d.type==='range')return [v.min,v.max].join('–');
  return v;
}
function boolOf(raw){
  if(['да','1','true','+'].includes(String(raw).trim().toLowerCase()))return true;
  if(['нет','0','false','-',''].includes(String(raw??'').trim().toLowerCase()))return false;
  throw Error('Ожидается «Да» или «Нет».');
}
function attrValue(d,raw){
  if(raw==null||String(raw).trim()==='')return null;
  const str=String(raw).trim();
  if(d.type==='num'){
    const n=Number(str.replace(',','.'));
    if(!Number.isFinite(n)||n<0)throw Error('Проверьте число в поле «'+d.label+'».');return n;
  }
  if(d.type==='range'){
    const m=str.match(/^(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)$/);
    if(!m||Number(m[1].replace(',','.'))>Number(m[2].replace(',','.')))throw Error('Введите диапазон в виде 220–240.');
    return {min:Number(m[1].replace(',','.')),max:Number(m[2].replace(',','.'))};
  }
  if(d.type==='bool')return boolOf(str);
  if(d.type==='list')return splitList(str);
  return str;
}
function validMedia(name,b){
  if(!b?.length||!assetPath(name))return false;
  const start=[...b.slice(0,12)].map(i=>String.fromCharCode(i)).join('');
  if(/\.mp4$/i.test(name))return start.slice(4,8)==='ftyp';
  if(/\.mp3$/i.test(name))return start.startsWith('ID3')||b[0]===255&&(b[1]&224)===224;
  if(/\.webp$/i.test(name))return start.startsWith('RIFF')&&start.endsWith('WEBP');
  if(/\.png$/i.test(name))return b[0]===137&&start.slice(1,4)==='PNG';
  return b[0]===255&&b[1]===216;
}
function validate(c,assets){
  const errors=[],warnings=[],add=(message,id)=>errors.push({message,id}),warn=(message,id)=>warnings.push({message,id});
  const unique=(list,title)=>{if(list.length!==new Set(list).size)add('Повторяется '+title+'.')};
  unique(c.products.map(p=>p.id),'ID товара');unique(c.products.map(p=>codeKey(p.article)),'артикул');
  unique(c.groups.map(g=>g.id),'ID раздела');unique(c.groups.map(g=>g.label.trim().toLowerCase()),'название раздела');
  unique(c.attributes.map(d=>d.key),'ключ характеристики');
  if(!c.groups.some(g=>g.id==='all'))add('Не найдена общая вкладка.');
  if(!Object.hasOwn(c.stands,c.defaultStand)||c.stands[c.defaultStand].archived)add('Укажите активный стенд по умолчанию.');
  if(!Object.keys(c.stands).length)add('Создайте хотя бы один стенд.');
  if(!c.project?.trim()||!c.copy.heading.trim())add('Укажите название сайта и заголовок каталога.');
  if(c.publicUrl){try{qrUrl(c.publicUrl,c.defaultStand)}catch(err){add(err.message)}}
  const index=new Map(c.products.map(p=>[p.id,p]));
  for(const [id,s] of Object.entries(c.stands)){
    if(!safeID(id)||!s.name?.trim())add('Проверьте название стенда '+id+'.');
    unique(s.uniqueProductIds,'товар на стенде «'+s.name+'»');
    for(const pid of s.uniqueProductIds)if(!index.has(pid))add('На стенде «'+s.name+'» не найден товар '+pid+'.');
    if(!s.archived&&!activeIds(c,s).length)warn('Пустой стенд «'+s.name+'».');
  }
  if(!c.stands.small?.uniqueProductIds.includes('B0061430')||c.stands.small.archived||!index.has('B0061430')||!isActive(c,index.get('B0061430')))warn('Ссылка на Б0061430 на малом стенде перестанет открывать карточку. Проверьте уже напечатанные QR-коды.','B0061430');
  for(const g of c.groups)if(!safeID(g.id)||!g.label.trim()||g.label.includes('|'))add('Проверьте название и код раздела '+g.id+'.');
  for(const d of c.attributes)if(!safeID(d.key)||!d.label?.trim()||!Object.hasOwn(attrNames,d.type))add('Проверьте характеристику '+d.key+'.');
  const mediaCheck=(path,kind,bad)=>{if(!path)return;if(!assetPath(path)||!mime(path).startsWith(kind)||!validMedia(path,assets.get(path)))bad('Отсутствует или повреждён файл '+path)};
  mediaCheck(c.commonMedia.logo,'image/',add);
  if(!c.commonMedia.logo)add('Не задан логотип.');
  for(const p of c.products){
    const err=m=>add((p.article||'Новый товар')+' — '+m,p.id);
    if(!safeID(p.id)||!p.article?.trim()||!p.name?.trim())err('нужны артикул и наименование.');
    if(!Object.hasOwn(statusOptions,p.status))err('недопустимый статус.');
    if(!isActive(c,p))continue;
    if(!assigned(c,p).some(key=>!c.stands[key].archived)){warn(p.article+' не привязан к активному стенду и не попадёт на сайт.',p.id);continue}
    if(!groupsOf(p).length||groupsOf(p).some(g=>g==='all'||!c.groups.some(i=>i.id===g)))err('проверьте разделы.');
    if(!p.media.product)err('нет основного фото.');
    if(p.purchase.showPackage&&!p.media.package)err('включён показ упаковки, но нет фото.');
    for(const k of ['product','cover','installation','detail'])mediaCheck(p.media[k],'image/',err);
    if(p.purchase.showPackage)mediaCheck(p.media.package,'image/',err);
    for(const path of p.media.gallery)mediaCheck(path,'image/',err);
    for(const rec of p.media.construction||[]){mediaCheck(rec.image,'image/',err);mediaCheck(rec.original,'image/',err)}
    if(p.media.light?.show&&(!p.media.light.off||!p.media.light.on))err('для переключения света загрузите обе фотографии.');
    for(const key of ['off','on'])mediaCheck(p.media.light?.[key],'image/',err);
    mediaCheck(p.media.audio?.src,'audio/',err);
    if(p.media.audio?.src&&!p.media.audio.transcript?.trim())warn(p.article+' — нет расшифровки аудио.',p.id);
    for(const d of c.attributes){
      const v=p.attributes[d.key];if(v==null)continue;
      try{attrValue(d,attrText(d,v))}catch(e){err(e.message)}
    }
    for(const r of p.reviews){
      if(r.kind==='video'){
        if(!r.src||!r.poster)err('у видеоотзыва нужны ролик и обложка.');
        mediaCheck(r.src,'video/',err);mediaCheck(r.poster,'image/',err);
      }else if(r.kind!=='text'||!r.quote?.trim())err('пустой текст отзыва.');
      if(r.rating!=null&&(!Number.isFinite(r.rating)||r.rating<1||r.rating>5))err('оценка должна быть от 1 до 5.');
    }
    if(p.manualRelatedIds?.some(id=>!index.has(id)||p.id===id))err('проверьте связанные товары.');
  }
  return {errors,warnings};
}

