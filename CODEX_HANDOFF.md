# Codex 项目交接说明

当前稳定基线为 `V1.1`；应用默认版本标识、容器环境示例、本地代码快照与 Git 标签均应保持一致。

## 五阶段基础设施与维护能力（2026-07-16）

- 运行时禁止自动安装依赖；更新依赖只修改 `requirements.txt` 并在镜像构建阶段安装。`/healthz` 用于存活检查，`/readyz` 用于数据库和持久化目录就绪检查。
- 数据库结构变更必须追加到 `cabinet_core/migrations.py`，不得只在 `init_db()` 中临时补字段。迁移使用 `PRAGMA user_version` 与 `schema_migrations` 双记录。
- 修改型 `/api/*` 必须经过 CSRF；前端统一通过 `api()` 自动附加令牌。新增原生 `fetch` 写操作时不得绕过该封装。
- 系统维护前端位于 `static/maintenance.js` / `static/maintenance.css`，后端能力集中在 `cabinet_core/backup.py`、`cabinet_core/maintenance.py` 与 `app.py` 的维护 API。恢复不是热替换，而是写入标记并在下次启动前执行。
- 发布必须使用 `python ops/release.py --release D:\Codex_Project\toy-cabinet-release`；脚本会生成 `RELEASE_MANIFEST.json` 并保护运行数据。NAS 可使用 `ops/deploy_nas.sh` 做原子替换和时间戳回滚。
- 自动验证入口为 `python -m unittest discover -s tests -v`、两个 JavaScript 语法检查和 `python ops/check_budgets.py`。资源预算不得通过删除现有宇宙特效来“达标”，应优化加载、复用和拆分。
- 当前没有 Tailscale Grants/Serve 限制代码；收藏养护和 QR 便签也未加入。除非用户重新授权，不要自行补上。

## 下一版已实施能力（2026-07-15）

- 总览藏品标题必须保持正常中文系统字形、实色高字重与居中低强度光晕；不要恢复偏移多重阴影、描边或斜切。专题策展的分类类名只属于 `.category-pill`，不得挂到整张 `.curation-type-option`，否则旧分类浅色背景会覆盖深空卡片。表单焦点只作用于真实控件，不得让通用 `label:focus-within` 绘制整块外框。
- 总览信息条不再放置展映来源控件，桌面端高度固定且藏品名称预留两行；身份区的“本次展映”、藏品名称与类型/平台必须共享分区左侧基线并保持整体垂直居中。“当前展映”统一在专题策展弹窗中切换，内置“全部藏品 · 随机”与已保存专题。专题策展按 `categories_json` 保存玩具类型规则，不再在界面中逐件勾选藏品。旧 `curated_list_items` 仅用于兼容迁移和旧接口，读取时优先使用分类规则。
- 新增策展、展映来源等操作不得使用纯蓝整块按钮；当前规则是固定的星谱合金色，以石墨灰为主体、低饱和青绿为交互光、少量洋红作材质收尾，不跟随封面取色。机库与资料库的页面外壳保持透明连续，禁止恢复独立纯蓝大卡片。
- 静态资源 URL 由 `app.py` 的 `asset_url` 根据文件修改时间自动版本化；不要再手工维护单一缓存版本字符串。HTML 使用重新验证，API 禁止缓存，版本化静态文件使用长期不可变缓存。
- 上传统一经过文件头、MIME、大小、数量和像素尺寸校验。接口返回完整更新后藏品，前端必须局部合并并保持页码、筛选、滚动、详情和当前图库图片，不要恢复上传后全量 `load()`。
- 总览封面背景使用缩略图，主体使用原图；主体解码、色调与背景准备完成后在同一帧提交。宇宙脚本在基础界面可操作后延迟加载，不得重新绑回 bootstrap 阻塞路径。
- SQLite 使用 WAL、`busy_timeout` 和结构化 `audit_logs`。新写操作应继续记录 `entity_type`、`target_id`、`before_json` 与 `after_json`，但不要在日志保存图片二进制。
- 策展方案保存在 `curated_lists.categories_json`，总览按类型实时筛选并随机展映，不复制藏品数据；`curated_list_items` 仅保留旧数据迁移与兼容接口。收藏变更记录和详情最近变更共用审计日志。
- 机库鼠标拖拽、键盘移动和菜单移动均需保留排序/状态历史与短时撤销。资料库说明书搜索只过滤说明书，不影响水贴和补件。
- 自动回归脚本位于项目外 `D:\Codex_Project\debug-tools\toy-cabinet-vnext`；release 仍只同步受版本控制的程序、静态资源与文档，禁止覆盖运行时 `data`、数据库、图片、缩略图、日志和缓存。

## 弹窗表单与全局下拉规则（2026-07-14）

