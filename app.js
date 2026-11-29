'use strict';

const el = id => document.getElementById(id);
const syncInterval = 45 * 1000;
const storagePrefix = 'spectrum-v1:';
const filePreview = location.protocol === 'file:';
const liveDemo = 'http://127.0.0.1:8765/index.html';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(storagePrefix + key)) ?? fallback; }
  catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(storagePrefix + key, JSON.stringify(value)); return true; }
  catch { return false; }
}

let customProfile;
let profile;
function setGuestProfile() {
  const saved = read('profile','tf');
  customProfile = read('custom-profile',null);
  profile = Object.hasOwn(profiles,saved) || (saved === 'custom' && customProfile) ? saved : 'tf';
}
setGuestProfile();
let mode = filePreview ? 'cases' : 'live';
let selected = mode === 'cases' ? cases[0].id : null;
let snapshot = null;
let feedRequest;
let queryTimer;
let model = {configured:false};
let modelBusy = false;
let modelRevision = 0;
let ranking = false;
let rankingVersion = 0;
let rankMessage = '';
let busy = false;
let syncStatus = '';
let renderedDetail = '';
let renderedId;
let rowsShown = 30;
const projectMarks = {Transformers:'HF', PyTorch:'PT', vLLM:'VL', LangGraph:'LG'};
const kindMarks = {journal:'期', preprint:'论', proceedings:'会', official:'官', analysis:'析', social:'社', github:'☆', release:'版'};
const memoryNotes = new Map();
const englishMarks = {journal:'J', preprint:'P', proceedings:'C', official:'O', analysis:'A', social:'S', github:'☆', release:'R'};
const labels = {cases:'案例回放',live:'实时更新',morning:'技术早报',evening:'技术晚报',stars:'GitHub 星标监控'};
const signed = new Intl.NumberFormat('zh-CN',{signDisplay:'exceptZero'});
const numberFormat = new Intl.NumberFormat('zh-CN');

