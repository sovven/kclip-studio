# 手机网页版 v1.1.0：一键获取原片

## 更新记录
- v1.1.0：原片一键下载与制作、多授权线路自动切换、取消、错误提示、原片导入备援；保留本机视频制作、封面和色彩设置。

- 前提：你有权下载、处理该视频；提前设置现有 AI / 听写线路。
- 「设置」→「原片自动下载（授权 API）」：按优先级添加最多五条自己托管或运营者明确授权集成的 Cobalt API（支持本站 CORS，例如 Origin: https://sovven.github.io）。这里填写 API 端点，不是普通网页。运营者许可规则见 [Cobalt 官方 API 文档](https://github.com/imputnet/cobalt/blob/main/docs/api.md)。未配置任何第三方 API 是默认状态。
- 页面只保存地址和授权确认；专用 API Key 可选，仅在当前页面内存中使用，刷新后消失。不要使用登录账号、密码或 Cookie。API 必须返回同源 HTTPS tunnel，视频不超过 100 MiB、180 秒，浏览器必须能解码视频和音频。API Key 不会发送到视频下载地址。
- 「制作」→「新建」：贴 YouTube/Shorts 链接、选封面和色彩→「一键下载并制作」。下载进入现有队列。一个线路失败时，顺序尝试其他授权线路，明确的私密/登录/地区/DRM/验证码限制会停止。停止按钮取消网络请求。
- 如果没有可用 API，可以用授权的原片文件，或访问普通第三方网页自行下载，再选文件；普通网页链接不等于自动 API，也不保证可用。2026-12-30 实测同一原片通过 Canine 和 Cloudwaddie 网页完整下载，SHA-256 一致；Meowing 网页本次 403；3kh0 尚未实测成功。已有原片后可直接继续制作。
- GitHub Pages 是静态网站，不提供后台任务服务器。手机浏览器可能暂停后台任务，导出成片时必须保持页面可见、屏幕亮着；iOS 若要求解锁声音，仍需一次点击。此限制由手机系统决定。
- 测试：Node 22+ 运行 `npm run test:download`（模拟 API、失败切换、访问限制、取消、不发送凭据到视频地址）和 `npm run build`。模拟测试不是实际授权 API 联通测试。

## v1.7.0 — 双平台自动下载
YouTube / Shorts、Instagram Reel、公开单视频帖子以及不含查询密钥的 HTTPS MP4 直链。可配置 **8 条**独立授权 Cobalt API，顺序自动切换；点击「检查线路」仅检查 API 可达、声明支持的平台，不代表真实下载成功。授权直链直接读取，不发给第三方 API；多素材帖子不自动猜测选项，可自行选择后导入。保留原有本地 MP4/MOV 导入。普通网页仅为手动备用，不集成未获许可 API。官方支持列表与授权限制见 https://github.com/imputnet/cobalt/blob/main/api/README.md 和 https://github.com/imputnet/cobalt/blob/main/docs/api.md 。未经真实授权线路的验证，不承诺远程下载成功。
