# 教务助手（Android 第三方客户端）

面向学校教务系统的个人只读客户端。前端使用 Vue 3 + Vite，Android 壳使用 Capacitor 6，数据直连学校统一认证后的教务系统，不依赖自建服务器。

> 非官方应用，未登录不可进入业务页面；仅支持学校统一认证登录，不保存账号密码。
> 当前版本：v2.2.8 / versionCode 41；minSdk 23（Android 6.0），targetSdk 35。
>
> **v2.0.0 更名与升级说明**：应用已更名为「教务助手」，包名改为 `com.lzqlove.jiaowu`，深链改为 `jiaowu://`。旧版 `com.lzpu.jwxt` 不能覆盖升级，需要卸载旧版后重新安装；登录态、缓存与桌面组件不会迁移。

## 功能

- 统一认证登录、冷启动会话恢复（Cookie 使用 Android Keystore AES-GCM 加密）；切换账号时隔离缓存和提醒记录，升级后旧快照可能需要联网核验一次
- 首次启动分别同意免责声明与隐私政策，设置页可随时查看、清除本机个人数据或撤回隐私同意
- 「保持登录」默认开启：约每 30 分钟在后台维持一次教务会话，减少长时间不打开后的重新登录与短信验证；判定会话失效时先用本机加密保存的统一认证票据自动换票一次，换票不成才退避 3 小时（首次登录时单独说明，可随时关闭；受系统省电策略影响）；弱网、超时等临时故障不会清空本机登录态与已加载数据，主界面底部提示条可手动重试，回到前台（距上次检查 ≥25 分钟）也会自动补一次；「我的 → 账号与设备」可查看上次保活时间、结果与下次预计时间
- 学校统一认证到期后不再直接登出：课表快照与个人缓存以只读方式保留最多 7 天，顶部横幅一键回到统一认证，登录成功后自动清理
- 课表、成绩（单学期 / 全部学期）、评教记录、选课状态、教务通知、消息、校历、办事指南
- 课表变更提醒：停课 / 调课 / 新增 / 换教室，前台对账 + 每天两次后台检查 + 系统通知（默认关闭，首次开启前说明后台检查范围）
- 桌面小组件：今日课程、下一节课、本周课表
- 首页下拉刷新：学期、课表、通知与消息，带下拉 / 松开 / 刷新中 / 完成 / 失败 / 离线状态提示
- 课表周次快速跳转，同一时段的课程分栏显示，文字大小跟随系统无障碍设置
- 成绩提醒：仅在新出现不合格成绩时通知；检查时间可配置（默认 07:10 / 12:50）
- 通知附件与正文图片、办事指南图片与附件均可在 App 内查看/打开
- 消息支持未阅/全部只读；可选开启新通知、新消息摘要提醒
- 设置页显示缓存占用、管理桌面组件样式，支持课表/成绩/通知快捷方式
- 更新检查（公开发布仓库，每天最多一次，可手动重查）与意见反馈（系统邮件，默认不附带诊断信息，可主动勾选）
- 办事指南与通知正文提供「查看原文」入口，保留教务处官网来源
- 设置页提供隐私政策、开源许可与免责声明入口
- 深浅主题、底部导航固定布局与系统导航栏同步配色、平板限宽、离线缓存与过期提示

## 目录

```
src/                 Vue 前端（views / stores / api / components / utils）
android/             Android 壳、原生插件、课表变更引擎与桌面小组件
tests/               Vitest 单测与共享 fixture
docs/                方案、验证报告与设计规格（索引见 docs/README.md）
```

## 开发

```bash
npm ci          # 干净环境安装依赖（不要用 npm install 更新锁文件）
npm run dev     # Vite 开发服务器
npm test        # Vitest 单测
npm run lint    # ESLint
npm run format:check  # Prettier 格式校验（npm run format 自动修复）
npm run typecheck  # JavaScript 类型检查（tsc checkJs，覆盖 src/**/*.js）
npm run build   # 构建 dist/
npm run sync    # 把 dist/ 同步到 Android 工程
npm run check   # 一次跑完版本/格式/lint/类型/单测/构建（提交前用）
```