function trend(delta) { return delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'; }

function clearFeed() {
  feedRequest?.abort();
  feedRequest = null;
  clearTimeout(queryTimer);
  snapshot = null;
  busy = false;
  syncStatus = '';
  rankMessage = '';
  rankingVersion += 1;
}
const dateFormats = Object.fromEntries(['zh-CN','en'].map(locale => [locale, new Intl.DateTimeFormat(locale === 'en' ? 'en-MY' : locale, {
  timeZone:'Asia/Kuala_Lumpur', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
})]));
function formatTime(stamp) { return dateFormats[language].format(new Date(stamp)); }
function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function recordTime(label, stamp, {month, future = false} = {}) {
  const line = make('span','record-time');
  line.append(t(label) + ' ');
  if (stamp > 0 || month) {
    const time = make('time','',month || formatTime(stamp) + ' MYT');
    time.dateTime = month || new Date(stamp).toISOString();
    line.append(time);
  } else {
    line.append(make('span','time-warning',t('缺少日期')));
  }
  if (future) line.append(make('span','time-warning',' · ' + t('未来日期')));
  return line;
}
function dateInFuture(item) {
  return item.stamp > Date.now();
}
function publicationTime(item) {
  return recordTime('发布时间', item.stamp, {month:item.month, future:dateInFuture(item)});
}
function impact(item) {
  if (!item.live && profile !== 'custom') return [...item.impacts[profile], t('案例回放')];
  const result = item.assessment;
  if (!result) return ['', t('连接资讯服务后查看画像评估。'), '', ''];
  if (result.origin === 'model') return [result.level, result.reason, result.action, t('华为云 · {0}/100',result.score)];
  return [result.level, t(result.reason), t(result.action), t('规则预览')];
}

function radarRequest() {
  const request = {
    mode, choice:profile, locale:language, limit:rowsShown, owner:account?.id ?? null,
    domain:el('domain').value, kind:mode === 'stars' ? '' : el('kind').value,
    query:el('query').value
  };
  if (!account && profile === 'custom') request.profile = customProfile;
  if (['cases','morning','evening'].includes(mode)) {
    request.cases = cases.map(item => {
      const {id, title, summary, project, domains} = localizedCase(item);
      return {id, title, summary, source:project, domains};
    });
  }
  return request;
}

function feed() {
  if (mode === 'cases') return {
    items:cases.map(item => ({...localizedCase(item), assessment:snapshot?.cases?.[item.id]})),
    total:cases.length, note:t('选中同一条历史事件，切换画像比较影响。')
  };
  const records = (snapshot?.items || []).map(item => ({
    ...item, live:true, project:item.source
  }));
  let reading;
  let note = mode === 'stars'
    ? (snapshot ? t('每 {0} 分钟采样一次。24 小时净变化在积累足够历史后显示。',Math.floor(snapshot.starInterval/60)) : '')
    : t('公开论文、项目发布、行业资讯与社交动态。');
  if (snapshot?.edition) {
    note = t('{0} 出刊（马来西亚时间），收录此前 12 小时发布的资讯。',formatTime(snapshot.edition.end));
    const example = cases.find(item => item.id === snapshot.reading);
    if (example) reading = {...localizedCase(example), history:true, assessment:snapshot.readingAssessment};
  }
  return {items:records, total:snapshot?.total ?? 0, note, reading};
}
function guestNotes(id) {
  if (memoryNotes.has(id)) return memoryNotes.get(id);
  const notes = read('notes:' + id, []);
  return Array.isArray(notes) ? notes.filter(note => typeof note === 'string') : [];
}

function noteScope() {
  return t(account
    ? '记录你的版本、尝试和结果。记录只对当前账号可见。'
    : '记录你的版本、尝试和结果。访客记录保存在当前浏览器。');
}

function drawDiscussion(fragment, item) {
  const list = fragment.querySelector('.notes');
  const count = fragment.querySelector('.note-count');
  const status = fragment.querySelector('.save-status');
  const form = fragment.querySelector('form');
  const submit = form.querySelector('button[type="submit"]');
  const signedIn = Boolean(account);
  const version = accountVersion;
  let requestNumber = 0;

  function refresh(notes) {
    count.textContent = '(' + notes.length + ')';
    list.replaceChildren(...notes.map(note => make('li','',note)));
  }

  if (signedIn && !remoteNotes.has(item.id)) {
    status.textContent = t('正在读取记录…');
    const query = new URLSearchParams({event:item.id,owner:account.id});
    radarApi('account/notes?' + query).then(({notes}) => {
      if (version !== accountVersion || requestNumber) return;
      remoteNotes.set(item.id,notes);
      refresh(notes);
      status.textContent = '';
    }).catch(error => {
      if (version === accountVersion && !requestNumber) status.textContent = accountFailure(error);
    });
  } else {
    refresh(signedIn ? remoteNotes.get(item.id) : guestNotes(item.id));
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const value = form.elements.note.value.trim();
    if (!value) { status.textContent = t('请输入记录内容。'); return; }
    if (signedIn) {
      if (version !== accountVersion) return;
      requestNumber += 1;
      submit.disabled = true;
      try {
        const {notes} = await radarApi('account/notes',{event:item.id,note:value,owner:account.id});
        if (version !== accountVersion) return;
        remoteNotes.set(item.id,notes);
        form.reset();
        refresh(notes);
        status.textContent = t('已保存到当前账号。');
      } catch (error) {
        if (version === accountVersion) status.textContent = accountFailure(error);
      } finally {
        submit.disabled = false;
      }
      return;
    }
    const notes = [...guestNotes(item.id),value];
    const saved = write('notes:' + item.id,notes);
    if (!saved) memoryNotes.set(item.id,notes);
    else memoryNotes.delete(item.id);
    form.reset();
    refresh(notes);
    status.textContent = t(saved ? '已保存到此浏览器。' : '当前浏览器限制存储，记录仅在本页保留。');
  });
}
function drawImpact(container, item) {
  const [level, reason, action, basis] = impact(item);
  const badge = container.querySelector('.level');
  const reasonText = container.querySelector('.reason');
  const actionText = container.querySelector('.action');
  const basisText = container.querySelector('.basis');
  const changed = badge.textContent !== t(level) || reasonText.textContent !== reason || actionText.textContent !== action || basisText.textContent !== basis;
  if (!changed) return false;
  badge.textContent = t(level);
  badge.dataset.level = level;
  basisText.textContent = basis;
  reasonText.textContent = reason;
  actionText.textContent = action;
  return true;
}
function drawDetail(item, emptyMessage = t('同步后在这里查看发布详情，也可以切换到案例回放。')) {
  const container = el('detail');
  const signature = item ? JSON.stringify([item.id,item.summary,item.stamp,item.collectedAt,item.stars,item.history,dateInFuture(item),language]) : 'empty:' + emptyMessage;
  if (signature === renderedDetail) {
    if (item && drawImpact(container, item)) window.radarMotion?.impact();
    return;
  }
  const previous = renderedDetail;
  const existingDiscussion = renderedId === item?.id ? container.querySelector('.discussion') : null;
  renderedDetail = signature;
  renderedId = item?.id;
  if (!item) { container.replaceChildren(make('p','empty',emptyMessage)); return; }
  const fragment = el('article-template').content.cloneNode(true);
  const q = selector => fragment.querySelector(selector);
  q('.origin').textContent = t(item.project);
  q('.source-kind').textContent = t(item.live ? radarKinds[item.kind] : item.history ? '历史导读' : '历史案例');
  const dates = q('.date');
  if (item.kind === 'github') dates.append(recordTime('采样时间',item.stamp));
  else if (item.live) dates.append(publicationTime(item), recordTime('采集时间',item.collectedAt));
  else dates.textContent = t('案例日期') + ' ' + item.date;
  q('.headline').textContent = item.title;
  q('.summary').textContent = item.summary ? t(item.summary) : t('该来源提供了标题和原文链接。');
  q('.source').href = item.url;
  q('.source-label').textContent = t(item.live ? '打开原文' : '查看官方原文');
  q('.topic-list').replaceChildren(...item.domains.map(domain => make('span','topic',t(radarDomains[domain]))));
  drawEvidence(q, item);
  drawImpact(fragment, item);
  q('.concept-title').textContent = t(item.live ? '关于这条信息' : '背后的原理');
  q('.principle').textContent = item.live ? t(kindNotes[item.kind]) : item.principle;
  if (item.live) q('.guide').remove();
  else {
    q('.guide-note').textContent = t('根据官方资料整理的验证步骤，需在自己的环境中执行。');
    q('ol').replaceChildren(...item.steps.map(step => make('li','',step)));
  }
  if (existingDiscussion) q('.discussion').replaceWith(existingDiscussion);
  localizeTree(fragment);
  q('.note-scope').textContent = noteScope();
  if (!existingDiscussion) drawDiscussion(fragment, item);
  container.replaceChildren(fragment);
  if (previous) window.radarMotion?.event();
}
function drawEvidence(q, item) {
  if (item.links?.length) {
    q('.evidence').hidden = false;
    q('.evidence ul').replaceChildren(...item.links.map(ref => {
      const row = make('li','');
      const link = make('a','',t(ref.title));
      link.href = ref.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
      return row;
    }));
  }
  if (item.kind !== 'github') return;
  const metrics = q('.star-metrics');
  metrics.hidden = false;
  for (const [value, label, delta] of [
    [numberFormat.format(item.stars), '累计星标', null],
    [item.delta == null ? t('等待采样') : signed.format(item.delta), '较上次采样', item.delta],
    [item.delta24h == null ? t('积累中') : signed.format(item.delta24h), '24 小时净变化', item.delta24h]
  ]) {
    const metric = make('div','star-metric');
    metric.dataset.trend = trend(delta);
    metric.append(make('strong','',value), make('span','',t(label)));
    metrics.append(metric);
  }
  if (item.delta24h != null) metrics.title = t('比较基线为 {0} MYT',formatTime(item.baseline24h));
}
function eventButton(item) {
  const btn = make('button','event');
  btn.type = 'button';
  btn.dataset.eventId = item.id;
  btn.setAttribute('aria-pressed', String(item.id === selected));
  const mark = make('span','project-mark', projectMarks[item.project] || (language === 'en' ? englishMarks[item.kind] || 'N' : kindMarks[item.kind] || '讯'));
  mark.setAttribute('aria-hidden','true');
  const body = make('span','event-body');
  const top = make('span','event-top');
  const level = impact(item)[0];
  const label = make('span','badge list-level',t(level));
  label.dataset.level = level;
  const metadata = make('span','event-date');
  if (item.kind === 'github') {
    metadata.textContent = numberFormat.format(item.stars) + ' ☆';
    if (item.delta != null) {
      const change = make('span','star-change',signed.format(item.delta));
      change.dataset.trend = trend(item.delta);
      metadata.append(' · ',change);
    }
  } else if (item.live) {
    metadata.append(make('span','',t(item.source)),publicationTime(item));
  } else {
    metadata.textContent = item.date;
  }
  top.append(metadata,label);
  body.append(make('span','event-title',item.title),top);
  btn.append(mark,body);
  btn.addEventListener('click',() => {
    selected = item.id;
    for (const row of document.querySelectorAll('#event-list .event, #historical-reading .event')) {
      row.setAttribute('aria-pressed',String(row === btn));
    }
    drawDetail(item);
    if (matchMedia('(max-width:760px)').matches) el('detail').focus();
  });
  return btn;
}
function draw() {
  drawModelStatus();
  el('profile').value = profile;
  el('stack').textContent = profile === 'custom' ? customProfile.tools || customProfile.goals : t(profiles[profile].stack);
  for (const btn of el('modes').querySelectorAll('button')) btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  window.radarMotion?.mode();
  const {items,total,note,reading} = feed();
  const brief = mode === 'morning' || mode === 'evening';
  const available = reading ? [...items,reading] : items;
  if ((snapshot || mode === 'cases') && !available.some(item => item.id === selected)) selected = items[0]?.id || null;
  const emptyBrief = !brief || items.length ? '' : snapshot ? t('{0} 条新资讯',0)
    : syncStatus && !busy ? t('简报暂不可用。') : t('正在读取官方发布…');
  el('feed-title').textContent = t(mode === 'cases' ? '事件索引' : labels[mode]);
  el('feed-note').textContent = note;
  el('count').textContent = brief
    ? snapshot ? t(total === 1 ? '1 条新资讯' : '{0} 条新资讯',total) : ''
    : t('{0} 条',total);
  el('sync-box').hidden = mode === 'cases';
  el('workspace-tools').hidden = mode === 'cases';
  el('sync-status').textContent = syncStatus ? t(syncStatus) : sourceStatus();
  el('sync').disabled = busy;
  el('kind').disabled = mode === 'stars';
  el('rank').disabled = ranking || !snapshot?.rankable;
  el('rank-status').textContent = rankMessage || t(model.configured ? '华为云已配置 · 可评估当前候选' : '未配置华为云 MaaS 密钥 · 当前使用规则预览');
  el('more').hidden = total <= rowsShown;
  if (el('sources').closest('details').open) drawSources();
  const list = el('event-list');
  const history = el('historical-reading');
  const scroll = list.scrollTop;
  const focused = document.activeElement?.dataset.eventId;
  list.replaceChildren(...items.map(eventButton));
  history.hidden = !reading;
  el('historical-reading-item').replaceChildren(...(reading ? [eventButton(reading)] : []));
  list.scrollTop = scroll;
  if (focused) [...list.children, ...el('historical-reading-item').children].find(row=>row.dataset.eventId===focused)?.focus({preventScroll:true});
  if (!items.length) list.append(make('p','empty',emptyBrief || t(busy ? '正在读取官方发布…' : '当前没有可展示的发布记录。')));
  if (brief || items.length || snapshot || !renderedDetail) drawDetail(available.find(item => item.id === selected),emptyBrief || undefined);
}
function drawSources() {
  const list = el('sources');
  const rows = snapshot?.sources || [];
  list.replaceChildren(...rows.map(source => {
    const row = make('li','');
    const lastSuccess = source.ok ? t('上次成功同步 · {0} MYT',formatTime(source.ok)) : t('尚无成功同步记录');
    row.append(make('span','',t(source.name)), make('small','',lastSuccess));
    if (source.error) {
      const detail = source.error.split(' · ').map(part => t(part)).join(' · ');
      row.append(make('small','source-error',t('错误 · {0}',detail)));
      if (source.checked) row.append(make('small','',t('上次尝试 · {0} MYT',formatTime(source.checked))));
    } else if (source.ok) {
      row.append(make('small','',source.count ? t('{0} 条',source.count) : t('暂无相关条目')));
    }
    return row;
  }));
}

