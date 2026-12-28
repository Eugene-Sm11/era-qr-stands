const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {start,fixture}=require('./app-harness.cjs');

const catalog=fixture();
const standIds={small:9,medium:15,large:28};
const ids=html=>Array.from(html.matchAll(/data-open-model="([^"]+)"/g),m=>m[1]).sort();
const expected=k=>catalog.stands[k].uniqueProductIds;
const rootHtml=fs.readFileSync('public/index.html','utf8');

test('Пилот — 28 разных моделей и артикулов, все входят в стенды',()=>{
  const models=catalog.products;
  assert.equal(models.length,28);
  assert.equal(new Set(models.map(m=>m.article)).size,28);
  assert.deepEqual(new Set(Object.keys(standIds).flatMap(expected)),new Set(models.map(m=>m.id)));
  for(const p of models){
    assert.ok(catalog.groups.some(g=>g.id===p.group),p.article);
    assert.ok(p.name && p.article && p.media.product,p.id);
    assert.ok(catalog.publicStatuses.includes(p.status));
  }
});

test('Отсутствующий и неизвестный стенды открывают малый стенд',async()=>{
  for(const query of ['','?stand=bogus']){
    const app=await start(query);
    assert.equal(app.read('stand'),'small');
    assert.deepEqual(ids(app.html),[...expected('small')].sort());
  }
});

test('Запрос каталога после сбоя можно повторить',async()=>{
  const app=await start('?stand=medium',{fail:true});
  assert.match(app.html,/data-retry/);
  await app.read('loadCatalog()');
  assert.equal(app.requests.length,7);
  assert.equal(ids(app.html).length,15);
});
test('Прямая QR-ссылка Б0061430 возвращает нужную карточку',async()=>{
  const app=await start('?stand=small&sku=B0061430');
  assert.equal(app.read('route.item.article'),'Б0061430');
  assert.match(app.html,/Лепестковая фитолампа ЭРА 36 Вт/);
  assert.match(app.html,/data-copy="Б0061430"/);
});

for (const [k,count] of Object.entries(standIds)) {
  test('QR и состав стенда '+k,async()=>{
    const app=await start('?stand='+k);
    assert.equal(app.read('stand'),k);
    assert.equal(ids(app.html).length,count);
    assert.deepEqual(ids(app.html),[...expected(k)].sort());
    assert.match(app.dom['stand-badge'].textContent,new RegExp(' · '+count+'$'));
    assert.deepEqual(app.requests,['catalog','products','groups','stands','attributes','reviews'].map(n=>'./data/'+n+'.json'));
    const videos=app.read('buildStandVideos()');
    assert.ok(videos.every(v=>v.src && fs.existsSync('public/'+v.src) && !v.isSlot));
  });
  test('Все категории и счётчики стенда '+k,async()=>{
    const app=await start('?stand='+k);
    for(const g of catalog.groups){
      const idsInGroup=catalog.products.filter(p=>expected(k).includes(p.id) &&
        (g.id==='all'||p.group===g.id)).map(p=>p.id).sort();
      if(!idsInGroup.length)continue;
      app.goto('#stand/'+g.id);
      assert.deepEqual(ids(app.html),idsInGroup,g.id);
      assert.ok(app.html.includes('<span>'+g.label+'</span><span class="pill-count">'+idsInGroup.length+'</span>'));
    }
  });
  test('Все '+count+' карточек на стенде '+k+' — ссылки, модель, медиа, рекомендации',async()=>{
    const app=await start('?stand='+k);
    for(const id of expected(k)){
      const p=catalog.products.find(x=>x.id===id);
      app.goto('#model/'+encodeURIComponent(id));
      assert.equal(app.read('route.item.id'),id);
      assert.ok(app.html.includes('data-copy="'+p.article+'"'),p.article);
      assert.ok(app.html.includes('<h1>'+app.read('displayName(route.item)')+'</h1>'),id);
      assert.doesNotMatch(app.html,/\bundefined\b|\[object Object\]|\bNaN\b|story-slot-note/);
      assert.ok(ids(app.html).every(other=>other!==id && expected(k).includes(other)));
      assert.ok(app.read('audioSrcFor(route.item)') && app.dock.includes('data-audio-play'));
      for(const row of app.html.matchAll(/<img [^>]*?src="([^"]+)"/g)){
        assert.ok(row[1].startsWith('./assets/'));
        assert.ok(fs.statSync('public/'+row[1]).size>0,row[1]);
      }
      for(const row of app.html.matchAll(/data-story-scope="(\w+)"/g)){
        const pool=row[1]==='sibling'?app.read('buildSiblingVideos(route.item)'):app.read('buildModelReviewsData(route.item).videos');
        assert.ok(pool.every(v=>v.src&&!v.isSlot),id);
      }
    }
    assert.deepEqual(app.requests,["catalog","products","groups","stands","attributes","reviews"].map(n=>"./data/"+n+".json"));
  });
}
test('Публичная разметка каталога и карточек без входа и форм отправки',async()=>{
  const app=await start('?stand=large');
  const pages=[rootHtml,app.html];
  for(const id of expected('large')){
    app.goto('#model/'+encodeURIComponent(id));
    pages.push(app.html,app.dock);
  }
  app.read('openStandMenu(null)');
  pages.push(app.dom['sheet-content'].innerHTML);
  for(const html of pages){
    assert.doesNotMatch(html,/<form\b|<textarea\b|<input\b(?![^>]*type="search")|mailto:|href="[^"]*\/admin\b/i);
  }
});
