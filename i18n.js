'use strict';

const english = {
  '登录 / 注册':'Sign in / Register',
  '登录':'Sign in',
  '注册':'Register',
  '账户':'Account',
  '当前账户：{0}':'Signed in as {0}',
  invalid_username:'Use 3–32 letters or numbers, underscores, or hyphens for your username.',
  invalid_password:'Choose a password between 15 and 128 characters.',
  invalid_credentials:'The username or password is incorrect.',
  username_taken:'That username is already taken.',
  auth_throttled:'Too many attempts. Please wait and try again.',
  sign_in_required:'Your session expired. Please sign in again.',
  account_changed:'The active account changed. Please try again.',
  invalid_profile:'Enter a role, tools, a goal, or a field to follow.',
  invalid_note:'Enter a practice note of up to 600 characters.',
  '用户名使用 3–32 个文字、数字、下划线或连字符。':'Use 3–32 letters or numbers, underscores, or hyphens for your username.',
  '请设置 15–128 个字符的密码。':'Choose a password between 15 and 128 characters.',
  '用户名或密码不正确。':'The username or password is incorrect.',
  '这个用户名已被使用。':'That username is already taken.',
  '尝试次数过多，请稍后再试。':'Too many attempts. Please wait and try again.',
  '登录状态已过期，请重新登录。':'Your session expired. Please sign in again.',
  '请填写角色、工具、目标或关注领域。':'Enter a role, tools, a goal, or a field to follow.',
  '请输入最多 600 个字符的实践记录。':'Enter a practice note of up to 600 characters.',
  '画像会保存到当前账号。':'Your profile is saved to this account.',
  '访客画像会保存在当前浏览器。':'Your guest profile is saved in this browser.',
  '记录你的版本、尝试和结果。记录只对当前账号可见。':'Record your versions, experiments, and results. Only this account can see these notes.',
  '记录你的版本、尝试和结果。访客记录保存在当前浏览器。':'Record your versions, experiments, and results. Guest notes are saved in this browser.',
  '已保存到当前账号。':'Saved to this account.',
  '已保存到此浏览器。':'Saved to this browser.',
  '当前浏览器限制存储，记录仅在本页保留。':'Browser storage is unavailable. This note will remain on this page only.',
  '请输入记录内容。':'Enter a practice note.',
  '正在读取记录…':'Loading notes…',
  '已退出登录。':'Signed out.',
  '选择画像失败，请重试。':'Couldn’t change the profile. Please try again.',
  '事件索引':'Events',
  '案例回放':'Case replay',
  '实时更新':'Live updates',
  '技术早报':'Morning brief',
  '技术晚报':'Evening brief',
  'GitHub 星标监控':'GitHub star tracker',
  '发布时间':'Published',
  '采集时间':'Last collected',
  '采样时间':'Sampled',
  '案例日期':'Case date',
  '缺少日期':'Date unavailable',
  '未来日期':'Future date',
  '选中同一条历史事件，切换画像比较影响。':'Select a historical update and switch profiles to compare its impact.',
  '每 {0} 分钟采样一次。24 小时净变化在积累足够历史后显示。':'Samples every {0} min. The 24-hour change appears once enough history is available.',
  '公开论文、项目发布、行业资讯与社交动态。':'Public papers, project releases, industry news, and social updates.',
  '{0} 出刊（马来西亚时间），收录此前 12 小时发布的资讯。':'{0} Malaysia time edition, covering updates published in the previous 12 hours.',
  '{0} 条':'{0} items',
  '{0} 条新资讯':'{0} new items',
  '1 条新资讯':'1 new item',
  '简报暂不可用。':'This brief is temporarily unavailable.',
  '优先提醒':'Priority alert',
  '建议试用':'Worth trying',
  '收入简报':'In the brief',
  '跨领域发现':'Cross-field discovery',
  '按需了解':'Optional reading',
  '华为云 · {0}/100':'Huawei Cloud · {0}/100',
  '标题或摘要与画像中的工具匹配。':'The title or summary matches tools in your profile.',
  '资讯覆盖你关注的领域。':'This update covers a field you follow.',
  '条目包含你希望降低优先级的主题。':'This item covers a topic you chose to deprioritize.',
  '当前未匹配到你关注的工具或领域。':'This update has no direct match with your tools or fields.',
  '查看原文并核对它是否影响当前任务。华为云模型可给出更具体的理由和建议。':'Check the original for impact on your current work. The Huawei Cloud model can offer a more specific assessment.',
  '规则预览':'Rule preview',
  '同步后在这里查看发布详情，也可以切换到案例回放。':'Details appear here after syncing. You can also browse historical cases.',
  '历史案例':'Historical case',
  '该来源提供了标题和原文链接。':'This source provides a title and a link to the original.',
  '打开原文':'Read original',
  '查看官方原文':'Read official source',
  '关于这条信息':'About this source',
  '背后的原理':'How it works',
  '根据官方资料整理的验证步骤，需在自己的环境中执行。':'Verification steps based on official sources. Run them in your own environment.',
  '累计星标':'Total stars',
  '等待采样':'Awaiting sample',
  '较上次采样':'Since last sample',
  '积累中':'Collecting history',
  '24 小时净变化':'24-hour change',
  '比较基线为 {0} MYT':'Comparison baseline: {0} MYT',
  '历史导读':'Historical reading',
  '正在读取官方发布…':'Loading updates…',
  '当前没有可展示的发布记录。':'No matching updates.',
  '等待首次同步':'Awaiting first sync',
  '暂无相关条目':'No matching items',
  '上次成功同步 · {0} MYT':'Last successful sync · {0} MYT',
  '尚无成功同步记录':'No successful sync yet',
  '上次尝试 · {0} MYT':'Last attempt · {0} MYT',
  '错误 · {0}':'Error · {0}',
  '需要认证':'Authentication required',
  '来源不存在':'Source not found',
  '请求过多':'Rate limited',
  '请求超时':'Request timed out',
  'DNS 解析失败':'DNS lookup failed',
  'TLS 连接或证书校验失败':'TLS connection or certificate verification failed',
  '来源拒绝连接':'Source refused the connection',
  '连接中断':'Connection interrupted',
  '来源 XML 格式无效':'Invalid XML response',
  '来源 JSON 格式无效':'Invalid JSON response',
  '来源响应超过大小上限':'Response exceeds the size limit',
  '来源未返回 RSS 或 Atom 订阅':'Response is not an RSS or Atom feed',
  'arXiv API 返回查询错误':'arXiv API returned a query error',
  'arXiv API 返回不完整的分页':'arXiv API returned an incomplete page',
  '网络请求失败':'Network request failed',
  '读取失败':'Read failed',
  '等待首次同步。':'Waiting for the first sync.',
  '{0} / {1} 个仓库已采样':'{0} / {1} repositories sampled',
  '{0} / {1} 个资讯源已同步':'{0} / {1} sources synced',
  ' · {0} 个暂不可用':' · {0} unavailable',
  '正在读取资讯服务…':'Loading the feed…',
  '连接资讯服务后查看画像评估。':'Connect to the feed to see the profile assessment.',
  '同步暂不可用，显示上一次数据。':'Sync unavailable. Showing the last loaded data.',
  '请至少填写角色、工具、目标或选择一个领域。':'Enter a role, tools, a goal, or a field to follow.',
  '华为云已配置 · 可评估当前候选':'Huawei Cloud is configured and ready to assess candidates.',
  '未配置华为云 MaaS 密钥 · 当前使用规则预览':'Showing rule previews. Add a Huawei Cloud MaaS key to use model ranking.',
  '本地文件':'Local file',
  '未配置':'Not configured',
  '已配置':'Configured',
  '已验证':'Verified',
  '已保存配置 · {0}。可用资讯排序验证。':'Saved for this session · {0}. Run news ranking to verify it.',
  '华为云排序已验证 · {0}':'Huawei Cloud ranking verified · {0}',
  '当前会话尚未配置模型。':'No model configured for this session.',
  '当前列表已评估。可切换领域查看新的候选。':'This list has been assessed. Switch fields to find more candidates.',
  '华为云模型正在评估资讯…':'The Huawei Cloud model is assessing the updates…',
  '{0} 已评估当前列表 {1} 条 · 优先提醒 {2} 条':'{0} assessed {1} items in this list · {2} priority alerts',
  ' 未评估条目继续使用规则预览。':' Unassessed items still use rule previews.',
  '请通过本机服务打开页面。':'Open this page through the local server.',
  '本机资讯服务未启动。':'The local service is offline.',
  '本机服务暂时不可用。':'The local service is temporarily unavailable.',
  '请从站点配置的地址访问。':'Open the site at its configured address.',
  '请求必须来自本站页面。':'This request must come from the site.',
  '画像或资讯请求格式无效。':'Invalid profile or feed request.',
  '找不到该功能。':'This feature could not be found.',
  '请在站点页面配置华为云 MaaS API Key。':'Configure a Huawei Cloud MaaS API key on the site.',
  '资讯选择无效。':'Invalid selection.',
  '目前没有可用于排序的已同步资讯。':'There are no synced items to rank.',
  '刚请求过排序，请稍等几秒再试。':'Ranking was requested recently. Please wait a few seconds.',
  '请输入有效格式的华为云 MaaS API Key。':'Enter a Huawei Cloud MaaS key in a valid format.',
  '请选择华为云 MaaS 服务所在地区。':'Choose the region of your Huawei Cloud MaaS service.',
  '请输入华为云 MaaS 控制台里的模型 ID。':'Enter the model ID from the Huawei Cloud MaaS console.',
  '华为云拒绝了请求，请核对模型 ID 和模型参数。':'Huawei Cloud rejected the request. Check the model ID and its parameters.',
  '华为云未接受 API Key，请核对密钥及所属地区。':'Huawei Cloud rejected the API key. Check the key and its region.',
  '华为云拒绝访问，请核对模型服务开通状态及密钥权限。':'Huawei Cloud denied access. Check that the model service is enabled and the key has access.',
  '华为云未找到对应模型，请核对地区和模型 ID。':'Huawei Cloud could not find the model. Check the region and model ID.',
  '华为云额度不足或达到调用频率限制，请稍后重试或查看控制台。':'The Huawei Cloud quota or rate limit was reached. Try again later or check the console.',
  '连接华为云 MaaS 超时或暂时不可达。':'The Huawei Cloud MaaS connection timed out or is unavailable.',
  '华为云模型返回的数据格式无法读取。':'The Huawei Cloud model returned an unreadable response.',
  '华为云模型的优先级结果未通过格式校验。':'The Huawei Cloud model returned ranking data in an invalid format.',
  '华为云 MaaS 暂时无法处理请求，请稍后再试。':'Huawei Cloud MaaS could not process the request. Try again later.',
  '读取失败':'Could not load',
  '访问受限':'Access limited',
  '模型与框架':'Models and frameworks',
  '智能体与软件开发':'Agents and software',
  '推理与算力':'Inference and compute',
  '3D・Blender・渲染':'3D, Blender, and rendering',
  'AI 量化与金融':'Quant AI and finance',
  '机器人':'Robotics',
  '医疗与生命科学':'Health and life sciences',
  '视觉与多模态':'Vision and multimodal',
  '项目发布':'Project release',
  '期刊论文':'Journal paper',
  '预印本':'Preprint',
  '会议论文':'Conference paper',
  '官方公告':'Official announcement',
  '资讯与分析':'News and analysis',
  '社交动态':'Social update',
  'GitHub 星标':'GitHub stars',
  '项目维护者发布的版本记录，兼容性与迁移要求以原文为准。':'Release notes from project maintainers. Check the original for compatibility and migration requirements.',
  '来自期刊或 Crossref 的期刊文章元数据，具体文章类型、方法与证据请查看原文。':'Journal metadata from the journal itself or Crossref. Read the original for article type, methods, and evidence.',
  '预印本或预印本索引。发表与评审状态应在原文中核对。':'A preprint or preprint index entry. Check the original for publication and peer-review status.',
  '来自会议论文集，发表会场、评审与实验范围请查看原文。':'From conference proceedings. Check the original for venue, review, and experiment details.',
  '团队或公司公开发布的说明。性能与适用范围以原文和独立验证为准。':'A public statement by the team or company. Check the original claims and independent verification.',
  '编辑或作者筛选的二手资讯，建议沿关联链接核对研究、代码或官方公告。':'Curated secondary coverage. Follow linked research, code, or official announcements to verify claims.',
  '公开社交动态，可能包含观点或简短转述。涉及技术结论时先核对原始材料。':'A public social update may express an opinion or paraphrase a source. Verify technical claims against the original material.',
  '仓库公开星标的时间采样。净变化衡量关注量变化，更新频率由 GitHub API 额度决定。':'Samples of public repository stars over time. The net change shows changes in attention. GitHub API limits determine the sampling interval.',
  'TensorFlow · Transformers 4.x · 升级评估':'TensorFlow · Transformers 4.x · Upgrade assessment',
  'PyTorch · torch.compile · 训练入门':'PyTorch · torch.compile · Learning to train models',
  'vLLM · 模型服务 · 推理性能':'vLLM · Model serving · Inference performance',
  'v1 迁移指南':'v1 migration guide',
  'arXiv AI・机器学习・语言':'arXiv AI, ML, and language',
  'arXiv 视觉・图形学':'arXiv vision and graphics',
  'arXiv 量化金融':'arXiv quantitative finance',
  'arXiv 量化机器学习检索':'arXiv quant ML search',
  'arXiv Blender・ComfyUI 检索':'arXiv Blender and ComfyUI search',
  'arXiv 机器人':'arXiv robotics',
  'arXiv 定量生物与医学':'arXiv quantitative biology and medicine',
  'PMLR 会议论文集':'PMLR proceedings',
  'Blender 官方开发博客':'Blender developer blog',
  'Hugging Face 讨论':'Hugging Face discussion',
  '仓库星标列表':'Repository stargazers',
  'GitHub 仓库收藏量采样。':'A sample of this GitHub repository’s star count.',
  '已建立首个星标快照，新增历史采样后计算净变化。':'The first star snapshot is available. Net change appears after repeat sampling.',
};

