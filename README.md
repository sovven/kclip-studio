# KCLIP Studio

韩流短视频 → 小红书双语字幕内容工作台。苹果风格，支持浅色和深色。

- **发现**：按栏目找韩国短视频（今日热点 / 韩网话题 / 综艺名场面 / 爱豆有梗 / 访谈金句 / 生活共鸣 / 热播韩剧），栏目可以自己增删（填搜索词或频道链接）。后端会拿栏目的搜索词自动去找「专门做有台词短视频」的频道（剪辑号、综艺切片），舞蹈、MV、挑战和没有韩语台词的一律过滤，体育和时政也不要。按「值得做」排序，可标记不感兴趣、隐藏已做。
- **贴链接直接做**：把视频链接粘贴进搜索框，直接打开制作面板。
- **AI 精选**：从所有候选里挑 8 条，写好中文标题、内容简介和推荐理由。
- **一键制作**：交给 Agent，调用 [xhs-bilingual-clip](https://github.com/sovven/xhs-bilingual-clip) skill 产出成片、3:4 封面（4 种样式，可自选高亮色）、小红书文案和剪映分层素材。
- **模板**：输入单词一键出「韩语快问快答」视频；分轨剪辑器可改文字、配图、配音和背景色，导出后进作品库。
- **制作 / 作品库**：拖动排序批量制作，查看流水线进度，可停止、重试、删除；页内播放成片、对文案；一键把成片、封面、文案打成 zip，下载或复制到系统剪贴板（Windows）。

需求文档见 [docs/PRD.md](docs/PRD.md)。

## 安装和运行

需要 [Node.js 22+](https://nodejs.org) 和 git。Windows、macOS、Linux 都可以（「复制 zip 到剪贴板」只有 Windows 有）。

```bash
git clone https://github.com/sovven/kclip-studio.git
cd kclip-studio
npm install
npm run setup    # 下载出片模板、装它的依赖，并列出还缺什么
npm run setup:ytdlp # 可选：在项目 vendor/ 内安装完整官方 yt-dlp（需 Python）
npm start        # 构建页面并启动 → http://localhost:5291
```

打开页面后点左下角 **环境**：每一项缺什么、用哪条命令装、装好后路径填哪里，都写在那里，装完点「重新检查」。不用改代码，也不用把工具装到固定位置。

| 想用的功能 | 需要 |
| --- | --- |
| 发现（找视频、搜索、贴链接） | yt-dlp |
| AI 精选 | 上一行 + Claude Code CLI 或 Codex CLI（登录账号，或在左下角「…」里添加自己的 API 地址和 Key） |
| 制作双语字幕视频 | 以上 + ffmpeg、whisper.cpp 和一个 ggml 模型、出片模板 xhs-bilingual-clip、Noto Sans KR/SC 字体 |
| 模板（韩语快问快答） | AI + ffmpeg |

YouTube 链接会统一成普通 `watch?v=` 形式；403/429 会给出相应提示，不反复自动重试，也不需要上传账号 Cookie。使用 `npm run setup:ytdlp` 可更新官方工具及 EJS 依赖。若网站仍拒绝访问，只使用你有权使用的素材。

说明：

- 所有数据（作品、缓存、API Key、设置）都在本机的 `jobs/` 文件夹，不上传，也不进 git。
- 服务只监听本机（127.0.0.1）。它能让 AI 在你的电脑上执行命令，不要把它暴露到公网；确实要给局域网里别的设备用，自己设环境变量 `HOST=0.0.0.0`。
- 路径也可以用环境变量指定：`KCLIP_YTDLP`、`KCLIP_WHISPER`、`KCLIP_WHISPER_MODEL`、`KCLIP_SKILL`、`KCLIP_FONTS`；端口用 `PORT`。
- 制作一条视频要让 AI 跑 10–20 分钟，消耗的是你自己账号的额度。Claude Code 和 Codex 两条线路都能整条出片、按意见修改，在左下角切换。
- Codex 线路全程在沙盒里运行：只能改这条作品自己的文件夹，文字类任务只读。需要启动其他程序的步骤（下载原片、Remotion 渲染、出封面、打包剪映素材等）由工作台按固定白名单代跑（`/api/helper`，凭一次性口令，只认当前正在制作的那条）。
- 临时文件放在作品文件夹的 `work/tmp`，做完自动删除；Codex 运行不保存对话记录。
- 会进化：你每次提修改意见、对话里同意方案、亲手改文案，它都会自己判断值不值得记住（以后别的视频也会遇到的才记，只针对这一条的一次性修改跳过，意思相近或矛盾的合并、以新的为准），记进 `jobs/lessons.json` 的经验本。之后 Claude 和 Codex 做视频、改视频、检查文案都会遵守。「制作」页「刚做好」下面的「最近学到」列出它学到的规则，可展开看全部；侧栏「更新」里能改、删、置顶。
- 交付前自检：出片和改画面/封面时 AI 必须亲眼看封面和几帧，孤字换行、超出安全区、压字、韩中对不上这类问题自己发现自己改。
- 修改是否成功会核对文件真的更新了（比如要重渲染的就看成片有没有重新生成），没改成会明确提示，不会报"做好了"。
- 成片做好后：小问题在「修改意见」框里写（勾选只作参考，以文字为准）；大改点「修改意见」右上角的「AI 对话修改」，对话面板从右边展开，像聊天一样说，AI 先说理解和打算，你点「同意」才动手；关掉成片后对话停靠在页面右侧，修改结果也会发回对话里。文案可以直接点铅笔改，或用「AI 检查」挑错。

前端：Vite + React + shadcn/ui（radix-nova）+ Lucide + Motion + react-resizable-panels + dnd-kit + Zustand。

### 公开视频下载：优先官方工具，可选授权备用渠道

普通视频、Shorts 和短链接会统一成 watch URL。优先使用本机最新的官方 yt-dlp（`npm run setup:ytdlp`，含 EJS），不把浏览器登录信息交给第三方。视频源的 HTTP 403/429、网络状态或平台变化都可能导致下载失败；不能保证任何渠道永久可用。遇到明确的登录、私有、DRM 或验证限制会停止。

如果已经获得 Cobalt 实例运营者的 API 使用许可、或者有自托管 Cobalt，可以在**启动服务前**按顺序配置最多五个备用端点。未设置时，不访问任何第三方下载 API。Linux/macOS 示例（地址仅示意，不是现成服务）：

```bash
export KCLIP_MEDIA_PROVIDERS='[{"type":"cobalt","label":"自托管 A","url":"http://127.0.0.1:9000/","authorized":true},{"type":"cobalt","label":"已授权 B","url":"https://my-approved-server.example/","authorized":true,"apiKeyEnv":"KCLIP_PROVIDER_B_KEY"}]'
# 如果已授权实例需要 API Key，从本机安全环境变量 KCLIP_PROVIDER_B_KEY 注入；不要放进仓库或发给别人。
npm start
```

PowerShell 可将同一段 JSON 赋值给 `$env:KCLIP_MEDIA_PROVIDERS`。已授权备用实例需支持官方 Cobalt API 的同源 tunnel 模式（MP4、含视频和声音），不支持跨源返回地址、登录代理、验证码或 URL 重定向。只向显式配置的实例提交规范化的公开视频链接，不发送用户账号 cookie。每个渠道最多尝试一次、设超时、限制 512 MB，并由 ffprobe 验证原片；成功后仍使用原来的封面、颜色、字幕和文案选项继续自动制作。

社区网页正常使用和 API 集成是两回事：未经运营者许可不得把托管 API 加入此自动流程，参见 [Cobalt 官方 API 文档](https://github.com/imputnet/cobalt/blob/main/docs/api.md)。如果所有自动渠道都失败，可在正常浏览器页面中获得自己有权使用的视频，再在失败任务点击「导入原片」选择 MP4；验证后工作台保留任务配置、自动续跑，无须创建新任务。此方式不依赖某个社区下载站。工作台默认只监听 localhost；它具备本机 Agent 执行能力，**不要直接对公网开放**。远程使用请通过经授权的本机设备或受控私有连接，不应把工作台公开部署。

普通网页备用渠道记录（仅供人工/获授权的浏览器协助，**不是内置 API，也不保证未来可用**）：

- [cobalt.canine.tools](https://cobalt.canine.tools/)：2026-12-30 通过正常网页操作成功保存此次测试用的 1080p 原片。
- [cobalt.cloudwaddie.com](https://cobalt.cloudwaddie.com/)：2026-12-30 通过正常网页成功下载同一 1080p MP4；ffprobe 验证画面、声音和时长，且 SHA-256 与第一渠道完全相同。
- [cobalt.meowing.de](https://cobalt.meowing.de/)：2026-12-30 [cobalt.directory](https://cobalt.directory/) 检查显示支持 YouTube/Shorts；本次云浏览器访问返回 403，未取得原片，不作为已验证成功渠道。
- [cobalt.3kh0.net](https://cobalt.3kh0.net/)：同一目录中的备选；本次网页可打开，但等待站点的人机验证，未验证实际视频下载。

网页如果要求登录或出现 CAPTCHA，应按网站正常流程处理；不要让下载器收集用户浏览器 Cookie 或绕过验证。