function sourceStatus() {
  const {total,healthy,errors} = snapshot?.health || {};
  if (!total) return t('等待首次同步。');
  const key = mode === 'stars' ? '{0} / {1} 个仓库已采样' : '{0} / {1} 个资讯源已同步';
  return t(key,healthy,total) + (errors ? t(' · {0} 个暂不可用',errors) : '');
}

async function sync(nudge = false, auto = false) {
  if (filePreview || (mode === 'cases' && profile !== 'custom')) { draw(); return; }
  feedRequest?.abort();
  const controller = new AbortController();
  feedRequest = controller;
  busy = true;
  if (nudge || !snapshot) {
    syncStatus = '正在读取资讯服务…';
    draw();
  }
  try {
    if (nudge) await radarApi('refresh',{},controller.signal);
    const next = await radarApi('radar',radarRequest(),controller.signal);
    if (controller !== feedRequest) return;
    snapshot = next;
    syncStatus = '';
  } catch (error) {
    if (controller !== feedRequest) return;
    syncStatus = snapshot ? '同步暂不可用，显示上一次数据。' : error.message;
  } finally {
    if (controller === feedRequest) {
      feedRequest = null;
      busy = false;
      draw();
    }
  }
  if (auto && snapshot?.canAutoRank && model.configured && !document.hidden) {
    void runRanking(true);
  }
}

