// XLSX формируется локально. Текст всегда записывается строкой, даже если он начинается с "=".
const nsSS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',nsRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const colName=n=>n<26?String.fromCharCode(65+n):colName(Math.floor(n/26)-1)+String.fromCharCode(65+n%26);
const xmlEsc=v=>esc(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&#39;','&apos;');
const heightFor=(row,widths)=>Math.min(190,Math.max(20,...row.map((v,i)=>16*Math.ceil((String(v??'').length+1)/Math.max(widths[i]-3,8)))));
function xlsxFile(sheets){
  const files=new Map(),add=(p,str)=>files.set(p,utf.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+str));
  const rels=rows=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.map(([t,d],i)=>`<Relationship Id="rId${i+1}" Type="${nsRel}/${t}" Target="${d}"/>`).join('')+'</Relationships>';
  add('_rels/.rels',rels([['officeDocument','xl/workbook.xml']]));
  const keys=Object.keys(sheets);
  add('xl/_rels/workbook.xml.rels',rels([...keys.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]));
  add('xl/workbook.xml',`<workbook xmlns="${nsSS}" xmlns:r="${nsRel}"><sheets>${keys.map((s,i)=>`<sheet name="${xmlEsc(s)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets><calcPr calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>`);
  add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook.xml','sheet.main'],['styles.xml','styles'],...keys.map((_,i)=>['worksheets/sheet'+(i+1)+'.xml','worksheet'])].map(([n,k])=>`<Override PartName="/xl/${n}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${k}+xml"/>`).join('')+'</Types>');
  add('xl/styles.xml',`<styleSheet xmlns="${nsSS}"><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233B50"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F5F8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">${[0,2,0,3].map((f,i)=>`<xf xfId="0" fontId="${i===1?1:0}" fillId="${f}" borderId="0" numFmtId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1" ${i===1?'horizontal="center"':''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  keys.forEach((key,i)=>{
    const rows=sheets[key],head=rows[0],widths=head.map((v,j)=>Math.max(15,Math.min(54,...rows.map(r=>String(r[j]??'').length+4))));
    const cols=widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
    const body=rows.map((r,n)=>`<row r="${n+1}" ht="${heightFor(r,widths)}" customHeight="1">${r.map((v,j)=>{
      const attrs=`r="${colName(j)}${n+1}" s="${n===0?1:n%2?2:3}"`;
      return typeof v==='number'?`<c ${attrs}><v>${v}</v></c>`:`<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    add('xl/worksheets/sheet'+(i+1)+'.xml',`<worksheet xmlns="${nsSS}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${colName(head.length-1)}${rows.length}"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`);
  });
  return makeZip(files,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function buildSheets(c){
  const keys=Object.keys(c.stands),p=c.products;
  const nameOf=k=>c.groups.find(g=>g.id===k)?.label||k;
  const ident=x=>[x.article,x.id];
  return {
    'Товары':[['Артикул','ID товара','Наименование','Модель','Краткое название','Описание','Разделы через |','Серия','Вариант','Метки через |','Статус','Тип','Форма','Показать упаковку','GTIN'],
      ...p.map(x=>[...ident(x),x.name,x.sku,x.shortName,x.summary,groupsOf(x).map(nameOf).join(' | '),x.series,x.variant,x.chips.join(' | '),statusOptions[x.status]||x.status,x.kind==='accessory'?'Аксессуар':'Светильник',stockShapes[x.shape],yes(x.purchase.showPackage),x.gtin])],
    'Состав':[['Артикул','ID товара',...keys],...p.map(x=>[...ident(x),...keys.map(k=>yes(assigned(c,x).includes(k)))])],
    'Характеристики':[['Артикул','ID товара',...c.attributes.map(d=>d.label+(d.unit?', '+d.unit:'')+' ['+d.key+']')],...p.map(x=>[...ident(x),...c.attributes.map(d=>attrText(d,x.attributes[d.key]))])],
    'Разделы':[['Код раздела','Название'],...c.groups.map(g=>[g.id,g.label])],
    'Стенды':[['Код стенда','Название','Архив'],...keys.map(k=>[k,c.stands[k].name,yes(c.stands[k].archived)])],
    'Медиа':[['Артикул','ID товара','Основное фото','Галерея через |','Упаковка','Аудиогид','Расшифровка','Длительность, с'],...p.map(x=>[...ident(x),x.media.product,x.media.gallery.join(' | '),x.media.package,x.media.audio.src,x.media.audio.transcript,x.media.audio.durationSec])],
    'Отзывы':[['Артикул','ID товара','ID отзыва','Вид','Дата','Заголовок','Текст','Видео','Обложка','Автор','Оценка','Удалить'],...p.flatMap(x=>x.reviews.map(r=>[...ident(x),r.id,r.kind==='video'?'Видео':'Текст',r.date,r.title,r.quote,r.src,r.poster,r.author,r.rating,'']))],
    'Контроль':[['Артикул','Наименование','Стенды','Основное фото','Фото в галерее','Упаковка','Аудиогид','Тексты','Видео','Чего нет'],...p.map(x=>{const a=content(x);return [x.article,x.name,assigned(c,x).map(k=>c.stands[k].name).join(', '),yes(a.photo),a.gallery,yes(a.pack),yes(a.audio),a.text,a.video,missing(x).map(k=>missingLabels[k]).join(', ')||'Всё есть']})]
  };
}
function exportBook(c,onlyReport=false){
  const sheets=buildSheets(c);
  return xlsxFile(onlyReport?{'Контроль':sheets['Контроль']}:sheets);
}
async function readSheets(bytes){
  const files=await unzip(bytes,80*1024*1024);
  function doc(key){
    const xml=textOf(files.get(key)||new Uint8Array());
    if(!xml||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Проверьте файл Excel. Не удалось прочитать '+key);
    return xml2js(xml,{compact:false,ignoreDeclaration:true,ignoreComment:true,alwaysChildren:true,captureSpacesBetweenElements:true});
  }
  const children=(el,tag)=>(el?.elements||[]).filter(k=>k.type==='element'&&k.name.split(':').pop()===tag);
  const first=(el,n)=>children(el,n)[0];
  const val=el=>(el?.elements||[]).filter(v=>v.type==='text'||v.type==='cdata').map(v=>v.text??v.cdata).join('');
  const rich=el=>val(first(el,'t'))+children(el,'r').map(r=>val(first(r,'t'))).join('');
  const strings=files.has('xl/sharedStrings.xml')?children(first(doc('xl/sharedStrings.xml'),'sst'),'si').map(rich):[];
  const sheets=children(first(first(doc('xl/workbook.xml'),'workbook'),'sheets'),'sheet');
  const links=new Map(children(first(doc('xl/_rels/workbook.xml.rels'),'Relationships'),'Relationship').map(r=>[r.attributes.Id,r.attributes.Target]));
  const result=Object.create(null);
  for(const s of sheets){
    const attr=s.attributes,link=links.get(attr['r:id']||Object.entries(attr).find(v=>v[0].endsWith(':id'))?.[1]);
    if(!link||!['Товары','Разделы','Стенды','Состав','Характеристики','Отзывы','Медиа','Контроль'].includes(attr.name))continue;
    const filename=link[0]==='/'?link.slice(1):'xl/'+link.replace(/^\.\//,'');
    const data=first(first(doc(filename),'worksheet'),'sheetData');
    const rows=[];
    for(const row of children(data,'row')){
      const cells=[];
      for(const cell of children(row,'c')){
        const pos=cell.attributes?.r||'';
        if(first(cell,'f')||cell.attributes?.t==='e')throw Error('Вставьте значения вместо формул и ошибок. Лист «'+attr.name+'», ячейка '+pos+'.');
        const col=[...(pos.match(/^[A-Z]+/)||[''])[0]].reduce((n,c)=>26*n+c.charCodeAt(0)-64,0)-1;
        if(col>500||col<0)continue;
        const t=cell.attributes?.t,v=val(first(cell,'v'));
        cells[col]=t==='s'?strings[Number(v)]:t==='inlineStr'?rich(first(cell,'is')):v;
      }
      if(cells.some(v=>String(v??'').trim()))rows.push(Array.from({length:cells.length},(_,i)=>String(cells[i]??'')));
    }
    result[attr.name]=rows;
  }
  return result;
}
function importBook(source,book){
  const c=copy(source),orig=buildSheets(source);let added=0;
  if(!book['Товары'])throw Error('Нужна рабочая книга из раздела «Excel», с листом «Товары».');
  const set=(obj,k,v)=>{if(String(obj[k]??'')!==String(v??''))obj[k]=v};
  const item=(r)=>{
    const x=c.products.find(p=>r[1]?p.id===r[1]:codeKey(p.article)===codeKey(r[0]));
    if(!x)throw Error('Товар не найден. Проверьте ID и артикул '+r[0]+'.');
    return x;
  };
  function each(key,fn){
    const sheet=book[key];if(!sheet)return;
    const header=orig[key][0];
    if(!header.every((h,i)=>h===sheet[0]?.[i])||sheet[0].length!==header.length)throw Error('Изменилась структура листа «'+key+'». Экспортируйте свежую книгу.');
    const seen=new Set();
    for(let i=1;i<sheet.length;i++){
      const row=header.map((_,j)=>sheet[i][j]??'');
      try{
        const id=key==='Отзывы'?row[2]:['Разделы','Стенды'].includes(key)?row[0]:row[1]||codeKey(row[0]);
        if(id&&seen.has(id))throw Error('Повторяется идентификатор '+id);
        if(id)seen.add(id);
        fn(row,i);
      }catch(err){throw Error(key+', строка '+(i+1)+'. '+err.message)}
    }
  }
  each('Разделы',([id,label])=>{
    if(!safeID(id))throw Error('Нужен уникальный латинский код раздела.');
    const g=c.groups.find(g=>g.id===id);
    if(g)g.label=label.trim();else c.groups.push({id,label:label.trim()});
  });
  each('Стенды',([id,name,arch])=>{
    if(!safeID(id))throw Error('Нужен уникальный латинский код стенда.');
    if(!Object.hasOwn(c.stands,id))c.stands[id]={uniqueProductIds:[],uniqueCount:0};
    const s=c.stands[id];s.name=name.trim();
    if(!!s.archived!==boolOf(arch))s.archived=boolOf(arch);
  });
  each('Товары',r=>{
    let x=c.products.find(p=>r[1]?p.id===r[1]:codeKey(p.article)===codeKey(r[0]));
    if(!x){if(r[1])throw Error('Неизвестный ID. Для нового товара оставьте его пустым.');
      x=newItem(r[0],r[2]);c.products.push(x);added++}
    if(!r[0].trim()||!r[2].trim())throw Error('Заполните артикул и наименование.');
    if(codeKey(x.article)!==codeKey(r[0]))x.article=codeKey(r[0]);
    ['name','sku','shortName','summary'].forEach((k,i)=>set(x,k,r[i+2]));
    setGroups(x,splitList(r[6]).map(label=>{
      const g=c.groups.find(g=>g.label===label||g.id===label)||source.groups.find(g=>g.label===label);
      if(!g||g.id==='all')throw Error('Неизвестный раздел «'+label+'».');return g.id;
    }));
    set(x,'series',r[7].trim());set(x,'variant',r[8].trim());
    if(r[9]!==x.chips.join(' | '))x.chips=splitList(r[9]);
    if(r[10]){
      const key=Object.keys(statusOptions).find(k=>statusOptions[k]===r[10]||k===r[10]);
      if(!key)throw Error('Неизвестный статус.');x.status=key;
    }
    if(r[11]&&!['Аксессуар','Светильник'].includes(r[11]))throw Error('Проверьте тип товара.');
    x.kind=r[11]==='Аксессуар'?'accessory':'grow_light';
    if(r[12]){x.shape=Object.keys(stockShapes).find(k=>stockShapes[k]===r[12]);if(!x.shape)throw Error('Неизвестная форма.')}
    if(!!x.purchase.showPackage!==boolOf(r[13]))x.purchase.showPackage=boolOf(r[13]);set(x,'gtin',r[14]);
  });
  each('Состав',r=>{const x=item(r);orig['Состав'][0].slice(2).forEach((k,i)=>membership(c.stands[k],x.id,boolOf(r[i+2])))});
  each('Характеристики',r=>{const x=item(r);c.attributes.forEach((d,i)=>{
    const raw=r[i+2];if(String(attrText(d,x.attributes[d.key]))!==raw)x.attributes[d.key]=attrValue(d,raw);
  })});
  each('Медиа',r=>{
    const m=item(r).media;set(m,'product',r[2]);m.gallery=splitList(r[3]);
    set(m,'package',r[4]);set(m.audio,'src',r[5]);set(m.audio,'transcript',r[6]);
    if(r[7]!==String(m.audio.durationSec??''))m.audio.durationSec=attrValue({type:'num',label:'Длительность'},r[7]);
  });
  each('Отзывы',r=>{
    const x=item(r);
    let review=x.reviews.find(u=>u.id===r[2]);
    if(!review&&r[2])throw Error('Неизвестный ID отзыва.');
    if(boolOf(r[11])){if(review)x.reviews=x.reviews.filter(a=>a!==review);syncReview(x);return}
    if(!review){review={id:token('rev')};x.reviews.push(review)}
    if(!['Видео','Текст'].includes(r[3]))throw Error('Тип отзыва должен быть «Видео» или «Текст».');
    review.kind=r[3]==='Видео'?'video':'text';
    let date=r[4];if(/^\d{5}$/.test(date))date=new Date((Number(date)-25569)*86400000).toISOString().slice(0,10);
    if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Ожидается дата ГГГГ-ММ-ДД.');
    set(review,'date',date);
    ['title','quote','src','poster','author'].forEach((key,i)=>set(review,key,r[i+5]));
    if(review.kind==='text'){delete review.src;delete review.poster}
    if(String(review.rating??'')!==r[10])review.rating=attrValue({type:'num',label:'Оценка'},r[10]);
    syncReview(x);
  });
  const changed=c.products.filter(x=>JSON.stringify(x)!==JSON.stringify(source.products.find(p=>p.id===x.id)));
  return {catalog:c,added,changed:changed.length,articles:changed.map(x=>x.article)};
}