- 所有增强下拉统一由 `body .custom-select-*` 深空规则提供触发器、箭头、选项、选中态和滚动条；不要在录入、详情或筛选区域重新加入白色触发器、白色菜单或蓝青整块选中渐变。
- 分类下拉中的 SVG 保留原色，标签必须使用暗色承托和 `--category-rgb` 语义色；平台图标继续沿用全局负形窗口，不得给整行选项增加白底。
- `createModal`、`logModal` 与 `bindModal` 共用深色弹窗表面和滚动条。录入保存使用 `.console-action-primary` 星谱合金，取消使用 `.console-action-secondary`；命令面板和日期选择器保持现有深色实现。
- 当前静态样式版本为 `20260714-modal-controls-27`。本轮 release 文件为 `templates/index.html`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。

## 详情深空舱与星谱合金规则（2026-07-14）

- `#detailModal` 使用独立的低成本深空详情舱样式：整页只允许稀疏恒星和极慢漂移，不得为详情再创建 WebGL Canvas，也不要加入行星、流星等会与藏品图片争夺注意力的事件。
- 详情右栏保持连续信息舱结构，参数、图库、机库流程和记录通过细分隔线组织；不要恢复浅灰侧栏、白色嵌套卡片或白色下拉框。
- 详情平台/类型标签、编辑触发器和下拉选项必须使用高不透明深色承托。类型 SVG 保留原色，由 `--category-rgb` 提供文字和细边；图标座仅提供暗色对比，不得统一滤色。
- `.console-action-primary` 当前使用星谱合金材质，颜色占比以蓝色为主、青绿色次之、珊瑚粉仅作收尾；次要操作仍用 `.console-action-secondary`，机库状态选中不复用主操作颜色。
- 当前静态样式版本为 `20260714-detail-cosmos-26`。本轮 release 文件为 `templates/index.html`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。

## 全站操作按钮组件规则（2026-07-14）

- 总览轮播、展示柜、机库和资料库的主要/次要操作统一使用 `.console-action`，并通过 `.console-action-primary / .console-action-secondary` 表达层级；不要再为单页新增独立渐变或胶囊按钮。
- 常规按钮固定 44px 高、10px 圆角。总览箭头因图标触控目标保持 48×48px，暂停/播放为 80×48px；这属于尺寸职责差异，不得改变材质、边框或交互语言。
- 左右箭头保持当前 0.5px 水平光学校正与 0px 垂直偏差，暂停图标和文字作为一个整体居中。后续更换图标时必须重新测量可见包围盒。
- 当前静态样式版本为 `20260714-console-actions-25`。本轮 release 文件为 `templates/index.html`、`static/dashboard.css`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。

## 分类图标与展映控制规则（2026-07-14）

- 分类图标正式来源是 `static/icons/category/`，当前文件为模型、宝可梦、手办、盲盒、杂货、数码宝贝、工具和配件 8 个彩色 SVG；`categoryPresentations` 是唯一映射入口，新增别名或类型时只在这里扩展。
- `categoryPill(name, extraClass)` 服务展示柜、详情、录入/编辑下拉和分类筛选。详情必须传入 `detail-chip`，未知类型必须继续回退到 `static/icons/ui/sparkle.svg`。
- 分类 SVG 保留原始配色，不得再对 `.category-icon` 添加统一亮色滤镜。类别差异由 `--category-rgb` 控制标签文字、细边和低透明底色。
- 总览上一张/下一张按钮固定为 48×48px，箭头图形垂直严格居中，水平方向各做 0.5px 光学校正；暂停/播放固定为 72×48px，状态切换不得改变控件尺寸。
- 当前静态资源版本为 `20260714-category-icons-24`。本轮 release 文件包括 `templates/index.html`、`static/app.js`、`static/styles.css`、`static/dashboard.css`、`static/cosmic.css`、`static/icons/category/`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。

## 展示柜封面承载层规则（2026-07-14）

- `#cabinet .toy-card .cover` 必须保持半透明中性深空材质，让横版、竖版封面的未填满区域与宇宙背景连通；不要恢复高不透明纯蓝底板。
- 封面继续使用 `object-fit: contain`，不得通过裁切或放大来消除留白。
- 当前样式版本为 `20260714-cabinet-surface-23`。

## 总览单层展台规则（2026-07-14）

- 总览主展台只允许 `#featuredImage` 与 `#featuredImageNext` 两张永久封面层交替，不要重新增加模糊背景图片副本；纵横图留白由 `--feature-rgb` 色彩衬底和宇宙场景承接。
- 换片只动画 `.feature-image-layer` 的透明度，并由入场封面的 `animationend` 完成收尾；星门光晕可独立播放，但禁止给整张主图或展台增加缩放、晃动、滤镜动画。
- `.bigscreen-stage` 禁止大面积 `backdrop-filter`，`.feature-image-stack` 禁止常驻 `filter`、可见前后伪元素和多重边框。这些效果会制造叠层观感并显著增加全屏合成开销。
- 当前静态资源版本为 `20260714-single-stage-22`。

## 全局平台图标与录入排序规则（2026-07-13）

- 当前静态缓存版本为 `20260713-ranked-platforms-21`。本轮发布文件为 `templates/index.html`、`static/app.js`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。
- PDD、淘宝和小红书的白色负形必须由全局 `.platform-icon.platform-*` 裁切窗口提供，不能再限定在 `.platform-tag` 内，否则平台统计、筛选和录入选项会重新出现黑色穿透。
- `valuesByUsage(field)` 只服务录入弹窗的平台与分类排序，按 `state.toys` 的当前数量降序；筛选器继续使用稳定字典序。不要把动态数量排序扩展到展示柜筛选器。