function openProfile() {
  const form = el('profile-form');
  const settings = customProfile || {role:'',tools:'',goals:'',exclude:'',domains:[],auto:false};
  for (const key of ['role','tools','goals','exclude']) form.elements[key].value = settings[key] || '';
  for (const checkbox of form.querySelectorAll('[name="domains"]')) checkbox.checked = settings.domains.includes(checkbox.value);
  form.elements.auto.checked = !!settings.auto;
  el('profile-status').textContent = '';
  const dialog = el('profile-dialog');
  if (!dialog.open) {
    const trigger = document.activeElement?.matches('button, select') ? document.activeElement : el('edit-profile');
    showSpectrumDialog(dialog,trigger);
  }
}

async function saveProfile(event) {
  event.preventDefault();
  const values = new FormData(event.currentTarget);
  const settings = {domains:values.getAll('domains'),auto:values.has('auto')};
  for (const key of ['role','tools','goals','exclude']) settings[key] = values.get(key).trim();
  if (!settings.role && !settings.tools && !settings.goals && !settings.domains.length) {
    el('profile-status').textContent = t('请至少填写角色、工具、目标或选择一个领域。');
    return;
  }
  const submit = event.currentTarget.querySelector('button[type="submit"]');
  if (account) {
    submit.disabled = true;
    try {
      if (!await saveAccountProfile({choice:'custom',profile:settings})) return;
    } catch (error) {
      el('profile-status').textContent = accountFailure(error);
      return;
    } finally {
      submit.disabled = false;
    }
  } else {
    write('custom-profile',settings);
    write('profile','custom');
  }
  customProfile = settings;
  profile = 'custom';
  clearFeed();
  el('profile-dialog').close();
  draw();
  void sync();
  document.dispatchEvent(new Event('spectrum:profile'));
}