## Android 构建

1. 安装 JDK 17 与 Android SDK 35。
2. 在 `android/keystore.properties` 配置正式签名（该文件已被 gitignore）。
3. 构建：

```bash
npm run build
npm run sync
cd android
./gradlew assembleDebug          # debug 包
./gradlew assembleRelease        # 正式包；缺少签名配置会直接失败
./gradlew testDebugUnitTest      # Android 单测
```

release 已开启 R8 混淆与资源裁剪；Capacitor 插件通过反射调用，`proguard-rules.pro` 已保留相关注解成员。

## 关键约束

- 网络请求强制 HTTPS，公开内容与教务认证使用独立主机白名单，重定向逐跳校验。
- 统一认证 WebView 登录完成后立即销毁；统一认证公钥使用内置 SHA-256（SPKI）指纹固定，并与 network_security_config 的 SPKI pin 保持一致（单测校验），指纹不一致或不在有效期直接阻止登录。`pin-set` 带 `expiration` 兜底：到期回退系统 CA 校验，避免学校换证后全员登录被锁死；轮换流程见 `SECURITY.md`。为降低升级窗口自锁风险，当前版本在 SPKI 不匹配时仍接受旧版证书 DER 指纹；完成线上验证后应移除该过渡回退。后台换票对 `zfjw` 优先走系统证书链校验，仅当系统信任库过旧、链校验失败时退回「指纹 + 有效期」。
- 登录 Cookie 只回传 `zfjw.lzzy.net` 域；不保存密码，不向 WebView 暴露 JS 接口。
- 个人数据（课表快照、成绩/消息/通知/评教缓存）通过 `SecureCache` 插件以 Android Keystore AES-GCM 加密落盘，WebView 侧不保留明文；旧版明文缓存在升级后首次启动迁移并删除。退出登录或会话失效时统一清空；锁屏通知只展示脱敏文案。
- 桌面组件 payload、课表变更基线、成绩基线与通知提醒账号标识使用 Android Keystore AES-GCM 加密；个人数据缓存最长保留 30 天，公开内容缓存 6 小时 / 7 天。
- 后台提醒默认关闭；首次开启前展示检查内容、检查时间与数据存放位置，用户同意后才启用。
- 「保持登录」默认开启，首次登录时展示说明并单独确认；开启后约每 30 分钟访问 `zfjw` 轻量接口维持会话，判定失效时用 Keystore 加密的票据副本向统一认证（`authserver`）换票一次、不带账号密码，换票不成才退避 3 小时；关闭开关、退出登录、清除数据或撤回隐私同意后停止并删除票据副本。
- 更新检查只向 `api.github.com` 发匿名 GET（不带 Cookie、学号或查询参数），外链与反馈收件人写死；App 内不下载、不安装 APK。
- 缓存过期规则：通知 / 办事指南列表 6 小时，详情 7 天；成绩、消息、评教、选课状态有独立 TTL，断网时保留缓存并标注更新时间与「已过期」。

## CI

`.github/workflows/ci.yml` 在 push / PR 时运行前端 lint、类型检查、单测、构建，以及 Android `testDebugUnitTest`。

## 贡献与许可

- 贡献流程与编码约定见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题请按 [SECURITY.md](SECURITY.md) 私下上报。
- 版本变更见 [CHANGELOG.md](CHANGELOG.md)，文档索引见 [docs/README.md](docs/README.md)。
- 发版步骤见 [docs/发布流程.md](docs/发布流程.md)，APK 发布在本仓库的 [Releases](https://github.com/LZQlove02/JiaoWuXiTong/releases)（v2.2.4 起；此前在独立的发布仓库）。
- 本项目保留所有权利，详见 [LICENSE](LICENSE)。