## 平台图标负形规则（2026-07-13）

- 当前静态缓存版本为 `20260713-brand-cutout-20`。PDD、淘宝和小红书图标依赖白色负形，仅允许在 `.platform-icon` 的 20px 裁切窗口内部保留白色衬底。
- 不要把白色背景加到整个 `.platform-tag`，也不要对全部平台图标统一滤色；其他平台继续显示 SVG 自带的品牌色与底板。

## 当前深空组件统一规则（2026-07-13）

- 当前静态缓存版本为 `20260713-command-rail-19`。本轮发布文件为 `templates/index.html`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。
- `page-head` 是一级页面名，使用固定产品字号和短光谱基线；`screen-title` 是页面说明，必须保持较小的蓝灰实体字。不要恢复大面积双色文字光晕、描边、流体字号或每个标题附着的粒子动画。
- 展示柜、机库和资料库的页内表单统一使用 `--control-surface`、`--control-border` 和 `--control-primary`。状态差异通过文字、图标或局部边框表达，不要让整个下拉框变成高饱和状态色。
- 管理模式 `recent-grid` 与展示柜共用封面优先视觉：透明卡片外层、单层封面边框、透明信息区。禁止重新加入白色圆角外壳或白色 `toy-body`。
- 平台 SVG 自带品牌造型，`.platform-icon` 不得统一添加白色托底或滤色。类型 SVG 不是品牌图标，继续通过高对比滤色和 `--category-rgb` 语义色适配深色标签。
- 后续新增平台时先检查 SVG 是否自带底板，再做光学尺寸校正；不要通过修改品牌色来强行统一。
- `toy-cabinet-release` 只同步上述程序、样式和文档；禁止同步 `data`、数据库、上传图片、缩略图、日志、缓存、`node_modules`、Python 缓存或调试工具。

## 当前展映原子合成与工作舱材质（2026-07-13）

- 当前静态缓存版本为 `20260713-atomic-cosmos-18`。本轮发布文件为 `templates/index.html`、`static/app.js`、`static/cosmic.css`、`DESIGN.md`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。
- `featuredImage / featuredBackdrop` 与 `featuredImageNext / featuredBackdropNext` 是两组永久配对缓冲。`prepareFeatureLayerPair()` 必须同时解码前景和背景，`prepareFeatureAsset()` 同时完成比例与取色；两者都完成后才允许提交切换。
- 封面与背景共享 `state.featuredActiveLayer`。切换收尾以进入中的背景层 `animationend` 为准，并同时交换两组 `is-feature-active`；不要恢复只等待主图或先更新 `--feature-cover-image` 的路径。
- 侧向胶片按钮不再渲染隐藏名称行，名称由 `aria-label` 和 `title` 提供；缩略图使用四边 `3px` 内缩的绝对居中。不要再添加会产生隐式网格行的隐藏节点。
- 管理模式、机库和资料页使用 `--surface-open / --surface-hull / --surface-plate` 低彩度舱体变量。页面级内容使用连续外壳和细分隔线，蓝色与青色只服务选中、焦点、拖放和主要操作，不要重新为每个数据块套独立蓝卡。
- `toy-cabinet-release` 只同步上述程序、样式和文档；禁止同步 `data`、数据库、上传图片、缩略图、日志、缓存、`node_modules` 或 Python 缓存。

## V1.0 基线与系统化优化（2026-07-13）

- 改动前基线位于 `D:\Codex_Project\version-backups\v1.0`，包含 `toy-cabinet`、`toy-cabinet-release` 和 `BACKUP_INFO.md`。该目录是只读历史快照，不参与日常开发和 release 同步。
- 当前静态缓存版本为 `20260713-v1-polish-17`。本轮发布范围为 `templates/index.html`、`static/app.js`、`static/styles.css`、`static/cosmic.css`、`static/dist/stellar-scene.js`、`static/dist/stellar-scene.css`、`frontend-effects/src/StellarScene.jsx`、`DESIGN.md`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。
- `Ctrl/Cmd+K` 或顶栏“快速检索”打开命令面板。命令支持页面跳转、录入、常用筛选和藏品搜索；新增命令应继续通过 `commandCatalog()` 与 `executeCommand()` 接入，不要另建第二套搜索状态。
- 展示柜偏好存储在 `CABINET_PREFS_KEY`，只保存搜索、分类、平台、排序和密度；管理入口使用 `cabinetScope` 表达缺封面、资料缺口、未入机库、近 30 天和月份范围。新增范围应同时更新筛选逻辑与 `renderCabinetFilterSummary()`。
- 管理统计是处理入口而非静态装饰。月度支出、健康项、机库状态、分类和平台均应继续可进入对应数据范围，并保留文本标签与按钮语义。
- `data-cosmic-quality` 由 `applyCosmicQuality()` 按视口、设备能力和减少动态偏好设置；`StellarScene.jsx` 观察该属性调整 DPR 与场景配额。不要为单个页面再创建独立 WebGL Canvas。
- 移动端机库通过 `kanbanColumnJump` 定位阶段，保留原生横向滚动和纵向滚动；长列表使用 `content-visibility: auto`，不要改为一次性创建第二套虚拟列表实现。
- `toy-cabinet-release` 仍只同步程序、静态产物和文档，禁止同步 `data`、数据库、上传图片、缩略图、日志、`node_modules` 或 Python 缓存。