function drawModelStatus() {
  const state = filePreview ? '本地文件' : model.verified ? '已验证' : model.configured ? '已配置' : '未配置';
  const entry = el('open-model');
  entry.toggleAttribute('data-configured', Boolean(model.configured));
  el('model-indicator').textContent = t(state);
  el('model-status').textContent = model.configured
    ? t(model.verified ? '华为云排序已验证 · {0}' : '已保存配置 · {0}。可用资讯排序验证。',model.model)
    : t('当前会话尚未配置模型。');
  el('model-form').querySelector('[type="submit"]').disabled = modelBusy;
  el('forget-model').disabled = modelBusy || !model.configured;
}

function openModel(trigger) {
  if (filePreview) {
    location.assign(liveDemo + '?configure=huawei' + (location.hash || '#radar'));
    return;
  }
  const dialog = el('model-dialog');
  if (dialog.open) return;
  const fields = el('model-form').elements;
  if (model.configured) {
    fields.region.value = model.region;
    fields.model.value = model.model;
  }
  fields.key.value = '';
  el('model-error').textContent = '';
  drawModelStatus();
  showSpectrumDialog(dialog,trigger);
  fields.key.focus();
}

async function refreshModel() {
  if (filePreview) return;
  const owner = accountVersion;
  const revision = modelRevision;
  let next = {configured:false};
  try { next = await radarApi('model'); }
  catch { /* Model settings are optional. */ }
  if (owner !== accountVersion || revision !== modelRevision) return;
  model = next;
  draw();
}

