'use strict';

const radarDomains = {
  models: '模型与框架', agents: '智能体与软件开发', infra: '推理与算力',
  graphics: '3D・Blender・渲染', quant: 'AI 量化与金融', robotics: '机器人',
  health: '医疗与生命科学', vision: '视觉与多模态'
};
const radarKinds = {
  release: '项目发布', journal: '期刊论文', preprint: '预印本',
  proceedings: '会议论文', official: '官方公告', analysis: '资讯与分析',
  social: '社交动态', github: 'GitHub 星标'
};
const kindNotes = {
  release: '项目维护者发布的版本记录，兼容性与迁移要求以原文为准。',
  journal: '来自期刊或 Crossref 的期刊文章元数据，具体文章类型、方法与证据请查看原文。',
  preprint: '预印本或预印本索引。发表与评审状态应在原文中核对。',
  proceedings: '来自会议论文集，发表会场、评审与实验范围请查看原文。',
  official: '团队或公司公开发布的说明。性能与适用范围以原文和独立验证为准。',
  analysis: '编辑或作者筛选的二手资讯，建议沿关联链接核对研究、代码或官方公告。',
  social: '公开社交动态，可能包含观点或简短转述。涉及技术结论时先核对原始材料。',
  github: '仓库公开星标的时间采样。净变化衡量关注量变化，更新频率由 GitHub API 额度决定。'
};
function showSpectrumDialog(dialog, trigger) {
  if (trigger instanceof HTMLElement) {
    const rect = trigger.getBoundingClientRect();
    const x = Math.max(-.5,Math.min(.5,(rect.left + rect.width / 2) / innerWidth - .5));
    const y = Math.max(-.5,Math.min(.5,(rect.top + rect.height / 2) / innerHeight - .5));
    dialog.style.setProperty('--dialog-origin',`${50 + 80 * x}% ${50 + 80 * y}%`);
    dialog.style.setProperty('--dialog-x',`${Math.round(x * 26)}px`);
    dialog.style.setProperty('--dialog-y',`${Math.round(y * 26)}px`);
  }
  dialog.showModal();
}

async function radarApi(path, options, signal) {
  if (!/^https?:$/.test(location.protocol)) throw new Error('请通过本机服务打开页面。');
  const timeout = AbortSignal.timeout(path === 'rank' ? 58000 : 11000);
  const response = await fetch('/api/' + path, {
    ...(options === undefined ? {} : {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(options)
    }),
    signal: signal ? AbortSignal.any([signal,timeout]) : timeout
  });
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('本机资讯服务未启动。');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.code || result.error || '本机服务暂时不可用。');
    error.code = result.code;
    error.status = response.status;
    throw error;
  }
  return result;
}
