# 星轨 · OrbitPlan 设计系统规范（DESIGN_SYSTEM）

> **版本**：v1.0 · 已生效（Wave 1 正式落地）  
> **定位**：兼顾「设计大赛第一眼惊艳」与「企业级 PPM 长期高强度办公」的工艺级设计语言

---

## 1. 核心美学哲学与设计红线

**核心流派**：**Apple / Craft 工艺质感风** —— 温润分层材质、严丝合缝的同心圆角、物理双层轻影与克制的微光边缘，用排版与留白建立秩序，用精密数据可视化承载专业深度。

### 材质与几何法则
- **同心圆角体系**：外层容器 `20px` → 内嵌主卡片 `14px` / `12px` → 交互控件与输入框 `8px`–`10px` → 状态/分段胶囊 `999px`（始终遵循 `R_inner = max(6px, R_outer - padding)`）。
- **双层物理轻影**：
  - 浅色瓷白：接触影 `0 1px 2px rgba(20,22,26,0.04)` + 环境影 `0 8px 24px -12px rgba(20,22,26,0.08)`；
  - 曜石深色：深层影 `0 12px 32px -12px rgba(0,0,0,0.48)` + 顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.07)` 模拟精密玻璃与阳极氧化铝边缘。
- **线框克制原则**：使用 `1px` 低对比度半透明细线（`rgba(24,24,27,0.07)` / `rgba(255,255,255,0.07)`）替代厚重实色边框。

### 明确禁止清单（Anti-Patterns）
- 禁止高饱和粉彩弥散光晕阴影或廉价玻璃霓虹发光；
- 禁止暗黑背景搭配赛博紫/荧光青大面积渲染；
- 禁止主标题上方放置带呼吸脉冲圆点的装饰性小胶囊；
- 禁止大面积 CSS 渐变文字填充（保持标题纯粹锐利）；
- 禁止超过 2 层以上的嵌套圆角卡片（改用极细水平分隔线与留白分层）；
- 禁止用同质化“大图标圆角盒 + 数字”堆砌 KPI 卡片（改用数据主角排版 + 极简迷你曲线）；
- 禁止在正式界面中暴露未经定制、割裂视觉的浏览器原生 `<select>` 下拉控件。

---

## 2. 双轴主题与语义 Token 体系

使用 HTML 属性正交控制两个独立维度，**零组件硬编码色值**：
- **外观轴**：`data-appearance="light" | "dark"`（支持 `system` 跟随系统偏好）
- **点缀色轴**：`data-accent="indigo" | "teal" | "copper"`

### 2.1 外观轴表面与墨色 Token

| 语义 Token | 温润瓷白浅色（默认） | 曜石深色 | 用途说明 |
| :--- | :--- | :--- | :--- |
| `--op-canvas` | `#F7F6F3` | `#0E1014` | 企业空间底层画布 |
| `--op-canvas-personal` | `#F8F6F1` | `#111215` | 个人空间温润画布 |
| `--op-surface` | `#FFFFFF` | `#161920` | 主卡片、工作区主面板 |
| `--op-surface-subtle` | `#F2F0EB` | `#1D212B` | 表头、分段槽、悬停底面 |
| `--op-surface-elevated` | `rgba(255, 255, 255, 0.88)` | `rgba(28, 32, 42, 0.86)` | 悬浮顶栏、抽屉、`⌘K`、Tooltip |
| `--op-border-subtle` | `rgba(24, 24, 27, 0.07)` | `rgba(255, 255, 255, 0.07)` | 卡片外框、表格行线、网格线 |
| `--op-border-strong` | `rgba(24, 24, 27, 0.13)` | `rgba(255, 255, 255, 0.13)` | 按钮描边、聚焦外框、浮层边界 |
| `--op-specular-top` | `rgba(255, 255, 255, 0.85)` | `rgba(255, 255, 255, 0.07)` | 卡片顶部 1px 微光边缘 |
| `--op-ink-primary` | `#14161A` | `#F2F4F8` | 标题、核心数字、正文主文字 |
| `--op-ink-secondary` | `#525763` | `#9CA3B2` | 说明文字、表头、次级导航 |
| `--op-ink-tertiary` | `#848B98` | `#676E7D` | 占位符、辅助时间戳、次级轴标 |

### 2.2 品牌点缀色轴 Token