## 当前管理控制台与录入组件（2026-07-13）

- 当前静态缓存版本为 `20260713-buffered-portal-16`。本轮发布文件为 `templates/index.html`、`static/app.js`、`static/cosmic.css`、`CHANGELOG_UI.md` 和 `CODEX_HANDOFF.md`。
- 总览封面使用 `featuredImage` 与 `featuredImageNext` 两个永久缓冲层，活动层由 `state.featuredActiveLayer` 标记。切换结束只能交换 `is-feature-active` 状态，不要恢复把下一层 `src` 复制到当前层后清空下一层的做法。
- `prepareFeatureAsset()` 同时负责解码、媒体比例判断与封面取色，`warmFeaturedNeighbors()` 只预热当前项前后各一张。星门光晕属于独立特效层；图片本体保持纯透明度合成，不要重新加入全尺寸 `clip-path`、缩放、位移或结束回弹。
- 机库 `.dropzone` 保留原生滚动交互，只通过深色 `scrollbar-color`、WebKit 轨道样式与 `scrollbar-gutter: stable` 融入宇宙主题；不要隐藏滚动条或改成脚本模拟滚动。
- 购入日期由隐藏字段 `newToyDate` 保存标准 `YYYY-MM-DD`，可见触发器和 `newToyCalendar` 只负责交互与显示；不要改回会受浏览器与系统主题影响的默认 `input[type=date]`。
- 管理模式的支出统计以所选月份为焦点，曲线始终展示截至该月的近 12 个月。缺少日期的藏品不计入曲线，缺少价格的藏品计入件数但不计入金额，并在控制台明确提示。
- 无封面卡片通过 `starPlaceholderCatalog`、`starPlaceholder()` 和 `stableNumber()` 稳定生成克制的恒星标记。恒星色温、位置、角度和周期对同一藏品保持稳定，不要在每次渲染中直接使用 `Math.random()`；“暂无封面 / 点击进入详情补充图片”提示不得移除。
- `toy-cabinet-release` 只同步程序、静态资源和文档；本轮未修改也不得同步 `data`、数据库、上传图片、缩略图、日志或 Python 缓存。

## 当前天体生态与展映合成器（2026-07-12）

- 上一版展映缓存版本为 `20260713-cosmic-portal-13`。全站宇宙内核仍位于 `frontend-effects/src/StellarScene.jsx`，深空媒体切换独立位于 `static/cosmic-background.js`；两者都不得由藏品切换事件重置时间、旋转速度或随机种子。
- 同屏配额以天体为主：桌面端 5 颗随机纹理行星、10 颗 RQ36 小行星变体、5 组光晕、深空遗迹和彗星；航天器为 1 个常驻轨道器，并有约 48% 概率增加 1 个飞越器或火箭。窄屏为 3 颗行星、4 颗小行星、2 组光晕、1 个轨道器，并仅约 24% 概率增加第二航天器。
- 航天器朝向属于物理规则：轨道器看向轨道切线，飞越器和火箭看向速度向量。不要重新加入与藏品切换绑定的旋转、自由翻滚或固定复位姿态。
- 行星纹理配置中的 `speed` 与 `spin` 是每类天体的随机区间，不是统一常量；巨行星保持慢速，月球类允许更快，海卫一保留逆行。小行星使用 NASA `asteroid-rq36.glb` 的材质、尺度、轨道和自转变体，不需要重复下载同一模型。
- `.cosmic-media-layer` 只包含两个 `.cosmic-media-buffer`。`static/cosmic-background.js` 负责预解码、58–95 秒随机停留和 12 秒交叉溶解；禁止恢复五张背景同时运行的关键帧方案，也不要加入背景缩放或模糊切换。
- 总览封面使用 `featuredImage` 与 `featuredImageNext` 永久双缓冲交接。新图必须在 `prepareFeatureAsset()` 完成解码、比例判断和取色后才进入动画；`animationend`、标签页隐藏和减少动态模式均调用同一收尾逻辑，最终只交换活动层，不清空任何图层纹理。
- 总览封面切换使用纯透明度图片合成与独立的中心扩张星门光环；图片本体禁止重新加入 `clip-path`、位移、缩放、景深或回弹。纵版、方版和横版共用同一 `.feature-image-stack` 几何范围，图片比例差异交给 `object-fit: contain` 处理。
- `.feature-image-stack` 必须保持 `animation: none !important` 与固定 `translateZ(42px)`。不要恢复 `lensStageBreath`、鼠标跟随倾斜或任何会改变封面容器矩阵的动画；宇宙动态应发生在遮罩、光环和全局背景层。
- `applyFeatureTone()` 从当前封面提取 `--feature-accent-rgb` 与 `--feature-title-rgb`，供“本次展映”、藏品名称、进度和局部照明使用。侧向照片轴的所有节点保持同一布局尺寸，激活态只能缩放，禁止用位移或不同高度破坏居中。