async function saveModel(event) {
  event.preventDefault();
  if (modelBusy) return;
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const owner = accountVersion;
  modelBusy = true;
  modelRevision += 1;
  el('model-error').textContent = '';
  drawModelStatus();
  try {
    const next = await radarApi('model',{...values, owner:account?.id ?? null});
    if (owner !== accountVersion) return;
    model = next;
    form.elements.key.value = '';
    clearFeed();
    void sync();
  } catch (error) {
    if (owner === accountVersion) el('model-error').textContent = accountFailure(error);
  } finally {
    modelBusy = false;
    draw();
  }
}

async function forgetModel() {
  if (modelBusy || !model.configured) return;
  const owner = accountVersion;
  modelBusy = true;
  modelRevision += 1;
  el('model-error').textContent = '';
  drawModelStatus();
  try {
    await radarApi('model/forget',{owner:account?.id ?? null});
    if (owner !== accountVersion) return;
    model = {configured:false};
    el('model-form').reset();
    clearFeed();
    void sync();
  } catch (error) {
    if (owner === accountVersion) el('model-error').textContent = accountFailure(error);
  } finally {
    modelBusy = false;
    draw();
  }
}

async function runRanking(automatic = false) {
  if (ranking || mode === 'cases') return;
  if (!model.configured) { if (!automatic) openModel(el('rank')); return; }
  const profileVersion = rankingVersion;
  const request = radarRequest();
  ranking = true;
  rankMessage = t('华为云模型正在评估资讯…');
  draw();
  try {
    const reply = await radarApi('rank',{...request,automatic});
    if (profileVersion !== rankingVersion) return;
    if (reply.skip) {
      rankMessage = !automatic && reply.skip === 'no_candidates' ? t('当前列表已评估。可切换领域查看新的候选。') : '';
      return;
    }
    modelRevision += 1;
    model.verified = true;
    if (request.limit === rowsShown) {
      feedRequest?.abort();
      feedRequest = null;
      busy = false;
      syncStatus = '';
      snapshot = reply.view;
    } else {
      void sync();
    }
    rankMessage = t('{0} 已评估当前列表 {1} 条 · 优先提醒 {2} 条',reply.model,reply.view.ranked,reply.view.priorityAlerts);
  } catch (error) {
    if (profileVersion === rankingVersion) rankMessage = accountFailure(error) + t(' 未评估条目继续使用规则预览。');
    if (error.status === 412) void refreshModel();
  } finally {
    ranking = false;
    draw();
  }
}

