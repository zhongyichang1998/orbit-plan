/**
 * WBS 确定性规则引擎（v1.4-3a）：AI 未配 Key / 超时 / 校验失败时的平滑降级分支。
 * 与 `wbs-generator.ts` 拆分，避免单文件超出 320 行内聚上限；本文件不含任何网络调用。
 */
import type { AiWbsStyle } from "@/lib/ai/types";
import { AI_WBS_STYLE_OPTIONS } from "@/lib/ai/types";
import { addUtcDays, diffUtcDays, formatUtcDayKey, toUtcDay } from "@/lib/work-calendar";

const UNKNOWN_TOPIC = "核心交付";

interface PhaseBlueprint {
  name: string;
  tasks: string[];
  milestone: string;
}

/** 4 种交付风格蓝本：每阶段 2 项可执行任务 + 1 个关键里程碑（共 15 个节点，深度 2）。 */
const BLUEPRINTS: Record<AiWbsStyle, PhaseBlueprint[]> = {
  STANDARD_5_PHASE: [
    { name: "需求调研与立项规划", tasks: ["梳理{topic}的业务目标与关键干系人", "输出{topic}需求清单与验收口径"], milestone: "需求评审通过" },
    { name: "方案设计与技术评审", tasks: ["完成{topic}整体方案与架构设计", "完成{topic}排期拆解与资源确认"], milestone: "设计定稿" },
    { name: "开发实施与联调", tasks: ["{topic}核心功能开发", "{topic}接口联调与数据打通"], milestone: "开发完成可测" },
    { name: "测试验证与验收", tasks: ["{topic}功能测试与回归测试", "关键用户 UAT 验收与问题收敛"], milestone: "验收通过" },
    { name: "上线发布与复盘", tasks: ["{topic}灰度发布与线上监控", "上线复盘与遗留问题收敛"], milestone: "正式上线" },
  ],
  AGILE: [
    { name: "迭代准备与需求梳理", tasks: ["建立{topic}用户故事地图", "确定迭代节奏与验收标准"], milestone: "迭代启动会" },
    { name: "Sprint 1 核心增量", tasks: ["{topic}核心链路开发", "每日站会与燃尽图跟踪"], milestone: "Sprint 1 评审" },
    { name: "Sprint 2 增强与联调", tasks: ["{topic}增强需求开发", "上下游系统联调与数据校验"], milestone: "Sprint 2 评审" },
    { name: "Sprint 3 打磨与发布", tasks: ["{topic}性能与体验打磨", "回归测试与灰度发布"], milestone: "可发布增量" },
    { name: "回顾与持续运营", tasks: ["迭代回顾与改进项落地", "运营指标监控与迭代规划"], milestone: "迭代复盘" },
  ],
  WATERFALL: [
    { name: "立项与可行性研究", tasks: ["编制{topic}立项报告与预算", "完成可行性评估与风险清单"], milestone: "立项获批" },
    { name: "需求规格说明", tasks: ["编写{topic}需求规格说明书", "需求基线评审与签字确认"], milestone: "需求基线冻结" },
    { name: "系统设计与架构", tasks: ["完成{topic}概要设计与详细设计", "数据库与接口契约设计评审"], milestone: "设计评审通过" },
    { name: "编码实现与集成", tasks: ["{topic}模块编码实现", "系统集成与接口联调"], milestone: "编码完成" },
    { name: "测试验收与交付", tasks: ["系统测试与缺陷修复", "验收交付与运维交接"], milestone: "交付验收" },
  ],
  LAUNCH_CAMPAIGN: [
    { name: "市场调研与定位", tasks: ["梳理{topic}目标人群与竞品", "确定核心卖点与传播主张"], milestone: "定位确认" },
    { name: "内容与素材准备", tasks: ["产出{topic}主视觉与文案素材", "准备落地页与转化路径"], milestone: "素材就绪" },
    { name: "渠道预热与投放", tasks: ["{topic}多渠道预热节奏排期", "投放素材 A/B 测试与优化"], milestone: "预热开启" },
    { name: "正式上线发布", tasks: ["{topic}全渠道同步上线", "实时监控转化与舆情"], milestone: "正式发布" },
    { name: "效果复盘与迭代", tasks: ["回收渠道数据与归因分析", "沉淀复盘报告与下轮优化"], milestone: "复盘定稿" },
  ],
};