const accountErrors = {
  invalid_username:'用户名使用 3–32 个文字、数字、下划线或连字符。',
  invalid_password:'请设置 15–128 个字符的密码。',
  invalid_credentials:'用户名或密码不正确。',
  username_taken:'这个用户名已被使用。',
  auth_throttled:'尝试次数过多，请稍后再试。',
  sign_in_required:'登录状态已过期，请重新登录。',
  account_changed:'当前账号已切换，请重试。',
  invalid_profile:'请填写角色、工具、目标或关注领域。',
  invalid_note:'请输入最多 600 个字符的实践记录。'
};

const languageKey = 'spectrum-v1:language';
let language = 'zh-CN';
try {
  if (localStorage.getItem(languageKey) === 'en') language = 'en';
} catch { /* storage is optional */ }

const sourceCopy = new WeakMap();
const translatedAttributes = {
  'data-en':'textContent', 'data-en-aria':'aria-label', 'data-en-placeholder':'placeholder', 'data-en-content':'content', 'data-en-title':'title'
};

function t(key, ...args) {
  const dictionary = language === 'en' ? english : accountErrors;
  const text = Object.hasOwn(dictionary,key) ? dictionary[key] : (key ?? '');
  return args.length ? text.replace(/\{(\d+)\}/g, (match, index) => args[index] ?? match) : text;
}

function localizeTree(root) {
  for (const [marker,attribute] of Object.entries(translatedAttributes)) {
    for (const element of root.querySelectorAll('[' + marker + ']')) {
      let original = sourceCopy.get(element);
      if (!original) { original={}; sourceCopy.set(element,original); }
      const isText = attribute === 'textContent';
      original[marker] ??= isText ? element.textContent : element.getAttribute(attribute);
      const value = language === 'en' ? element.getAttribute(marker) : original[marker];
      if (isText) element.textContent = value;
      else if (value != null) element.setAttribute(attribute,value);
    }
  }
}

function applyLanguage() {
  document.documentElement.lang = language;
  document.title = language === 'en' ? 'Spectrum · AI Tech Radar' : '频谱 · AI 技术雷达';
  localizeTree(document);
  const toggle = document.getElementById('language-toggle');
  toggle.textContent = language === 'en' ? '中文' : 'EN';
  toggle.lang = language === 'en' ? 'zh-CN' : 'en';
  toggle.setAttribute('aria-label', language === 'en' ? '切换到简体中文' : 'Switch to English');
}

applyLanguage();
