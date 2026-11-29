# Spectrum 用户指南和 User Guide

[中文](#中文) · [English](#english)

## 中文

[打开 Spectrum 在线演示](https://190.92.237.231/index.html#radar)。右上角的 **EN** 切换语言，日间 / 夜间按钮切换主题。浏览雷达、资讯和讨论无需登录。创建圈子、发帖、回复和评分时需要登录。

### 用同一条资讯对比画像

1. 在 **技术雷达** 选择 **案例回放**，打开 **Transformers v5 收束模型后端**。
2. 在顶部 **我的技术画像** 选 **TensorFlow 项目维护者**。详情的 **对我的影响** 会显示 **优先提醒**，并给出兼容性检查的行动建议。
3. 保持同一条案例打开，换成 **PyTorch 学习者**。标签会变成 **收入简报**，行动建议也会随之改变。这组预设案例可以直接体验。
4. 点画像旁的 **编辑**，填写自己的角色、工具与版本、正在做的任务，以及希望降权的主题，再勾选关注领域。例如填入 `Blender 4.5、ComfyUI`，关注 3D 相关资讯。点击 **保存并使用画像**，再切到 **实时更新** 查看条目的 **对我的影响**。**规则预览** 会给出工具匹配、领域匹配等判断理由。

打开条目后，可用原文链接核对出处，展开 **操作清单** 查看验证步骤，或在 **实践记录** 下点击 **保存记录**。访客的自定义画像和实践记录保存在当前浏览器。要将后续保存的内容绑定到账号，请先从 **登录 / 注册** 创建账号或登录。注册时，用户名须为 3–32 个文字、数字、下划线或连字符，密码至少 15 个字符。

### 看早晚报或搜索资讯

- 在 **技术雷达** 打开 **技术早报** 或 **技术晚报**。以页面显示的马来西亚时间为准，每期统计出刊前 12 小时发布的资讯。详情里的 **发布时间** 和 **采集时间** 含义各异，采集时间表示平台最近一次抓取该记录的时间。日期缺失或晚于当前时间的条目不计入当期，**历史导读** 也单独显示。
- 找往期资讯时，打开顶部的 **全部资讯**。输入标题、摘要关键词或来源名称，例如 `Blender`，点击 **搜索**，再按领域、类型或来源筛选。这里显示近三个月**已收录**的条目。无结果时可清空筛选再试。
- 在 **实时更新** 展开 **查看资料源与同步状态**，查看上次成功同步时间。某个来源失败时会显示具体错误和最近尝试时间。进入 **星标监控** 可看 GitHub 仓库的星标采样，积累足够记录后会显示 24 小时净变化。

### 配置自己的华为云排序

1. 点顶部 **华为云 API**，填入自己的 ModelArts MaaS API Key、服务地区和控制台「API 调用」中的模型 ID。密钥和模型服务须属于同一区域。
2. 点击 **保存到当前会话**，到 **实时更新** 选择一组有资讯的筛选结果，点击 **华为云排序**。保存后，首次成功评估才会显示 **华为云排序已验证**。尚未评估的条目保留规则预览。
3. 如需浏览时自动评估新增候选，编辑自定义画像并勾选 **浏览时自动用华为云评估新增候选**。要移除配置，回到 **华为云 API** 点击 **清除会话密钥**。

密钥保存在当前会话的服务端内存中。排序会向华为云发送技术画像和候选资讯，并使用你的 API 额度。遇到调用错误时，先核对所选地区、模型 ID 和密钥权限。

### 使用圈子和互助问答

- 打开 **话题圈子**，搜索圈子名称、帖子或回复。登录后可点击 **创建圈子**，填写圈子名称和讨论范围。进入圈子后点击 **发布圈子帖**，填写标题和正文，再点击 **发布**。
- 遇到实际问题时，打开 **互助问答** → **发帖求助**。填写标题、问题领域和正文，写清目标、工具版本、报错和已尝试的方法。点击 **发布** 后可在问答区搜到帖子。点开已有问题，选择 **写回复** 回答。
- 给其他成员的回答点 **0–5** 分。同一人对同一条回答可留一个评价，也可修改。回答所得经验为平均分乘以 10 后向下取整，每累计 100 XP 升一级。在 **用户等级** 查看自己的等级和经验。

## English

[Open the Spectrum demo](https://190.92.237.231/index.html#radar). Select **EN** in the top bar if the page opens in Chinese. Use the day or night control to switch themes. Anyone can browse updates and discussions. Sign in to create circles, post, reply, or rate an answer.

### Compare the same update across profiles

1. In **Radar**, open **Cases** and select **Transformers v5 narrows backend support**.
2. Under **My technical profile**, select **TensorFlow maintainer**. **What it means for me** shows **Priority alert** and recommends checking compatibility.
3. Keep the same update open and switch to **PyTorch learner**. The label changes to **In the brief** and the suggested action changes with it. This walkthrough uses the built-in historical examples.
4. Select **Edit** beside the profile. Enter your role, tools and versions, current work, and topics to deprioritize, then pick fields to follow. For example, enter `Blender 4.5, ComfyUI` and follow 3D topics. Select **Save and use profile**, then open **Live** to see how your interests affect the updates. A **Rule preview** explains whether an item matched your tools or fields.

Use the source link to check an update, **Checklist** for steps to try, and **Practice notes** to save what you learned. A guest profile and notes are stored in that browser. Register or sign in before saving new notes or a custom profile to your account. Registration takes a 3–32 character username using letters, numbers, underscores, or hyphens and a password of at least 15 characters.

### Read briefings and search the archive

- In **Radar**, open **Morning** or **Evening**. Each edition covers updates published in the 12 hours before its displayed Malaysia-time cutoff. **Published** shows the source date and **Last collected** shows when Spectrum last retrieved the item. Undated and future-dated items are excluded from the edition. **Historical reading** appears separately from the new-item count.
- Open **All news** to search three months of indexed updates by title, summary, or source. Try `Blender`, select **Search**, and narrow by field, type, or source. Clear the filters if your search returns no matches.
- In **Live**, expand **Sources and sync status** to see the last successful sync. A failed source also shows its error and last attempt. Open **Stars** to look at GitHub star samples. The 24-hour change appears once enough history is available.

### Use your own Huawei Cloud key

1. Open **Huawei Cloud API** and enter your ModelArts MaaS API key, service region, and the model ID shown under **API Calling** in the MaaS console. Use a key and model service from the same region.
2. Select **Save for this session**. In **Live**, use a filter with available updates and select **Rank with Huawei Cloud**. **Huawei Cloud ranking verified** appears after a successful assessment. Items the model has yet to assess still show rule previews.
3. To evaluate new candidates while browsing, enable **Have Huawei Cloud assess new items while I browse** in your custom profile. Use **Clear session key** under **Huawei Cloud API** to remove the key.

The server holds the key in memory for the current session. Ranking sends your technical profile and candidate update details to Huawei Cloud and uses your API quota. If a call fails, check the region, model ID, and key permissions.

### Post in circles and answer questions

- Open **Circles** to search circles, posts, or replies. Sign in to **Create a circle** with a name and description, or open an existing circle. Select **Write a post**, enter a title and body, and select **Publish**.
- Open **Q&A** and select **Ask for help**. Add a title and field, then describe your goal, tool versions, error, and what you have already tried. After publishing, your question is searchable in Q&A. To answer someone else, open their question and select **Reply**.
- Rate another member’s answer from **0 to 5**. You can change your rating on an answer. The answer earns its average score multiplied by 10, rounded down. Every 100 XP increases the level by one. Open **Levels** to see your progress.
