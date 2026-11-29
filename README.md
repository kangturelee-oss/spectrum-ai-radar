# Spectrum · AI Technology Radar

Spectrum tracks AI research, product releases, and GitHub star trends. It ranks updates against a reader’s interests, shows why each item matters, and gives readers a place to discuss findings or ask for help.

频谱追踪 AI 论文、产品更新和 GitHub 星标趋势，根据读者自行配置的画像排序，并提供早晚报、资讯归档、圈子和问答。网页支持中英文切换和明暗主题。

[Live demo on Huawei Cloud ECS / 华为云 ECS 在线演示](https://190.92.237.231/index.html#radar)

[中文用户指南](docs/user-guide.md#中文) · [English user guide](docs/user-guide.md#english)

## Run locally / 本地运行

Python 3.11+ and a browser. Run from the checkout root.

```sh
python3 scripts/install_gsap.py
python3 -B backend/server.py --no-collection --db .local/radar.sqlite
```

Open [historical cases / 历史案例](http://127.0.0.1:8765/index.html?mode=cases#radar) to explore the bundled examples. The local SQLite database starts empty. To populate the live feed, stop the preview and run the command again without `--no-collection`. Live collection needs access to the upstream sources. An optional `GITHUB_TOKEN` environment variable raises the GitHub API allowance for star tracking.

默认使用画像规则排序。可在页面的华为云设置中填入自己的 ModelArts MaaS 凭据，按会话启用模型重排。应用将密钥保存在后端会话内存中。模型调用取决于账号、区域、模型和网络的实际可用情况。

## Architecture / 架构

| Component | Role |
| --- | --- |
| HTML, CSS, JavaScript | Radar, briefings, archive search, profile, account and community views |
| Python API | Feed collection, briefing windows, profile-based ranking, optional MaaS ranking, accounts and community |
| SQLite | Collected items, source health, star history, accounts and posts |
| Huawei Cloud ECS | Hosts the app and its background jobs behind a Caddy HTTPS reverse proxy |

See the [Huawei Cloud ECS deployment and recovery guide](deploy/ecs/README.md).

## License / 许可

Spectrum source is available under the [MIT License](LICENSE). Inter is distributed under its [SIL Open Font License](vendor/inter/OFL.txt). The bundled [Taste Skill stylesheet](https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/assets/motion/motion.css) retains its [upstream MIT notice](vendor/taste/LICENSE.txt). The asset installer fetches GSAP 3.15.1 and its plugins under the separate [GSAP Standard License](https://gsap.com/standard-license/). Content retrieved from external sources is governed by its respective source terms.