el('show-live').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (filePreview) return;
  event.preventDefault();
  const modes = el('modes');
  const liveButton = modes.querySelector('[data-mode="live"]');
  liveButton.click();
  liveButton.focus({ preventScroll: true });
  modes.scrollIntoView({ block: 'start' });
});
el('sync').addEventListener('click',() => { void sync(true); });
el('profile').addEventListener('change', async event => {
  const field = event.currentTarget;
  const choice = field.value;
  if (choice === 'custom' && !customProfile) { openProfile(); draw(); return; }
  if (account) {
    field.disabled = true;
    try {
      if (!await saveAccountProfile({choice})) return;
    } catch (error) {
      el('account-live-status').textContent = accountFailure(error);
      draw();
      return;
    } finally {
      field.disabled = false;
    }
  } else {
    write('profile',choice);
  }
  profile = choice;
  clearFeed();
  draw();
  void sync();
  document.dispatchEvent(new Event('spectrum:profile'));
});
el('modes').addEventListener('click',event => {
  const button = event.target.closest('button[data-mode]');
  if (!button) return;
  if (filePreview && button.dataset.mode !== 'cases') {
    location.assign(liveDemo + '?mode=' + button.dataset.mode + '#modes');
    return;
  }
  const previous = event.currentTarget.querySelector('[aria-pressed="true"]');
  if (mode === button.dataset.mode) return;
  const nextMode = button.dataset.mode;
  const direction = previous && button.offsetLeft > previous.offsetLeft ? 1 : -1;
  mode = nextMode;
  rowsShown = 30;
  clearFeed();
  draw();
  void sync().then(() => { if (mode === nextMode && previous) window.radarMotion?.rows(direction); });
});
for (const name of ['domain','kind','query']) {
  el(name).addEventListener(name === 'query' ? 'input' : 'change', () => {
    rowsShown = 30;
    clearFeed();
    if (name === 'query') queryTimer = setTimeout(() => void sync(), 220);
    else void sync();
  });
}
el('more').addEventListener('click', () => {
  rowsShown += 30;
  void sync();
});
el('sources').closest('details').addEventListener('toggle',event => {
  if (event.currentTarget.open) drawSources();
});
el('rank').addEventListener('click', () => { void runRanking(); });
el('edit-profile').addEventListener('click', () => openProfile());
el('close-profile').addEventListener('click', () => el('profile-dialog').close());
el('profile-form').addEventListener('submit',saveProfile);
el('open-model').addEventListener('click',() => openModel(el('open-model')));
el('close-model').addEventListener('click',() => el('model-dialog').close());
el('model-dialog').addEventListener('close',() => {
  if (!el('model-dialog').open) el('model-form').elements.key.value = '';
});
el('model-form').addEventListener('submit',saveModel);
el('forget-model').addEventListener('click',() => { void forgetModel(); });
el('language-toggle').addEventListener('click', () => {
  window.radarMotion?.finishIntro();
  language = language === 'en' ? 'zh-CN' : 'en';
  try { localStorage.setItem(languageKey,language); } catch { /* storage is optional */ }
  applyLanguage();
  clearFeed();
  drawAccountUI();
  draw();
  void sync();
  document.dispatchEvent(new Event('spectrum:language'));
});
for (const [select, options] of [['domain',radarDomains], ['kind',radarKinds]]) {
  for (const [value,label] of Object.entries(options)) {
    const option = make('option','',label);
    option.value = value;
    option.dataset.en = english[label];
    el(select).append(option);
  }
}
for (const [value,name] of Object.entries(radarDomains)) {
  const label = make('label','check-row');
  const checkbox = make('input','');
  checkbox.type = 'checkbox';
  checkbox.name = 'domains';
  checkbox.value = value;
  const text = make('span','',name);
  text.dataset.en = english[name];
  label.append(checkbox,text);
  el('profile-domains').append(label);
}
localizeTree(el('sync-box'));
localizeTree(el('profile-domains'));
const accountReady = initAccountUI();
if (filePreview) {
  el('file-preview').hidden = false;
  el('show-live').href = liveDemo + '#modes';
  for (const link of document.querySelectorAll('.nav-track a[data-route]')) {
    if (link.dataset.route !== 'radar') link.href = liveDemo + link.hash;
  }
  const probe = new Image();
  probe.onload = () => location.replace(liveDemo + (location.hash || '#radar'));
  probe.src = new URL('spectrum-wave.jpg',liveDemo).href;
} else {
  const entry = new URL(location.href);
  const requestedMode = entry.searchParams.get('mode');
  if (Object.hasOwn(labels, requestedMode)) mode = requestedMode;
  if (entry.searchParams.get('configure') === 'huawei') {
    entry.searchParams.delete('configure');
    history.replaceState(history.state,'',entry);
    void accountReady.then(() => openModel(el('open-model')));
  }
}
draw();
void refreshModel();
void Promise.resolve(accountReady).then(() => sync(false, true));
setInterval(() => { if (!document.hidden && !busy) void sync(false, true); },syncInterval);
document.addEventListener('visibilitychange',() => { if (!document.hidden && !busy) void sync(false, true); });