## NASA 多类型资产目录（2026-07-12）

- 当前静态缓存版本为 `20260712-nasa-catalog-9`。NASA 模型、纹理、远景图和 Draco 解码器均位于 `static/assets/cosmos/`，来源清单在该目录的 `README.md`。
- `SPACECRAFT_MODELS` 是资产目录，不是同屏实例列表。`SpaceTraffic` 每次加载按轨道器、自由飞越器和火箭分类随机抽样；新增模型时先指定合法运动类别，不要为单个模型编写固定屏幕路线。
- 当前分类规则：卫星、探测器、望远镜与空间站使用开普勒椭圆轨道；火箭使用近直线持续加速；航天飞机和登月舱使用低扰动惯性飞越；小行星使用高偏心率轨道和多轴自转；彗星使用逐帧引力积分。
- 桌面配额为 3 个轨道器、1 个飞越器、2 枚火箭、1 颗小行星、1 个低亮度超新星遗迹、4 个随机纹理行星、1 个土星和 2 个引力井；窄屏显著降配。不要因为资产目录变大而一次性实例化全部 GLB。
- NASA 的部分 GLB 使用 Draco 压缩。`configureGLTFLoader()` 与 `static/assets/cosmos/draco/` 必须随发布目录同步，否则随机抽中 OSIRIS-REx 等模型时会导致整个 WebGL 内容挂起。
- `.cosmic-media-layer` 当前有 5 组独立远景，使用 250 秒循环和 50 秒错相；背景换景、藏品轮播、路由切换三者不得互相重置时间或触发加速。

## 分类轨道物理与 NASA 换景（2026-07-12）

- `StellarScene.jsx` 当前将运动分为 Kepler 椭圆轨道、火箭恒推力加速和彗星引力积分三类。不要再让真实航天器和行星回到统一噪声流场。
- 物理随机只生成参数，不改变运动类别：卫星/行星必须沿轨道，火箭必须近直线加速，彗星必须围绕焦点弯曲。
- 所有实体必须在画外生成并通过 `edgeFade()` 进入；禁止在视口内重置位置或直接切换 `visible`。
- 背景层位于 `templates/index.html` 的 `.cosmic-media-layer`，三组 NASA 素材通过 `cosmicDeepField` 进行 150 秒长周期交叉溶解；换展逻辑不得控制背景相位。
- 新增模型、纹理和背景的来源记录在 `static/assets/cosmos/README.md`。静态缓存版本为 `20260712-orbital-physics-8`。

## NASA 实模与边缘连续性（2026-07-12）

- 航天器模型位于 `static/assets/cosmos/models/`，当前使用 NASA New Horizons 和 Pegasus XL GLB；来源、署名与原始下载地址记录在 `static/assets/cosmos/README.md`。
- `frontend-effects/src/StellarScene.jsx` 通过 Three.js `GLTFLoader` 直接加载本地模型，不依赖新增运行时包或外网。后续不要用基础几何体恢复方块拼接卫星。
- 桌面保留 2 个航天器、5 个随机行星和 10 个彗星事件；窄屏保留 1 个航天器、2 个行星和 5 个彗星事件。
- `edgeFade()` 是连续退场规则：自由对象只在完全越界后重生，生命周期到期仅改变漂移方向；彗星不使用 `visible=false` 中断动画。后续新增移动对象必须沿用这一约束。
- 静态缓存版本为 `20260712-astronomy-cosmos-7`。

## 当前宇宙生态实现（2026-07-12）

- `frontend-effects/src/StellarScene.jsx` 是全站唯一的 React Three Fiber 宇宙内核；当前版本使用连续三维向量流场，不再包含固定 Catmull-Rom 星轨、卫星轨道、行星边缘轨道或三条预设飞船航线。
- 卫星、空间站、飞船、行星、引力井和流光轨迹均独立随机生成位置、速度、角速度、尺度、寿命和噪声种子，越界后从六个随机边界面重生。后续修改不要重新引入按轨道编号运行的动画。
- 机械航天器由程序化 PBR 几何组成，包含金属设备舱、桁架、分段太阳翼、天线、传感器与推进器；场景补光是可读性的必要组成，不要只保留高金属度材质而删除天穹光。
- 总览缩略图索引没有贯穿分割线；移动端同样禁止恢复整行轨道线。静态缓存版本为 `20260712-free-cosmos-6`。

## 项目定位

这是一个部署在 NAS Docker 中的私人模型展示柜，用于管理玩具、模型、手办等藏品。

核心能力：

- 展示柜：封面缩略图展示、详情页、图库、参数编辑、批量封面匹配。
- 总览：收藏统计、随机轮询展示、镜头对焦式主图切换动画。
- 机库流程：模型类藏品可加入机库，支持状态流转、拖拽排序、删除、绑定展示柜藏品。
- 资料库：说明书抽屉、水贴、补件管理。
- 操作日志：记录展示柜、机库、资料库的增删改操作。

