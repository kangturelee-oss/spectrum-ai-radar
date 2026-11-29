'use strict';

(() => {
  const node = id => el('hub-' + id);
  const say = (zh, en) => language === 'en' ? en : zh;
  const link = (href, label, className) => Object.assign(make('a', className, label), {href});
  const button = (label, handler, className = '') => {
    const control = make('button', 'hub-button ' + className, label);
    control.type = 'button';
    control.addEventListener('click', handler);
    return control;
  };
  const blank = (q = '') => ({q, domain:'', kind:'', source:'', sort:'recommended'});
  const scopes = {news:blank(), circles:blank(), questions:blank()};
  let section = {name:'radar'};
  let version = 0;
  let model = null;
  let headingPending = false;
  let headingText = '';
  let compose = null;
  let pending = false;
  let composerVersion = 0;
  let latestQuestion = 0;
  let newQuestions = 0;
  let checkingUpdates = false;
  let seenQuestion = read('seen-question', null);

  const copy = () => ({
    news: [say('全部资讯','All AI news'), say('浏览近三个月已收录的论文、开源发布、官方公告和行业动态。',
      'Browse three months of indexed papers, open-source releases, official announcements and industry updates.')],
    circles: [say('话题圈子','Circles'), say('围绕一个工具、行业或研究方向建立圈子，分享实践和经验。',
      'Create a circle around a tool, an industry or a research topic to share what you learn.')],
    questions: [say('互助问答','Community Q&A'), say('遇到实际 AI 问题就发帖。推荐优先显示相关领域和暂时无人回答的问题。',
      'Post a practical AI question. Recommendations prioritize your fields and unanswered questions.')],
    reputation: [say('用户等级','Community levels'), say('帮助他人解决问题，凭回答获得的评分积累经验。',
      'Earn experience from ratings on the answers you give.')],
    thread: [say('帖子详情','Thread'), '']
  });

  function route() {
    const hash = location.hash.slice(1);
    const match = /^(circles|post)\/([1-9]\d{0,9})$/.exec(hash);
    if (match) return {name:match[1] === 'post' ? 'thread' : 'circles', id:Number(match[2]), key:hash};
    const name = ['news','circles','questions','reputation'].includes(hash) ? hash : 'radar';
    return {name, key:name};
  }

  function scope(current = section) {
    if (current.name === 'circles' && current.id) return scopes[current.key] ??= blank();
    return scopes[current.name];
  }

  async function get(path, params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([,value]) => value !== '' && value != null));
    return radarApi(query.size ? path + '?' + query : path);
  }

  function errorText(error) {
    const messages = {
      invalid_community_input:say('请检查标题、正文长度和必填字段。','Check the title, body length and required fields.'),
      circle_name_taken:say('这个圈子名已经有了。','A circle with this name already exists.'),
      community_not_found:say('这个圈子、帖子或回复暂时无法找到。','This circle, post or reply could not be found.'),
      cannot_rate_self:say('请给其他成员的回答评分。','You can rate answers from other members.'),
      invalid_rating:say('请选择 0 到 5 的整数。','Choose a whole number from 0 to 5.')
    };
    return messages[error.code] || accountFailure(error);
  }

  function status(label = '', error = false) {
    node('status').textContent = label;
    node('status').toggleAttribute('data-error',error);
  }

  function setRoute(initial = false) {
    const next = route();
    if (!initial && next.key === section.key) return;
    if (node('compose').open) node('compose').close();
    window.radarMotion?.finishHeading();
    const previous = section;
    section = next;
    model = null;
    headingPending = true;
    version += 1;
    const radar = section.name === 'radar';
    node('main').hidden = radar;
    el('radar-main').hidden = !radar;
    const active = section.name === 'thread' ?
      (['circles','questions'].includes(previous.name) ? previous.name : '') : section.name;
    markNav(active);
    const skip = document.querySelector('.skip-link');
    skip.href = radar ? '#workspace' : '#hub-title';
    renderSkip();
    if (radar) {
      if (!initial && location.hash === '#radar') window.scrollTo({top:0,behavior:'instant'});
    } else {
      window.radarMotion?.finishIntro();
      node('content').replaceChildren();
      renderHeading();
      renderFilters();
      renderUpdate();
      void load();
      if (!initial) node('title').focus({preventScroll:true});
      window.scrollTo({top:0, behavior:'instant'});
    }
    if (section.name === 'questions') markQuestions();
  }

  function markNav(active) {
    for (const anchor of document.querySelectorAll('.hub-nav a')) {
      if (anchor.dataset.route === active) anchor.setAttribute('aria-current','page');
      else anchor.removeAttribute('aria-current');
    }
    window.radarMotion?.menu();
  }

  function renderSkip() {
    const skip = document.querySelector('.skip-link');
    skip.textContent = section.name === 'radar' ? say('跳到事件工作区','Skip to workspace') : say('跳到当前分区','Skip to current section');
  }

  function renderHeading() {
    if (section.name === 'radar') return;
    const [title, description] = copy()[section.name];
    const circle = section.name === 'circles' ? model?.circle : null;
    const post = section.name === 'thread' ? model?.post : null;
    const heading = node('title');
    const label = circle?.name || post?.title || title;
    if (headingText !== label) {
      window.radarMotion?.finishHeading();
      headingText = heading.textContent = label;
    }
    node('description').textContent = circle?.description || description;
    const back = node('back');
    back.hidden = !(circle || post || (section.id && section.name === 'circles'));
    if (circle || (!post && section.name === 'circles')) {
      back.href = '#circles';
      back.textContent = say('全部圈子','All circles');
    } else if (post) {
      back.href = post.circle ? '#circles/' + post.circle : '#questions';
      back.textContent = post.circle_name || say('互助问答','Community Q&A');
      markNav(post.circle ? 'circles' : 'questions');
    }
    const action = node('action');
    action.hidden = !composeMode() && section.name !== 'news';
    const labels = {
      circle:say('创建圈子','Create a circle'), post:say('发布圈子帖','Write a post'),
      question:say('发帖求助','Ask for help'), reply:say('写回复','Reply')
    };
    action.textContent = section.name === 'news' ? say('刷新资讯','Refresh news') : labels[composeMode()] || '';
    if (headingPending && (!section.id || post || circle)) {
      headingPending = false;
      window.radarMotion?.heading(heading);
    }
  }

  function composeMode() {
    if (section.name === 'circles') return section.id ? 'post' : 'circle';
    if (section.name === 'questions') return 'question';
    if (section.name === 'thread' && model?.post) return 'reply';
    return '';
  }

  function select(options, value, accessible, changed) {
    const control = make('select');
    control.setAttribute('aria-label',accessible);
    for (const [key,label] of options) control.options.add(new Option(label,key));
    control.value = value;
    control.addEventListener('change',() => changed(control.value));
    return control;
  }

  const fields = () => Object.entries(radarDomains).map(([key,value]) => [key,t(value)]);
  const kinds = () => Object.entries(radarKinds).filter(([key]) => key !== 'github').map(([key,value]) => [key,t(value)]);
  const sourceLabel = value => t(value);

  function renderFilters() {
    const filter = scope();
    node('toolbar').hidden = !filter;
    if (!filter) return;
    const query = node('query');
    query.placeholder = section.name === 'news' ? say('搜索标题、摘要或来源','Search titles, summaries or sources')
      : section.name === 'questions' ? say('搜索问题或回答','Search questions or answers')
      : section.id ? say('搜索这个圈子的帖子','Search posts in this circle') : say('搜索圈子、帖子或回复','Search circles, posts or replies');
    if (document.activeElement !== query) query.value = filter.q;
    const bar = node('filters');
    const focused = document.activeElement?.dataset.hubFilter;
    bar.replaceChildren();
    const change = key => value => {
      filter[key] = value;
      void load();
    };
    const add = (key,options,label) => {
      const control = select(options,filter[key],label,change(key));
      control.dataset.hubFilter = key;
      bar.append(control);
      if (focused === key) control.focus({preventScroll:true});
    };
    if (section.name === 'news') {
      const providers = model?.sources || [];
      add('domain',[['',say('全部领域','All fields')],...fields()],say('按领域筛选','Filter by field'));
      add('kind',[['',say('全部类型','All types')],...kinds()],say('按类型筛选','Filter by type'));
      add('source',[['',say('全部来源','All sources')],...providers.map(value => [value,sourceLabel(value)])],say('按来源筛选','Filter by source'));
    } else if (section.name === 'questions') {
      add('sort',[
        ['recommended',say('为你推荐','Recommended')],['latest',say('最新发布','Latest')],
        ['unanswered',say('等待回答','Unanswered')]
      ],say('问题排序','Sort questions'));
    }
  }

  function showDate(stamp) {
    const locale = language === 'en' ? 'en-MY' : 'zh-CN';
    const element = make('time','',new Intl.DateTimeFormat(locale,{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium'}).format(stamp));
    element.dateTime = new Date(stamp).toISOString();
    return element;
  }
  function tags(values) {
    const row = make('div','topic-list');
    row.append(...values.map(key => make('span','topic',t(radarDomains[key]))));
    return row;
  }
  const empty = message => make('p','hub-empty',message);
  const formatted = (value, decimals = 0) => new Intl.NumberFormat(language,{maximumFractionDigits:decimals}).format(value);

  function newsCard(item) {
    const card = make('article','hub-card');
    const meta = make('div','hub-meta');
    const heading = make('h2');
    const out = link(item.url,item.title);
    out.target = '_blank';
    out.rel = 'noopener noreferrer';
    heading.append(out);
    meta.append(make('span','hub-type',t(radarKinds[item.kind])),make('span','',sourceLabel(item.source)),
      publicationTime(item),recordTime('采集时间',item.collectedAt));
    card.append(meta,heading);
    const summary = item.summary.replace(/^arXiv:[^ ]+ Announce Type: .*? Abstract:\s*/i,'');
    if (summary) card.append(make('p','',summary.slice(0,240) + (summary.length > 240 ? '…' : '')));
    card.append(tags(item.domains));
    return card;
  }

  function postCard(item) {
    const card = make('article','hub-card');
    const meta = make('div','hub-meta');
    const heading = make('h3');
    heading.append(link('#post/' + item.id,item.title));
    if (item.circle_name) meta.append(link('#circles/' + item.circle,item.circle_name,'hub-type'));
    meta.append(make('span','',item.username),showDate(item.created),make('span','',say(item.replies + ' 条回复',item.replies + (item.replies === 1 ? ' reply' : ' replies'))));
    card.append(meta,heading,make('p','',item.excerpt),tags(item.tags));
    return card;
  }

  function circleCard(item) {
    const card = make('article','hub-card');
    const heading = make('h3');
    heading.append(link('#circles/' + item.id,item.name));
    card.append(heading,make('p','',item.description),make('div','hub-meta',say(item.posts + ' 篇帖子',item.posts + (item.posts === 1 ? ' post' : ' posts'))));
    return card;
  }

  function showNews(content, data) {
    const label = say(
      data.from + ' 至 ' + data.to + ' · ' + formatted(data.total) + ' 条 · ' + data.sources.length + ' 个已收录来源',
      data.from + ' to ' + data.to + ' · ' + formatted(data.total) + ' items · ' + data.sources.length + ' indexed sources');
    const syncing = data.coverage.arxivPending ? say(' · arXiv 历史回填中',' · Importing arXiv history') : '';
    const failures = data.coverage.failed ? say(' · 部分历史来源待重试',' · Some archive sources await retry') : '';
    status(label + syncing + failures);
    const container = make('div','hub-news');
    container.append(...(data.items.length ? data.items.map(newsCard) : [empty(say('没有符合条件的资讯。','No news matches these filters.'))]));
    content.append(container);
  }

  function showPosts(content, data) {
    const circles = data.circles;
    const list = make('section','hub-list');
    const isQuestions = section.name === 'questions';
    list.append(make('h2','',isQuestions ? say('问题列表','Questions') : say('帖子列表','Posts')));
    list.append(...(data.items.length ? data.items.map(postCard) : [empty(
      scope()?.q ? say('没有匹配的帖子。','No posts match your search.') :
        isQuestions ? say('还没有符合条件的问题。','There are no questions in this view yet.') :
          say('还没有帖子，可以进圈发布第一篇。','There are no posts yet. Open a circle to write the first one.')
    )]));
    if (circles) {
      const grid = make('div','hub-grid');
      const side = make('aside','hub-list');
      side.append(make('h2','',say('圈子目录','Circle directory')));
      side.append(...(circles.items.length ? circles.items.map(circleCard) : [empty(say('还没有符合条件的圈子。','There are no circles matching this view.'))]));
      if (circles.next != null) side.append(button(say('查看更多圈子','Load more circles'), () => void moreCircles()));
      grid.append(list,side);
      content.append(grid);
    } else {
      content.append(list);
    }
  }

  function replyCard(item, canRate) {
    const card = make('article','hub-card hub-reply');
    const meta = make('div','hub-meta');
    meta.append(make('span','',item.username), showDate(item.created));
    card.append(meta,make('p','hub-body',item.body));
    if (!canRate) return card;
    const scores = make('div','hub-score');
    const rating = item.votes ? say(
      formatted(item.average,2) + ' / 5 · ' + item.votes + ' 人评分 · ' + item.xp + ' XP',
      formatted(item.average,2) + ' / 5 · ' + item.votes + (item.votes === 1 ? ' rating' : ' ratings') + ' · ' + item.xp + ' XP'
    ) : say('暂无评分','No ratings yet');
    scores.append(make('b','',rating));
    if (!item.mine) {
      for (let score = 0; score <= 5; score += 1) {
        const control = button(String(score), () => void rate(item,score,scores));
        control.setAttribute('aria-label',say('帮助程度 ' + score + ' 分','Helpfulness ' + score + ' out of 5'));
        control.setAttribute('aria-pressed',String(item.my_score === score));
        scores.append(control);
      }
    }
    card.append(scores);
    return card;
  }

  function showThread(content, data) {
    const {post, replies} = data;
    const thread = make('div','hub-thread');
    const intro = make('article','hub-card');
    const meta = make('div','hub-meta');
    meta.append(make('span','',post.username), showDate(post.created));
    intro.append(meta,make('p','hub-body',post.body),tags(post.tags));
    const list = make('section','hub-list');
    list.append(make('h2','',post.circle ? say('回复','Replies') : say('回答','Answers')));
    list.append(...(replies.items.length ? replies.items.map(item => replyCard(item,!post.circle)) : [empty(say('还没有回复。','There are no replies yet.'))]));
    thread.append(intro,list);
    content.append(thread);
  }

  function showLevels(content, data) {
    const grid = make('div','hub-grid');
    const main = make('section','hub-card hub-level');
    const board = make('section','hub-card');
    main.append(make('h2','',say('我的成长','My progress')));
    if (data.me) {
      const {level, xp, average, votes} = data.me;
      main.append(make('strong','',say('等级 ' + level,'Level ' + level)));
      const progress = make('progress');
      progress.max = data.perLevel;
      progress.value = xp % data.perLevel;
      progress.setAttribute('aria-label',say('到下一级的进度','Progress to next level'));
      main.append(progress, make('p','',formatted(xp) + ' XP · ' + (votes ?
        say('均分 ' + formatted(average,2) + ' / 5','Average ' + formatted(average,2) + ' / 5') : say('暂无评分','No ratings yet'))));
    } else {
      main.append(button(say('登录查看等级','Sign in to view your level'), () => el('account-button').click()));
    }
    const rules = make('p','hub-status',say(
      '每条回答的经验为平均分 × 10 后向下取整，每 100 XP 升一级。每人对每条回答可留一个 0–5 分的评价，修改评分后重新计算经验。',
      'Each answer earns its average rating × 10, rounded down. Every 100 XP adds a level. Each reader can leave one score from 0 to 5 per answer and update it later.'
    ));
    main.append(rules);
    board.append(make('h2','',say('贡献榜','Leaderboard')));
    if (!data.leaders.length) {
      board.append(empty(say('还没有收到评分的回答。','No answers have received ratings yet.')));
    } else {
      const list = make('ol','hub-leaders');
      for (const row of data.leaders) {
        const item = make('li');
        item.append(make('span','',row.username),make('small','',say('等级 ' + row.level,'Level ' + row.level) + ' · ' + formatted(row.xp) + ' XP'));
        list.append(item);
      }
      board.append(list);
    }
    grid.append(main,board);
    content.append(grid);
  }

  function render({animate = true, start = 0} = {}) {
    if (!model) return;
    const content = node('content');
    content.replaceChildren();
    renderHeading();
    if (section.name === 'news') showNews(content,model);
    else if (section.name === 'thread') showThread(content,model);
    else if (section.name === 'reputation') showLevels(content,model);
    else showPosts(content,model);
    const next = model.next ?? model.replies?.next;
    node('more').hidden = next == null;
    node('more').disabled = false;
    if (animate) {
      const blocks = [...content.querySelectorAll('.hub-card, .hub-empty')].slice(start,start + 4);
      window.radarMotion?.hub(blocks);
    }
  }

  async function modelFor(current, offset, pageToken) {
    const params = scope(current);
    switch (current.name) {
      case 'news': return get('archive',{...params,page:pageToken});
      case 'questions': return get('community/questions',{
        ...params, offset, choice:profile, domains:!account && profile === 'custom' ? customProfile?.domains?.join(',') : ''
      });
      case 'circles': {
        const posts = get('community/posts',{circle:current.id,q:params.q,offset});
        if (current.id || offset) return posts;
        const [result,circles] = await Promise.all([posts,get('community/circles',{q:params.q})]);
        return {...result,circles};
      }
      case 'thread': return get('community/thread',{id:current.id,offset});
      case 'reputation': return get('community/reputation');
      default: return null;
    }
  }

  async function load(append = false) {
    if (section.name === 'radar') return;
    const request = ++version;
    const current = section;
    const old = model;
    const previous = old?.next ?? old?.replies?.next;
    const more = node('more');
    more.disabled = true;
    node('content').setAttribute('aria-busy','true');
    if (!append) {
      more.hidden = true;
      status(say('加载中…','Loading…'));
    }
    try {
      const data = await modelFor(current, append && current.name !== 'news' ? previous : 0, append ? previous : '');
      if (version !== request) return;
      if (append && current.name === 'thread') data.replies.items = [...old.replies.items, ...data.replies.items];
      else if (append) {
        const seen = new Set(old.items.map(item => item.id));
        data.items = [...old.items,...data.items.filter(item => !seen.has(item.id))];
        if (old.circles) data.circles = old.circles;
      }
      model = data;
      status();
      if (!append) renderFilters();
      render({start:append ? (old.items?.length ?? old.replies.items.length + 1) : 0});
      if (current.name === 'questions') void pollQuestions();
    } catch (error) {
      if (version === request) {
        status(errorText(error),true);
        more.hidden = !append;
      }
    } finally {
      if (version === request) {
        node('content').removeAttribute('aria-busy');
        more.disabled = false;
      }
    }
  }

  async function moreCircles() {
    const current = model;
    const request = version;
    try {
      const data = await get('community/circles',{q:scope().q,offset:current.circles.next});
      if (version !== request || model !== current) return;
      const seen = new Set(current.circles.items.map(item => item.id));
      model = {...current,circles:{...data,items:[...current.circles.items,...data.items.filter(item => !seen.has(item.id))]}};
      render({animate:false});
    } catch (error) {
      if (version === request) status(errorText(error),true);
    }
  }

  function renderUpdate() {
    const badge = el('question-badge');
    const show = newQuestions > 0;
    badge.hidden = !show;
    badge.textContent = newQuestions > 99 ? '99+' : String(newQuestions);
    badge.setAttribute('aria-label',say(newQuestions + ' 个新问题',newQuestions + ' new questions'));
    node('new').hidden = section.name !== 'questions' || !show;
    node('new').textContent = say('查看 ' + newQuestions + ' 个新问题','Show ' + newQuestions + ' new ' + (newQuestions === 1 ? 'question' : 'questions'));
  }

  function markQuestions() {
    if (latestQuestion > (seenQuestion ?? -1)) {
      seenQuestion = latestQuestion;
      write('seen-question',seenQuestion);
    }
    newQuestions = 0;
    renderUpdate();
  }

  async function pollQuestions() {
    if (checkingUpdates || document.hidden) return;
    checkingUpdates = true;
    const baseline = seenQuestion;
    try {
      const data = await get('community/updates',{after:baseline});
      latestQuestion = data.latest;
      if (baseline == null || latestQuestion < baseline) {
        seenQuestion = latestQuestion;
        write('seen-question',seenQuestion);
        newQuestions = 0;
      } else if (baseline === seenQuestion) {
        newQuestions = data.new;
      }
      renderUpdate();
    } catch {
      // The next poll can recover without interrupting the current view.
    } finally {
      checkingUpdates = false;
    }
  }

  function field(form, name, label, options = {}) {
    const wrapper = make('label','',label);
    const control = make(options.rows ? 'textarea' : 'input');
    control.name = name;
    control.required = true;
    control.minLength = options.min || 1;
    control.maxLength = options.max;
    if (options.rows) control.rows = options.rows;
    if (options.hint) control.placeholder = options.hint;
    wrapper.append(control);
    form.append(wrapper);
  }

  function openComposer() {
    if (!account) {
      el('account-button').click();
      return;
    }
    const mode = composeMode();
    if (!mode) return;
    compose = {mode, current:section, owner:account.id};
    ++composerVersion;
    const form = node('compose-form');
    pending = false;
    form.replaceChildren();
    node('compose-status').textContent = '';
    node('compose-title').textContent = node('action').textContent;
    if (mode === 'circle') {
      field(form,'name',say('圈子名称','Circle name'),{min:2,max:55});
      field(form,'description',say('讨论范围','What the circle is about'),{max:400,rows:3});
    } else {
      if (mode !== 'reply') field(form,'title',say('标题','Title'),{min:3,max:140});
      if (mode === 'question') {
        const label = make('label','',say('问题领域','Question field'));
        const domain = select([['',say('自动识别','Auto-detect')],...fields()], '', say('问题领域','Question field'), () => {});
        domain.name = 'domain';
        label.append(domain);
        form.append(label);
      }
      field(form,'body',say(mode === 'reply' ? '回复内容' : '正文', mode === 'reply' ? 'Reply' : 'Body'),{
        max:mode === 'reply' ? 2000 : 3000, rows:7,
        hint:mode === 'question' ? say('写明目标、工具版本、报错和已经试过的方法。','Describe your goal, tool versions, error and what you already tried.') : ''
      });
    }
    const send = make('button','hub-button primary',say('发布','Publish'));
    send.type = 'submit';
    form.append(send);
    showSpectrumDialog(node('compose'),node('action'));
  }

  async function submit(event) {
    event.preventDefault();
    if (pending || !compose || account?.id !== compose.owner) return;
    const token = composerVersion;
    const {mode,current,owner} = compose;
    const form = event.currentTarget;
    const send = form.querySelector('button');
    const data = Object.fromEntries(new FormData(form));
    data.owner = owner;
    if (mode === 'post') data.circle = current.id;
    if (mode === 'reply') data.post = current.id;
    pending = true;
    send.disabled = true;
    try {
      const result = await radarApi('community/' + (mode === 'question' ? 'post' : mode),data);
      if (token !== composerVersion) return;
      node('compose').close();
      if (mode === 'reply') void load();
      else location.hash = (mode === 'circle' ? 'circles/' : 'post/') + result.id;
    } catch (error) {
      if (token === composerVersion) node('compose-status').textContent = errorText(error);
    } finally {
      if (token === composerVersion) pending = false;
      send.disabled = false;
    }
  }

  async function rate(item, score, controls) {
    if (!account) {
      el('account-button').click();
      return;
    }
    const owner = account.id;
    const current = model;
    const target = controls.parentElement;
    controls.querySelectorAll('button').forEach(control => { control.disabled = true; });
    try {
      const result = await radarApi('community/rate',{reply:item.id,score,owner});
      if (account?.id !== owner) return;
      if (model !== current) {
        if (section.name === 'thread') void load();
        return;
      }
      Object.assign(item,result);
      const replacement = replyCard(item,true);
      target.replaceWith(replacement);
      replacement.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      status(say('已记录评分。','Rating saved.'));
      window.radarMotion?.hub([replacement.querySelector('.hub-score b')]);
    } catch (error) {
      if (model === current) status(errorText(error),true);
    } finally {
      controls.querySelectorAll('button').forEach(control => { control.disabled = false; });
    }
  }

  el('hub-search').addEventListener('submit',event => {
    event.preventDefault();
    scope().q = node('query').value.trim();
    void load();
  });
  node('query').addEventListener('search',() => {
    if (scope() && !node('query').value && scope().q) {
      scope().q = '';
      void load();
    }
  });
  node('more').addEventListener('click',() => void load(true));
  node('new').addEventListener('click',() => {
    scopes.questions = {...blank(),sort:'latest'};
    node('query').value = '';
    markQuestions();
    renderFilters();
    void load();
  });
  node('action').addEventListener('click',() => {
    if (section.name === 'news') void load();
    else openComposer();
  });
  node('close').addEventListener('click',() => node('compose').close());
  node('compose').addEventListener('close',() => {
    if (node('compose').open) return;
    ++composerVersion;
    compose = null;
  });
  node('compose-form').addEventListener('submit',submit);
  document.querySelector('.skip-link').addEventListener('click',event => {
    if (section.name !== 'radar') {
      event.preventDefault();
      node('title').focus();
    }
  });
  window.addEventListener('hashchange',() => setRoute());
  document.querySelector('.nav-track').addEventListener('click',event => {
    const link = event.target.closest('a[data-route]');
    if (!link || link.dataset.route !== section.key || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.scrollTo({top:0,behavior:'instant'});
  });
  document.addEventListener('spectrum:language',() => {
    headingPending = true;
    renderSkip();
    renderHeading();
    renderFilters();
    renderUpdate();
    if (model) render();
    else if (section.name !== 'radar') void load();
  });
  document.addEventListener('spectrum:account',() => {
    if (node('compose').open) node('compose').close();
    if (['questions','thread','reputation'].includes(section.name)) void load();
  });
  document.addEventListener('spectrum:profile',() => {
    if (section.name === 'questions') void load();
  });
  document.addEventListener('visibilitychange',() => void pollQuestions());
  setInterval(pollQuestions,12000);
  setRoute(true);
  void pollQuestions();
})();
