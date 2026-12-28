const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, fixture, Element } = require('./app-harness.cjs');

const qr = '?stand=small&sku=B0061430';
const flush = () => new Promise(resolve => setImmediate(resolve));

test('Кнопка «Аудиогид дальше» сохраняет название в обоих состояниях', async () => {
  const app = await start(qr);
  const checkButton = enabled => {
    assert.match(app.dock, new RegExp('data-auto-tour aria-pressed="' + enabled + '"'));
    assert.ok(app.dock.includes('Аудиогид дальше: ' + (enabled ? 'вкл' : 'выкл')));
  };
  checkButton(false);
  app.read('toggleAutoTour()');
  checkButton(true);
  app.read('toggleAutoTour()');
  checkButton(false);
});

test('До загрузки звука шкала и экранный диктор показывают выбранную позицию', async () => {
  const app = await start(qr);
  const dock = app.dom['audio-dock'];
  const bar = app.add('[data-audio-seek]', dock);
  const fill = app.add('[data-audio-fill]', dock);
  app.read('seekAudioToRatio(0.5)');
  assert.equal(bar.getAttribute('aria-valuenow'), '50');
  assert.equal(fill.style.width, '50%');
  assert.equal(app.audio.paused, true);
});

test('При загрузке действует последняя перемотка с учётом фактической длины записи', async () => {
  const app = await start(qr);
  app.read('seekAudioToRatio(0.2); seekAudioToRatio(0.75)');
  app.audio.emit('timeupdate');
  app.audio.duration = 24;
  app.audio.emit('loadedmetadata');
  assert.equal(app.audio.currentTime, 18);
  assert.equal(app.read('audioState.currentTime'), 18);
});

test('Перемотка незагруженной записи не переносится в следующую карточку', async () => {
  const app = await start(qr);
  app.read('seekAudioToRatio(0.5)');
  app.goto('#model/fito-hanger');
  app.read('toggleAudioPlay()');
  app.audio.duration = 18;
  app.audio.emit('loadedmetadata');
  assert.equal(app.audio.currentTime, 0);
  assert.equal(app.read('audioState.currentTime'), 0);
});

test('Закрытие видео оставляет аудио на паузе без ложной ошибки прерванного запуска', async () => {
  const app = await start(qr);
  const play = app.audio.play.bind(app.audio);
  app.audio.play = () => {
    play();
    return Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
  };
  app.read('toggleAudioPlay(); openStory("model", 0, null); closeStory(true)');
  await flush();
  assert.equal(app.audio.paused, true);
  assert.doesNotMatch(app.dock, /Идёт видео|Аудио не загрузилось/);
});

test('Ошибка старой записи не меняет плеер нового товара', async () => {
  const app = await start(qr);
  app.audio.play = () => Promise.reject(new Error('old recording failed'));
  app.read('toggleAudioPlay()');
  app.goto('#model/fito-hanger');
  await flush();
  assert.equal(app.read('audioState.error'), false);
  assert.doesNotMatch(app.dock, /Аудио не загрузилось/);
});

test('Ошибка текущей записи по-прежнему предлагает расшифровку', async () => {
  const app = await start(qr);
  app.audio.play = () => Promise.reject(new Error('cannot play'));
  app.read('toggleAudioPlay()');
  await flush();
  assert.match(app.dock, /Аудио не загрузилось/);
  assert.match(app.dock, /расшифровку/);
});

test('Закрытый видеоотзыв не запускается повторно без звука', async () => {
  const app = await start(qr);
  const video = app.add('video.story-video', app.dom['story-content']);
  let plays = 0;
  video.play = () => {
    plays++;
    return Promise.reject(new Error('closed'));
  };
  app.read('openStory("model", 0, null); closeStory(true)');
  video.isConnected = false;
  await flush();
  assert.equal(plays, 1);
  assert.equal(app.read('storyMuted'), false);
});

test('Повторное копирование продлевает подтверждение и возвращает исходный артикул', async () => {
  const app = await start(qr);
  const btn = new Element();
  btn.classList.add('art-chip');
  btn.textContent = 'Арт. Б0061430';
  const copy = app.read('copyArticle');
  await copy('Б0061430', btn);
  const first = app.timers.length;
  await copy('Б0061430', btn);
  for (const fn of app.timers.slice(0, first)) fn();
  assert.equal(btn.textContent, 'Скопировано ✓');
  for (const fn of app.timers.slice(first)) fn();
  assert.equal(btn.textContent, 'Арт. Б0061430');
  assert.deepEqual(app.clipboard, ['Б0061430', 'Б0061430']);
});

test('Пустая ссылка, заглушка или недопустимый путь не создают видео на стенде и в карточке', async () => {
  const data = fixture();
  const model = data.products.find(p => p.id === 'B0061430');
  const video = model.reviews.find(r => r.kind === 'video');
  model.reviews = [
    { ...video, src: '' }, { ...video, src: ' ' }, { ...video, isSlot: true },
    { ...video, src: 'broken.mp4' }, { kind: 'text', quote: '   ' }
  ];
  data.stands.small.uniqueProductIds = [model.id];
  data.stands.small.uniqueCount = 1;
  const app = await start(qr, { data });
  assert.equal(app.read('videoReviewCount(route.item)'), 0);
  assert.equal(app.read('renderStandVideoStrip("all")'), '');
  assert.doesNotMatch(app.html, /data-open-story|text-review-card/);
  assert.match(app.html, /отзывы ещё собираются/);
  app.read('openStory("model", 0, null)');
  assert.ok(!app.dom['story-dialog'].open);
  assert.equal(app.dom['story-content'].innerHTML, '');
});

test('Статус none исключает отзывы из карточки, общей ленты и похожих моделей', async () => {
  const data = fixture();
  const model = data.products.find(p => p.id === 'B0061430');
  model.reviewsStatus = 'none';
  const app = await start(qr, { data });
  const result = app.read('buildModelReviewsData(route.item)');
  assert.equal(result.videos.length + result.texts.length, 0);
  const stand = app.read('buildStandVideos()');
  const siblings = app.read('buildSiblingVideos({ id: "another", group: route.item.group })');
  assert.ok([...stand, ...siblings].every(row => row.modelId !== model.id));
});

test('Если первый ролик пустой, индекс 0 открывает первый рабочий ролик, текст сохраняется', async () => {
  const data = fixture();
  const model = data.products.find(p => p.id === 'B0061430');
  model.reviews.unshift({ kind: 'video', src: '' });
  const app = await start(qr, { data });
  app.read('openStory("model", 0, null)');
  assert.match(app.dom['story-content'].innerHTML, /B0061430\/video_1.mp4/);
  assert.equal(app.read('buildModelReviewsData(route.item).texts.length'), 2);
});