## 重要约束

1. 不要覆盖 NAS 上的数据库、上传图片、缩略图和缓存。
2. 后续修改程序文件后，需要同步到 release 目录：

```text
D:\Codex_Project\toy-cabinet-release
```

3. release 目录用于直接复制到 NAS 替换程序文件。
4. 数据目录应由 NAS 持久化保存，不要随代码包覆盖。

## 本地开发目录

主工程：

```text
D:\Codex_Project\toy-cabinet
```

release 同步目录：

```text
D:\Codex_Project\toy-cabinet-release
```

主要文件：

```text
app.py                  Flask 后端与 API
start.py                NAS Docker 启动脚本
requirements.txt        Python 依赖
templates/index.html    主页面结构
static/app.js           前端交互逻辑
static/styles.css       既有 UI 基础样式与动画
static/redesign.css     彩曜收藏展厅覆盖层与响应式设计
static/dashboard.css    总览首屏展映与胶片带专项样式
static/cabinet.css      展示柜封面陈列专项样式
static/kanban.css       紧凑机库与上下文菜单专项样式
static/icons            本地图标资源
data                    本地开发数据，部署时不要覆盖 NAS 数据
CHANGELOG_UI.md         统一修改记录
PRODUCT.md              产品定位
DESIGN.md               设计方向
```

## 项目文件地图（2026-07-10）

### 两个目录的职责

```text
D:\Codex_Project
├─ toy-cabinet           唯一开发源目录；代码修改、验证和本地数据都在这里
└─ toy-cabinet-release   NAS 程序替换包；只同步程序、静态资源和说明文档
```

- 日常开发只修改 `toy-cabinet`，验证通过后再同步到 `toy-cabinet-release`。
- `toy-cabinet-release` 当前不含 `data`、日志或 Python 缓存，继续保持这一边界。
- NAS 更新时只替换 release 中已有的程序文件，不要对 NAS 目录做删除式镜像同步。

### 主工程目录结构

```text
toy-cabinet/
├─ app.py                    Flask 应用、SQLite 初始化、数据迁移、全部 HTTP API
├─ start.py                  NAS/Waitress 启动入口；启动时安装 requirements.txt
├─ requirements.txt          Flask、Pillow、Waitress 的固定版本
├─ templates/
│  └─ index.html             唯一页面模板；四个主视图和四个弹窗
├─ static/
│  ├─ app.js                 全部前端状态、渲染、交互和 API 调用
│  ├─ styles.css             全部响应式样式和动效；后部含多轮日期化覆盖规则
│  ├─ redesign.css           2026-07-10 彩曜收藏展厅设计层；在 styles.css 之后加载
│  ├─ dashboard.css          总览 68:32 首屏展映、连续进度和移动端展映顺序
│  ├─ cabinet.css            无嵌套卡片的封面墙、密度布局和焦点陈列
│  ├─ kanban.css             70px 紧凑卡片、滚动列和上下文操作菜单
│  ├─ cosmic.css             最后加载的全站星空视觉层；含透明舞台、引力缩略轨、星图控制台与 WebGL 融合规则
│  ├─ assets/cosmos/         本地 NASA 星云 4K/1080p 动态、静态回退与来源说明
│  ├─ dist/                  Vite 生成的星穹展映 JS/CSS；release 直接部署这些产物
│  └─ icons/
│     ├─ ui/                 35 个本地 Phosphor UI SVG
│     └─ *.svg               9 个平台/商店 SVG
├─ frontend-effects/         单一未来宇宙内核；含星云、星尘、引力曲线、行星、引力井、卫星、空间站、飞船与彗星
├─ data/                     本地运行数据；严禁同步覆盖 NAS 数据
│  ├─ toy_cabinet.sqlite     SQLite 数据库
│  ├─ images/                原图、封面和图库图片
│  └─ thumbs/                按需生成的缩略图缓存
├─ Dockerfile                Python 3.11-slim 镜像定义
├─ docker-compose.yml        本地/标准 Docker 编排，持久化挂载 ./data
├─ README.md                 最简运行说明和旧数据迁移示例
├─ PRODUCT.md                用户、产品目标、原则和无障碍要求
├─ DESIGN.md                 当前彩曜收藏展厅视觉方向
├─ CHANGELOG_UI.md           前端/UI 统一变更记录
├─ CODEX_HANDOFF.md          本交接与项目地图
├─ server.out.log            既有本地运行日志，不进入 release
├─ server.err.log            既有本地错误日志，不进入 release
└─ __pycache__/              Python 本地缓存，不进入 release
```

业务前端仍由原生 HTML/CSS/JavaScript 驱动；唯一的 React/Three.js 岛只负责全站共享的非交互宇宙背景。`redesign.css` 保留基础设计覆盖，`dashboard.css`、`cabinet.css`、`kanban.css` 分别承接三个高变化视图，`cosmic.css` 最后加载并统一全站视觉，不修改布局和业务状态。数据与图片数量会持续变化，不应写成业务约束。