/** 从目标中提取最多 4 个核心工作主题，避免规则引擎永远吐死板模板。 */
export function extractGoalTopics(goal: string, limit = 4): string[] {
  const cleaned = String(goal ?? "").replace(/\s+/g, " ").trim();
  const chunks = cleaned
    .split(/[，。、；：！？,;:.\n]/)
    .flatMap((part) => part.split(/(?:含|包括|覆盖|聚焦|围绕|针对)/))
    .map((part) => part.replace(/^(打造|建设|完成|实现|构建|推进|上线|交付|支持|新建)/, "").trim());
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length < 2 || chunk.length > 18 || seen.has(chunk)) continue;
    seen.add(chunk);
    topics.push(chunk);
    if (topics.length >= limit) break;
  }
  return topics;
}

export interface AiWbsRuleInput {
  goal: string;
  style: AiWbsStyle;
  baseStartDate: Date;
  durationWeeks: number;
  teamSize: number;
}

export interface AiWbsRuleOutput {
  rawNodes: unknown[];
  rationale: string;
}

/**
 * 确定性规则引擎：按风格蓝本分布阶段与任务，日期纯 UTC 平滑分布，
 * 叶子工时按周期与团队规模缩放（恒 >= 4h），里程碑落在阶段末日。
 */
export function buildRuleBasedAiWbs(input: AiWbsRuleInput): AiWbsRuleOutput {
  const anchor = toUtcDay(input.baseStartDate) ?? toUtcDay(new Date())!;
  const totalDays = Math.max(input.durationWeeks * 7, 7);
  const phases = BLUEPRINTS[input.style] ?? BLUEPRINTS.STANDARD_5_PHASE;
  const topics = extractGoalTopics(input.goal);
  const taskTotal = phases.reduce((sum, phase) => sum + phase.tasks.length, 0);
  const perLeaf = Math.min(2000, Math.max(4, Math.round((input.durationWeeks * input.teamSize * 24) / taskTotal)));
  let cursor = 0;
  const fill = (template: string) =>
    template.replace(/\{topic\}/g, topics.length > 0 ? topics[cursor++ % topics.length] : UNKNOWN_TOPIC);

  const rawNodes = phases.map((phase, index) => {
    const phaseStart = addUtcDays(anchor, Math.round((index * totalDays) / phases.length));
    const phaseEnd = addUtcDays(
      anchor,
      Math.max(Math.round((index * totalDays) / phases.length), Math.round(((index + 1) * totalDays) / phases.length) - 1)
    );
    const span = diffUtcDays(phaseEnd, phaseStart) + 1;
    const tasks = phase.tasks.map((template, taskIndex) => {
      const from = Math.round((taskIndex * span) / phase.tasks.length);
      const to = Math.max(from, Math.round(((taskIndex + 1) * span) / phase.tasks.length) - 1);
      return {
        title: fill(template), description: null, type: "TASK",
        priority: index < 2 ? "HIGH" : "MEDIUM", estimatedHours: perLeaf,
        startDate: formatUtcDayKey(addUtcDays(phaseStart, from)),
        endDate: formatUtcDayKey(addUtcDays(phaseStart, to)),
        children: [] as unknown[],
      };
    });
    return {
      title: phase.name, description: `${phase.name}阶段，含 ${phase.tasks.length} 项可执行任务`,
      type: "PHASE", priority: "MEDIUM", estimatedHours: 0,
      startDate: formatUtcDayKey(phaseStart), endDate: formatUtcDayKey(phaseEnd),
      children: [
        ...tasks,
        {
          title: fill(phase.milestone), description: null, type: "MILESTONE", priority: "URGENT",
          estimatedHours: 0, startDate: formatUtcDayKey(phaseEnd), endDate: formatUtcDayKey(phaseEnd),
          children: [] as unknown[],
        },
      ] as unknown[],
    };
  });

  const styleLabel = AI_WBS_STYLE_OPTIONS.find((option) => option.value === input.style)?.label ?? "标准五阶段";
  const rationale = `按「${styleLabel}」拆分为 ${phases.length} 个阶段、${taskTotal} 项可执行任务与 ${phases.length} 个里程碑，周期 ${input.durationWeeks} 周（约 ${totalDays} 天），按 ${input.teamSize} 人团队估算，单项任务约 ${perLeaf} 小时；聚焦主题：${topics.length > 0 ? topics.join("、") : UNKNOWN_TOPIC}。`;
  return { rawNodes, rationale };
}

