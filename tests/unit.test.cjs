const {test} = require('node:test');
const assert = require('node:assert/strict');
const {start,fixture,Element} = require('./app-harness.cjs');
const qr='?stand=small&sku=B0061430';

test('key — артикул с Б и B, регистр и пробелы по краям в меню', async()=>{
  const {read,search}=await start();
  assert.equal(read("key('б0061430')"),read("key('B0061430')"));
  read('openStandMenu(null)');
  for (const q of ['Б0061430','  b0061430  ','0061430']) {
    assert.match(search(q).innerHTML,/data-open-model="B0061430"/);
  }
});
test('find — исходный и нормализованный коды модели с кириллической а',async()=>{
  const {read}=await start();
  for(const s of ['FITO-36W-Rа90-E27-FOLD','fito-36w-ra90-e27-fold']){
    assert.equal(read('find')(s)?.id,'B0061430');
  }
});
test('readRoute — переход из карточки по QR назад в каталог',async()=>{
  const app=await start(qr);
  app.goto('#stand');
  assert.equal(app.read('readRoute().view'),'stand');
});
test('readRoute — код товара с пробелами и знаком плюс в URL',async()=>{
  const code='4x IEC C7 2pin+timer';
  const {read}=await start('?stand=large&sku='+encodeURIComponent(code));
  assert.equal(read('readRoute().item.article'),'Б0070943');
});
test('readRoute — модель другого стенда не открывается на малом',async()=>{
  const {read}=await start('?stand=small&sku=Б0066958');
  assert.equal(read('readRoute().view'),'stand');
});
test('readRoute — некорректное кодирование и неизвестные категории',async()=>{
  const {read,goto}=await start();
  for(const path of ['#model/%C0','#stand/missing','#model/NOT_FOUND']){
    goto(path);assert.equal(read('readRoute().group'),'all');
  }
});
test('Поиск — часть названия, отсутствие совпадений, очистка',async()=>{
  const {read,search,dom}=await start('?stand=small');
  read('openStandMenu(null)');
  assert.match(search('лЕПЕСтковая').innerHTML,/B0061430/);
  assert.match(search('Б0066958').innerHTML,/не найдена/);
  assert.equal(search('  ').hidden,true);
  assert.equal(dom.sheet.querySelector('#menu-groups').hidden,false);
});
test('Поиск не выводит больше 10 результатов',async()=>{
  const {read,search}=await start('?stand=large');
  read('openStandMenu(null)');
  assert.equal((search('00').innerHTML.match(/menu-result-row/g)||[]).length,10);
});
test('Стенд пропускает повторы, неизвестные и неопубликованные модели',async()=>{
  const data=fixture();
  data.stands.small.uniqueProductIds=['B0061430','B0061430','unknown','fito-hanger'];
  data.products.find(x=>x.id==='fito-hanger').status='draft';
  const {read}=await start('',{data});
  assert.deepEqual(Array.from(read('available'),x=>x.id),['B0061430']);
});
test('Пустой стенд показывает сообщение вместо карточек',async()=>{
  const data=fixture();data.stands.small.uniqueProductIds=[];
  const app=await start('',{data});
  assert.match(app.html,/Модели готовятся/);
  assert.doesNotMatch(app.html,/class="sku-card"/);
});
test('Сортировка — сначала больше видео, при равенстве сначала лампы',async()=>{
  const {read}=await start('?stand=large');
  const counts=Array.from(read('available'),x=>[x.reviews?.filter(r=>r.kind==='video').length||0,x.kind]);
  for(let i=1;i<counts.length;i++){
    const [prev,pk]=counts[i-1],[now,k]=counts[i];
    assert.ok(prev>=now);
    if(prev===now && pk==='accessory')assert.equal(k,'accessory');
  }
});
test('Совместимость E27 — только доступные патроны с тем же цоколем',async()=>{
  const {read}=await start(qr);
  assert.deepEqual(Array.from(read('compatibleSectionData(route.item).items'),x=>x.article),['Б0061585']);
});
test('Совместимость T5 — подходящие аксессуары, без патронов E27',async()=>{
  const {read}=await start('?stand=large&sku=Б0066958');
  const matches=read('compatibleSectionData(route.item).items');
  assert.ok(matches.some(x=>x.article==='Б0051729'));
  assert.ok(matches.every(x=>x.kind==='accessory' && !(x.attributes.base||'').includes('E27')));
});
test('Совместимость — максимум шесть товаров, без самой модели',async()=>{
  const {read}=await start('?stand=large&sku=Б0061585');
  const matches=read('compatibleSectionData(route.item).items');
  assert.equal(matches.length,6);
  assert.ok(matches.every(x=>x.article!=='Б0061585' && x.kind==='grow_light' && x.attributes.base==='E27'));
});
test('Карточка — экранирование кавычек, знаков сравнения и амперсанда',async()=>{
  const {read}=await start();
  assert.equal(read('displayName')({name:'<ЭРА> "A&B"'}),'&lt;ЭРА&gt; &quot;A&amp;B&quot;');
});
test('Пустые характеристики не выводятся, значение 0 сохраняется',async()=>{
  const {read}=await start();
  const text=read('renderSpecsRows')([['Пусто',null],['Ноль','0'],['Пробел','']]);
  assert.match(text,/Ноль<\/dt><dd>0/);
  assert.doesNotMatch(text,/Пусто|Пробел/);
});
test('Гарантия — русские формы для лет',async()=>{
  const {read}=await start();
  const years=read('years');
  assert.deepEqual([1,2,5,11,14,21,22,null].map(years),['1 год','2 года','5 лет','11 лет','14 лет','21 год','22 года','']);
});
test('Время плеера — частичные секунды, граница минуты, нет данных',async()=>{
  const {read}=await start();
  assert.deepEqual([0,59.9,60,125,NaN].map(read('fmtTime')),['0:00','0:59','1:00','2:05','0:00']);
});
test('Картинка — рабочий относительный путь и запасной вид без фото',async()=>{
  const {read}=await start();
  assert.equal(read('localAsset')('assets/products/B0061430/open.webp'),'./assets/products/B0061430/open.webp');
  const html=read('imgTag')(null,'ЭРА');
  assert.match(html,/hero-fallback/);assert.doesNotMatch(html,/<img/);
});
test('Слайды — количество фотографий равно числу файлов галереи',async()=>{
  const {read}=await start(qr);
  const html=read('renderPhotoCarousel(route.item)');
  assert.equal((html.match(/data-zoom-img=/g)||[]).length,read('route.item.media.gallery.length'));
});
test('Отзывы — 2 видео и 2 текста для Б0061430',async()=>{
  const {read}=await start(qr);
  const {videos,texts}=read('buildModelReviewsData(route.item)');
  assert.equal(videos.length,2);assert.equal(texts.length,2);
  assert.ok(videos.every(r=>r.src.endsWith('.mp4') && r.poster.endsWith('.jpg')));
});
test('Видео стенда — фильтр по категории и ограничение длины ленты',async()=>{
  const {read}=await start('?stand=large');
  assert.equal(read('buildStandVideos().length'),10);
  const rows=read('buildStandVideos("lamps_e27")');
  assert.ok(rows.length>0);
  assert.ok(rows.every(r=>read('find')(r.modelId).group==='lamps_e27'));
});
test('Если нет своих отзывов, видео похожих товаров явно подписаны',async()=>{
  const {read}=await start('?stand=large&sku=Б0072853');
  const rows=read('buildSiblingVideos(route.item)');
  assert.ok(rows.length>0 && rows.every(r=>r.fromSibling && r.modelId!==read('route.item.id') && r.src));
  assert.match(read('renderModelReviews(route.item)'),/по похожим моделям/);
});
test('Стенд без отзывов не предлагает покупателю пустые видео',async()=>{
  const data=fixture();
  data.stands.medium.uniqueProductIds=['fito-4x10w-line-ra90-timer'];
  data.stands.medium.uniqueCount=1;
  const {read}=await start('?stand=medium',{data});
  assert.equal(read('available.length'),1);
  assert.equal(read('renderStandVideoStrip("all").includes("data-open-story")'),false,'Показана плитка без видео');
});
test('Скорость аудиогида переключается по кругу',async()=>{
  const {read,audio}=await start(qr);
  for(const rate of [1.5,2,1]){read('cycleAudioSpeed()');assert.equal(audio.playbackRate,rate)}
});
test('Перемотка аудио не выходит за начало и конец записи',async()=>{
  const {read,audio}=await start(qr);
  read('toggleAudioPlay()');audio.duration=24;audio.emit('loadedmetadata');
  for(const [ratio,sec] of [[.5,12],[-.2,0],[1.5,24]]){
    read('seekAudioToRatio')(ratio);assert.equal(audio.currentTime,sec);
  }
});
test('Плеер сообщает экранному диктору актуальную позицию после перемотки',async()=>{
  const app=await start(qr);
  app.read('toggleAudioPlay()');
  const bar=app.add('[data-audio-seek]',app.dom['audio-dock']);
  bar.setAttribute('aria-valuenow',app.dock.match(/aria-valuenow="(\d+)"/)[1]);
  const fill=app.add('[data-audio-fill]',app.dom['audio-dock']);
  app.audio.duration=24;app.audio.emit('loadedmetadata');
  app.read('seekAudioToRatio(0.5)');app.audio.emit('timeupdate');
  assert.equal(fill.style.width,'50%');
  assert.equal(bar.getAttribute('aria-valuenow'),'50');
});
test('Аудиогид ставится на паузу при открытии видео',async()=>{
  const app=await start(qr);app.read('toggleAudioPlay()');
  assert.equal(app.audio.paused,false);
  app.read('openStory("model",0,null)');
  assert.equal(app.audio.paused,true);assert.match(app.dock,/на паузе/);
  assert.match(app.dom['story-content'].innerHTML,/B0061430\/video_1.mp4/);
});
test('После закрытия видео текст «Идёт видео» должен исчезнуть',async()=>{
  const app=await start(qr);app.read('toggleAudioPlay();openStory("model",0,null)');
  assert.match(app.dock,/Идёт видео/);
  app.read('closeStory(true)');
  assert.equal(app.dom['story-dialog'].open,false);
  assert.equal(app.dock.includes('Идёт видео'),false,'После закрытия сохраняется подсказка «Идёт видео»');
});
test('После последнего ролика просмотр закрывается',async()=>{
  const app=await start(qr);
  app.read('openStory("model",0,null);storyStep(1)');
  assert.match(app.dom['story-content'].innerHTML,/video_2.mp4/);
  app.read('storyStep(1)');
  assert.equal(app.dom['story-dialog'].open,false);assert.equal(app.dom['story-content'].innerHTML,'');
});
test('Блокировка автоматического запуска предлагает ручной старт',async()=>{
  const app=await start(qr);
  app.audio.play=()=>Promise.reject(Error('autoplay blocked'));
  app.read('startAudioForItem(route.item,{fromAutoTour:true})');
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(app.dock,/Браузер ждёт/);assert.equal(app.read('audioState.error'),false);
});
test('Переход на другую карточку сбрасывает предыдущую запись',async()=>{
  const app=await start(qr);
  app.read('toggleAudioPlay()');app.goto('#model/fito-hanger');
  assert.equal(app.audio.paused,true);assert.equal(app.read('audioState.skuId'),null);
});
test('После двух быстрых копирований кнопка снова показывает артикул',async()=>{
  const {read,timers,clipboard}=await start(qr);
  const button=new Element();button.classList.add('art-chip');
  const label=button.textContent='Арт. Б0061430';
  for(let i=0;i<2;i++) await read('copyArticle')('Б0061430',button);
  assert.deepEqual(clipboard,['Б0061430','Б0061430']);
  timers.forEach(fn=>fn());
  assert.equal(button.textContent,label);
});