### 后端结构

`app.py` 是单文件后端，启动导入时会创建数据目录并执行 `init_db()`。路径都可由环境变量覆盖：

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `TOY_DATA_DIR` | `data` | 数据根目录 |
| `TOY_IMAGE_DIR` | `data/images` | 原图与上传图片 |
| `TOY_THUMB_DIR` | `data/thumbs` | 缩略图缓存 |
| `TOY_DB_PATH` | `data/toy_cabinet.sqlite` | SQLite 数据库 |
| `TOY_LEGACY_JSON` | 旧项目绝对路径 | 旧 JSON 自动迁移来源 |
| `TOY_LEGACY_IMAGE_DIR` | 旧项目绝对路径 | 旧图片迁移来源 |
| `TOY_PAINT_CSV` | 旧 CSV 绝对路径 | 旧油漆数据迁移来源 |
| `PORT` | `5000` | Flask/Waitress 监听端口 |

数据库共有 9 张表：

| 表 | 责任 |
| --- | --- |
| `toys` | 藏品主数据；字符串 `id` 是展示柜主键 |
| `gallery_images` | 藏品图库，外键关联 `toys.id` |
| `progress_items` | 机库流程；通过可空的 `toy_id` 绑定藏品 |
| `status_history` | 机库状态流转历史 |
| `manual_drawers` | 说明书抽屉 |
| `manuals` | 抽屉内说明书 |
| `supply_items` | 水贴和补件 |
| `sales` | 售出记录；当前主要由 bootstrap 读取 |
| `audit_logs` | 展示柜、机库、资料库操作日志 |

核心路由按领域划分如下：

| 领域 | 路由 |
| --- | --- |
| 页面与初始化 | `GET /`、`GET /api/bootstrap`、`GET /api/logs` |
| 藏品 | `POST /api/toys`、`PATCH /api/toys/<toy_id>` |
| 图片 | `POST /api/upload/<toy_id>`、`POST /api/batch-covers`、`GET /media/<filename>`、`GET /thumb/<filename>` |
| 机库 | `POST /api/progress`、`PATCH/DELETE /api/progress/<progress_id>`、`POST /api/progress/reorder`、`PATCH /api/progress/<progress_id>/bind`、`POST /api/toys/<toy_id>/send-to-kanban` |
| 说明书 | `POST /api/manual-drawers`、`PATCH/DELETE /api/manual-drawers/<folder>`、`POST /api/manuals`、`PATCH/DELETE /api/manuals/<id>` |
| 水贴/补件 | `POST /api/supplies`、`PATCH/DELETE /api/supplies/<id>` |

### 前端结构

`index.html` 提供 DOM 骨架，`app.js` 通过原生 JavaScript 管理单一 `state` 并调用 Flask API，浏览器依次加载基础、视图专项和最后的 `cosmic.css`。React 视觉岛源码位于 `frontend-effects`：唯一的全局画布通过 `body[data-active-view]` 读取当前视图，只平滑调整环境色，不订阅换展事件，也不接管业务状态、按钮或 API。

星穹源码修改后的构建命令：

```powershell
cd D:\Codex_Project\toy-cabinet\frontend-effects
npm install --cache D:\Codex_Project\debug-tools\npm-cache --no-audit --no-fund
npm run build
```

构建结果为 `static/dist/stellar-scene.js` 和 `static/dist/stellar-scene.css`。NAS Python 容器无需 Node；release 只同步 `static/dist` 产物，不同步 `node_modules`。依赖安装完成后应清理工程内临时 `frontend-effects/node_modules`，缓存继续保留在 `debug-tools`。

四个主视图：

1. `dashboard`：可记忆的欣赏/管理双模式；欣赏模式为随机主展台，管理模式为收藏统计与机库/分类/平台概览。
2. `cabinet`：搜索、筛选、排序、密度、分页、藏品卡和批量封面。
3. `kanban`：六阶段机库、拖拽排序、上下文状态菜单、键盘抓取移动和绑定展示柜藏品。
4. `tools`：说明书抽屉、水贴和补件。

四个弹窗：`detailModal`（藏品详情/图库/参数）、`createModal`（新增藏品）、`logModal`（操作日志）、`bindModal`（机库绑定）。页面首次加载调用 `/api/bootstrap`，再由 `renderAll()` 分发到各视图渲染函数。

### 文档优先级与已知注意点

- 当前 UI 以 `DESIGN.md`、本文件和 `CHANGELOG_UI.md` 的“彩曜收藏展厅”为准。
- `README.md` 保留了旧数据迁移挂载示例；NAS 当前部署不要恢复已经弃用且不存在的 `/volume1/docker/toy-manager/data` 挂载。
- `styles.css` 经过多轮增量覆盖，存在重复命名动效和尾部优先级锁；跨视图规则进入 `redesign.css`，总览、展示柜和机库专项规则分别进入对应 CSS。没有专项重构任务时，只做精准修改并检查五层样式的优先级。
- `app.py` 的 `STATUS_ALIASES` 含历史乱码键，用于把旧数据状态归一化，不要当作无用乱码删除。
- 当前没有自动化测试目录或测试框架，最低验证依赖下方的语法检查和接口冒烟测试。
- 当前项目根目录的 `.git` 为空目录，不能视为可用 Git 仓库；修改前后需通过文件 diff 或哈希自行确认范围。