| 点缀色 | 外观 | `--op-accent` | `--op-accent-hover` | `--op-accent-tint` | 推荐意象 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **深空靛蓝（默认）** `indigo` | Light | `#434CE6` | `#363EC9` | `rgba(67, 76, 230, 0.10)` | 精密理性、企业级旗舰感 |
| **深空靛蓝** `indigo` | Dark | `#6C76FF` | `#8089FF` | `rgba(108, 118, 255, 0.16)` | 澄澈高对比、零刺眼荧光 |
| **矿石松青** `teal` | Light | `#0F8B7F` | `#0B7369` | `rgba(15, 139, 127, 0.10)` | 清爽稳健、金融级呼吸感 |
| **矿石松青** `teal` | Dark | `#24B8A9` | `#37CBB9` | `rgba(36, 184, 169, 0.16)` | 深海炭墨、高管驾驶舱质感 |
| **暖铜琥珀** `copper` | Light | `#C26536` | `#A95429` | `rgba(194, 101, 54, 0.10)` | 温润纸感、Craft 个人静谧风 |
| **暖铜琥珀** `copper` | Dark | `#E08354` | `#EB966B` | `rgba(224, 131, 84, 0.16)` | 暖木书桌、深夜专注仪式感 |

### 2.3 语义状态与数据可视化色阶

| 语义场景 | 浅色模式 | 深色模式 | 说明 |
| :--- | :--- | :--- | :--- |
| 健康 / 达标（Green） | `#15803D` / 浅底 `rgba(21,128,61,0.10)` | `#34D399` / 浅底 `rgba(52,211,153,0.14)` | RAG 绿灯、`CPI ≥ 1.0` |
| 关注 / 预警（Amber） | `#B45309` / 浅底 `rgba(180,83,9,0.10)` | `#FBBF24` / 浅底 `rgba(251,191,36,0.14)` | RAG 黄灯、轻微滞后 |
| 危急 / 关键路径（Coral） | `#C2410C` / `#BE123C`（底 `rgba(190,18,60,0.10)`） | `#FB7185`（底 `rgba(251,113,133,0.15)`） | RAG 红灯、超支、关键路径高亮 |
| EVM · PV（计划值） | `#848B98`（虚线 `5 4`） | `#7D8596`（虚线 `5 4`） | 计划基准参考线 |
| EVM · EV（挣值） | `var(--op-accent)`（实线 + 轻面积填充） | `var(--op-accent)`（实线 + 轻面积填充） | 核心价值曲线 |
| EVM · AC（实际成本） | `#C26536` | `#E89268` | 实际发生支出线 |

**资源热力图 5 级容量色阶**：`空闲 (0%)` → `偏低 (1–59%)` → `合理 (60–89%)` → `饱和 (90–100%)` → `过载 (>100%)`，全部映射至中性瓷灰 / 柔蓝青 / 翡翠 / 暖琥珀 / 珊瑚红低饱和语义变量，保证明暗双模均清晰可辨。

---

## 3. 双面空间气质（Enterprise vs Personal）

同一套设计 Token 下，通过 `data-space="enterprise" | "personal"` 实现情绪微调：

| 维度 | 企业 PPM 空间（`enterprise`） | 个人静谧空间（`personal`） |
| :--- | :--- | :--- |
| 参考气质 | Apple macOS Sequoia + 精密仪表盘 | Things 3 + Craft.do |
| 画布底色 | `#F7F6F3` / `#0E1014`（冷暖中性） | `#F8F6F1` / `#111215`（微暖纸白 / 静谧石墨） |
| 布局结构 | 清晰 1px 网格、非对称 Bento、分屏工作区 | 单栏/窄辅栏居中编辑排版，留白占比更高 |
| 圆角倾向 | 克制利落（外 `16–20px` / 控件 `8px`） | 更温润包容（外 `20–24px` / 控件 `10–12px`） |
| 信息密度 | 默认「优雅」，支持切换「紧凑」 | 默认宽松透气，聚焦当下任务 |

---

## 4. 排版与数字工艺

- **离线/国内零隐患字体栈**：
  - 英文与数字：`@fontsource-variable/plus-jakarta-sans`（本地自托管打包，零 CDN 依赖）
  - 等宽编号与代码：`@fontsource-variable/jetbrains-mono`
  - 中文优雅回退：`"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`
