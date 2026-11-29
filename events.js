const profiles = {
  tf: {stack: 'TensorFlow · Transformers 4.x · 升级评估', follows: ['Transformers']},
  pt: {stack: 'PyTorch · torch.compile · 训练入门', follows: ['PyTorch', 'Transformers']},
  ops: {stack: 'vLLM · 模型服务 · 推理性能', follows: ['vLLM', 'PyTorch']}
};

const cases = [
  {
    id:'transformers-v5', project:'Transformers', date:'2025-12-01', domains:['models'],
    title:'Transformers v5 收束模型后端',
    summary:'Hugging Face 在 v5 首个候选版公告中宣布，Transformers 将逐步结束对 TensorFlow 和 Flax 后端的支持，集中维护 PyTorch 模型实现。',
    url:'https://huggingface.co/blog/transformers-v5',
    principle:'同一个模型可以用不同计算框架实现。即使权重和分词器相同，项目调用的模型类也可能绑定某个后端。判断一次升级会影响谁，要看代码实际走哪条加载路径。',
    steps:['在当前环境记录 Transformers 版本、模型名称和一组固定测试输入。','在项目依赖和导入语句中查找 TFAutoModel、TF… 模型类或 Flax… 模型类，列出受影响的调用点。','在独立环境验证目标后端，比较同一输入的输出和延迟，再决定迁移范围。'],
    impacts:{
      tf:['优先提醒','你维护的项目使用 TensorFlow 和 Transformers 4.x，正在评估跨主版本升级。现有加载路径可能需要改写。','先清点 TF 模型类，保存当前环境的基准结果，再安排迁移验证。'],
      pt:['收入简报','你的学习环境已使用 PyTorch。公告中的后端支持变化对当前练习影响较小。','继续现有练习。使用旧教程时，核对它示范的模型类是否属于 PyTorch。'],
      ops:['按需了解','你主要通过 vLLM 提供推理。影响取决于模型转换、分词或预处理脚本是否单独依赖 Transformers。','检查服务镜像里的依赖锁和启动脚本，优先验证自定义模型。']
    }
  },
  {
    id:'torch-29', project:'PyTorch', date:'2025-10-15', domains:['models','infra'],
    title:'PyTorch 2.9 允许控制编译中断',
    summary:'PyTorch 2.9 增加了对 torch.compile 图中断行为的控制，开发者可以让指定范围内的中断报错，也可以允许程序继续执行。',
    url:'https://pytorch.org/blog/pytorch-2-9/',
    principle:'编译器把可以一起优化的操作组成计算图。遇到无法捕获的 Python 操作时，程序可能退回普通执行，再从后面继续编译。把意外中断显式暴露出来，更容易定位性能问题。',
    steps:['挑选一段已经能正确运行的 torch.compile 代码，记录 PyTorch 版本和输入。','按官方示例在目标范围配置 error_on_graph_break，记录首先触发中断的位置。','对照修改前后的输出，并在相同输入、预热次数下比较耗时。'],
    impacts:{
      tf:['跨领域发现','你的主要后端是 TensorFlow。这条消息提供了理解其他框架如何诊断图编译问题的例子。','阅读图中断原理，将它与自己遇到过的编译问题做对照。'],
      pt:['建议试用','你正在学习 torch.compile，可以把一次难以察觉的图中断变成直接可见的错误。','选一个短训练步骤，在测试环境观察打开检查前后的变化。'],
      ops:['收入简报','如果推理服务开启了 torch.compile，定位意外的回退有助于解释延迟波动。','先核对服务是否启用了编译，再在压测副本上验证。']
    }
  },
  {
    id:'vllm-v1', project:'vLLM', date:'2025-01-27', domains:['infra'],
    title:'vLLM V1 重新设计推理引擎',
    summary:'vLLM 团队在 V1 Alpha 公告中公开新引擎设计，涉及调度器、输入准备与前缀缓存。这条回放保留当时的 Alpha 发布状态。',
    url:'https://vllm.ai/blog/2025-01-27-v1-alpha-release',
    principle:'当多个请求共享相同提示前缀时，引擎可以复用先前计算得到的缓存。真实收益取决于提示重复程度、硬件和负载结构。',
    steps:['选择相同模型、硬件和固定请求集，并注明引擎与驱动版本。','分别构造前缀高度重复和几乎不重复的输入批次。','对比首个词元延迟、吞吐量及峰值显存，分别报告两类负载。'],
    impacts:{
      tf:['按需了解','你当前在做训练框架升级，推理引擎架构属于相邻领域。','可以晚些阅读前缀缓存原理。'],
      pt:['跨领域发现','你主要关注训练，这条更新解释模型上线后如何减少重复计算。','对比两条共享前缀的提示，理解可以复用哪部分计算。'],
      ops:['建议试用','你的关注点是 vLLM 服务的延迟与吞吐。新引擎的调度和缓存都值得在真实负载上测量。','保存当前服务基线，用相同请求集对比两个引擎配置。']
    }
  },
  {
    id:'langgraph-v1', project:'LangGraph', date:'v1 迁移指南', domains:['agents'],
    title:'LangGraph 更新智能体创建入口',
    summary:'LangGraph v1 将 create_react_agent 标记为弃用，官方迁移指南推荐使用 LangChain 的 create_agent，同时说明大部分已有代码保持兼容。',
    url:'https://docs.langchain.com/oss/python/migrate/langgraph-v1',
    principle:'智能体的创建入口封装了模型调用、工具和状态传递。接口迁移时，使用相同输入及工具响应对比执行轨迹，可以发现行为差异。',
    steps:['搜索项目中 create_react_agent 的使用位置。','参考迁移指南，用 create_agent 重写一个最小示例并检查参数映射。','用固定工具响应回放相同任务，核对消息顺序、工具调用与最终状态。'],
    impacts:{
      tf:['跨领域发现','你主要维护模型后端，可以借这个迁移例子了解上层应用如何封装调用流程。','先看一组新旧入口对照。'],
      pt:['跨领域发现','你关注训练，这条指南展示了模型输出如何在应用里触发工具调用。','跟着指南追踪一个工具响应如何返回给模型。'],
      ops:['跨领域发现','你维护推理服务。了解客户端如何编排请求，有助于解释服务端看到的多轮调用。','用一次完整的工具调用轨迹对照服务日志。']
    }
  }
];