### 调试工具隔离约定

当前盘点未安装任何新调试工具。后续若需要 Playwright、浏览器驱动、临时 Python 环境、下载包或诊断脚本，统一放到：

```text
D:\Codex_Project\debug-tools
```

不要把 `node_modules`、虚拟环境、浏览器二进制、临时截图、测试数据库或诊断输出放进 `toy-cabinet` 和 `toy-cabinet-release`。一次性脚本验证完后也不要复制进 release。

## NAS Docker 推荐配置

容器镜像：

```text
python:3.11-slim
```

端口映射：

```text
NAS 端口 5001 -> 容器端口 5000
```

目录挂载推荐：

```text
/volume1/docker/toy-cabinet -> /app
```

权限：

```text
读写
```

容器运行命令：

```text
python
/app/start.py
```

如果 Docker 界面只支持一行命令，使用：

```text
python /app/start.py
```

不要继续挂载旧路径：

```text
/volume1/docker/toy-manager/data -> /app/import
```

这个旧路径不存在时会导致容器启动失败。

## NAS 文件放置方式

NAS 上建议目录：

```text
/volume1/docker/toy-cabinet
```

里面应包含：

```text
app.py
start.py
requirements.txt
templates
static
data
```

其中 `data` 保存数据库和图片：

```text
data/toy_cabinet.sqlite
data/images
data/thumbs
```

迁移或更新代码时：

- 可以替换 `app.py`、`start.py`、`requirements.txt`、`templates`、`static`。
- 不要删除或覆盖 `data`。

## 数据关系说明

展示柜藏品主键是：

```text
toys.id
```

机库流程绑定展示柜藏品使用：

```text
progress_items.toy_id
```

不要用名称作为唯一关联依据。

修改藏品名称时：

- 更新 `toys.name`。
- 同步更新 `progress_items.toy_id = toy.id` 的机库项显示名称。
- 不自动修改未绑定但同名的机库项，避免误绑。

## 当前 UI 方向

整体方向是“彩曜收藏展厅”：

- 背景为瓷白展厅、磨砂银结构和柔和彩色光场。
- 总览拆分为会记忆选择的“欣赏模式”和“管理模式”。
- 展示柜以封面为主，信息标签不能遮挡封面主体。
- 欣赏模式采用弧形全景展厅、椭圆亚克力基座、独立信息轨和透视胶片带。
- 主展示保留随机轮询、封面取色和双图层换展，并加入克制棱镜光扫。
- 按钮和下拉菜单需要有细腻 hover、focus、active 状态。
- 交互动效要高级但不能拖慢重复操作。

## 修改后必须验证

基础验证：

```powershell
python -m py_compile app.py start.py
node --check static\app.js
```

接口验证建议：

- `/` 返回 200。
- `/api/bootstrap` 返回 200。
- 修改玩具名称后，已绑定机库项名称同步。
- 未绑定机库项不会因为同名被自动绑定。
- 上传封面仍写入 `data/images`，缩略图仍写入 `data/thumbs`。

## 同步 release 的方式

从主工程同步程序文件到 release，注意不要用删除式镜像覆盖数据。

PowerShell 示例：

```powershell
$src='D:\Codex_Project\toy-cabinet'
$dst='D:\Codex_Project\toy-cabinet-release'
New-Item -ItemType Directory -Force -Path $dst | Out-Null
foreach ($name in @('static','templates')) {
  Copy-Item -LiteralPath (Join-Path $src $name) -Destination $dst -Recurse -Force
}
foreach ($name in @('app.py','start.py','requirements.txt','Dockerfile','docker-compose.yml','README.md','PRODUCT.md','DESIGN.md','CHANGELOG_UI.md','CODEX_HANDOFF.md','NEXT_VERSION_PLAN.md')) {
  Copy-Item -LiteralPath (Join-Path $src $name) -Destination (Join-Path $dst $name) -Force
}
```

## 新 Codex 接手时建议先读

按这个顺序：

1. `CODEX_HANDOFF.md`
2. `PRODUCT.md`
3. `DESIGN.md`
4. `CHANGELOG_UI.md`
5. `NEXT_VERSION_PLAN.md`
6. `app.py`
7. `templates/index.html`
8. `static/app.js`
9. `static/styles.css`
10. `static/redesign.css`

接手提示词可以直接使用：

```text
请先阅读 CODEX_HANDOFF.md、PRODUCT.md、DESIGN.md 和 CHANGELOG_UI.md。
这个项目是 NAS Docker 中的 toy-cabinet，修改后需要同步到 toy-cabinet-release。
不要覆盖 data 目录、数据库、上传图片、缩略图或缓存。
请延续现有彩曜收藏展厅设计方向，并保持机库绑定以 toy_id 为准。
```