- **强制等宽数字规则**：全站 KPI、金额（`¥420万`）、绩效指标（`CPI 1.18` / `SPI 1.06`）、进度百分比、WBS 编号（`1.2.1`）、项目代号（`PRJ-001`）统一启用 `font-variant-numeric: tabular-nums;`，扭转旧版 [globals.css](file:///home/antigravity/zhongyichang1998/orbit-plan/src/app/globals.css) 中 `"tnum" off` 的问题。

| 层级 | 字号 / 行高 | 字重 | 字距 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| Display 展示标题 | `28px / 1.2`（落地页 `40–48px`） | `700` | `-0.025em` | 落地页主标、健康环核心值 |
| Page Title 页标题 | `22px / 1.28` | `650` | `-0.02em` | 各功能页面顶标 |
| Section Card 卡片标题 | `16px / 1.4` | `600` | `-0.012em` | 图表面板与模块标题 |
| Body 正文 | `14px / 1.55` | `400–500` | `0` | 任务标题、表单、抽屉正文 |
| Compact / Table 表格 | `13px / 1.45` | `400–500` | `0` | 表格行、侧栏导航、工具栏 |
| Meta / Caption 辅助 | `12px / 1.4` | `500` | `0.01em` | 表头、标签、轴标（**全局下限 `12px`**） |

---

## 5. 密度切换体系（`data-density`）

针对企业重数据场景（组合表、WBS 树、甘特图、资源热力图），提供右上角/工具栏/命令面板一键切换并持久化至 `localStorage`：

| 指标 | 优雅平衡 `balanced`（默认） | 高效紧凑 `compact` |
| :--- | :--- | :--- |
| 数据表格行高 | `46px` | `34px` |
| 甘特图 / WBS 行高 | `44px` | `32px` |
| 卡片内边距 | `20px` | `14px` |
| 网格间距 Gap | `16px` | `10px` |
| 顶栏与工具栏高度 | `56px` / `44px` | `48px` / `38px` |

---

## 6. 五大 HCI 支柱与工程选型

1. **全局 Toast 反馈栈 + 可撤销机制**：引入 `sonner`，统一托管全站成功/警告/错误/异步状态提示；勾选待办、移出看板、调整进度等高频操作支持 **5 秒内一键「撤销」**，替代各页零散内联文字提示。
2. **高质感无障碍定制控件**：引入轻量 `@radix-ui/react-select`、`popover`、`tooltip`、`dropdown-menu`，彻底替换 [select.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/components/ui/select.tsx) 中的原生 `<select>`，统一键盘导航与浮层弹簧入场。
3. **王牌数据可视化定制重造（主题自适应交互 SVG）**：
   - EVM 象限气泡图：中心 `(1.0, 1.0)` 虚线十字轴、悬浮毛玻璃卡、与下方财务表双向联动高亮；
   - EVM 财务 S 曲线：平滑曲线 + 渐变面积填充 + 纵向十字准线悬浮拆解；
   - 项目甘特图：平滑三次贝塞尔依赖连线、`今日` 激光竖线、关键路径珊瑚红高亮、可折叠 WBS 同步、右侧轻抽屉实时滑块；
   - 资源容量热力图：5 级语义色阶、悬浮工时拆解卡与钻取抽屉。
4. **全能指挥中心（`⌘K`）与键盘效率流**：升级 [command-palette.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/components/ui/command-palette.tsx) 支持快速跳转、切换深浅/点缀色/密度、新建任务或项目；补齐 `?` 快捷键速查弹窗与乐观更新。
5. **物理阻尼微交互与情感化状态**：引入 `motion` 统一核心弹簧参数（`type: "spring", stiffness: 380, damping: 32, mass: 0.9`），配备共享滑块分段 Tabs、细腻微光骨架屏及星轨线性矢量空状态。全站严格遵守 `prefers-reduced-motion: reduce`。

---

## 7. 四波次代码重构蓝图（分支 `feat/ui-craft-overhaul`）

- **Wave 1 · 底座 + 品牌门面 + 全局壳层**：镜像本规范至 `docs/DESIGN_SYSTEM.md`；升级字体、`globals.css`、双轴 Theme/Density Provider、`sonner`、`@radix-ui` 原子组件；重构落地页、登录/注册与 [app-shell.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/components/layout/app-shell.tsx) + 全能 `⌘K` 与 `?` 速查面板。
- **Wave 2 · 高管决策双屏**：重构企业工作台（[dashboard/page.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/app/(app)/dashboard/page.tsx)）与 PPM 组合驾驶舱（模块化拆分 2400+ 行的 [portfolios-client.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/components/ppm/portfolios-client.tsx)），落地双向联动 EVM 象限图与高定财务表。
- **Wave 3 · 硬核效率王牌屏**：精雕项目工作区（甘特贝塞尔连线、WBS、看板、财务 S 曲线）与资源热力图（模块化拆分 2100+ 行的 [resources-client.tsx](file:///home/antigravity/zhongyichang1998/orbit-plan/src/components/resources/resources-client.tsx)）。
- **Wave 4 · 个人静谧空间与全站抛光**：打磨 `/my-day`、`/inbox`、`/schedule` 的 Things 3 / Craft 体验，收口工时、治理审计、成员设置页面，全站实拍复核并保持 100% 现有 API 与测试通过。

> 每完成一个波次均执行：`typecheck + lint + test` + 启动服务 + **内置浏览器实拍截图自检（明暗双态）** → 独立 Git 提交。
