import {
  GitBranch,
  LayoutGrid,
  LineChart,
  ListTree,
  LockKeyhole,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { SITE_CONFIG } from "@/lib/site-config";

const CAPABILITIES = [
  {
    icon: ListTree,
    title: "全屏 WBS · 甘特 · 看板",
    description:
      "F 键一键全屏专注，WBS 树表、甘特与看板三视图联动；支持模板导入与跨项目复制，CPM 关键路径自动计算。",
    tag: "排期与执行",
  },
  {
    icon: LineChart,
    title: "双口径 EVM 与反西瓜门禁",
    description:
      "已批与含待批双口径 AC / CPI 实时核算，绩效严重偏差时禁止无理由报绿，让成本真相提前暴露。",
    tag: "经营真相",
  },
  {
    icon: ShieldCheck,
    title: "五道企业治理硬红线",
    description:
      "立项门禁、预算帽特批、冻结基线与变更审批、结项三项清零、终态写锁，系统刚性执行并全程留痕。",
    tag: "治理刚性",
  },
  {
    icon: Timer,
    title: "分片工时与行级财务关账",
    description:
      "按项目分片审批、严禁自审，获批费率快照与行级跨期关账锁，保证每一笔人力成本可追溯。",
    tag: "成本核算",
  },
  {
    icon: LockKeyhole,
    title: "6 级 RBAC 与多表审计导出",
    description:
      "空间与项目成员双层权限隔离，全链路审计日志可检索，RFC 4180 防注入导出守护数据边界。",
    tag: "安全与审计",
  },
  {
    icon: LayoutGrid,
    title: "个人专注 + 企业治理双空间",
    description:
      "一套界面兼顾今日待办、周日程与企业级复杂项目群，个人与企业数据彻底隔离、互不串扰。",
    tag: "双空间协同",
  },
] as const;

export function HomeCapabilitiesBento() {
  return (
    <section id="capabilities" className="scroll-mt-20 border-t border-[var(--border)]">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] shadow-[var(--shadow-sm)]">
            <GitBranch className="h-3 w-3 text-[var(--primary)]" />
            核心能力
          </span>
          <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-[var(--foreground)] sm:text-4xl">
            为经营决策与一线交付而生的六项硬核能力
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-[1.7] text-[var(--muted-foreground)]">
            {SITE_CONFIG.companyName}将企业级项目组合管理（PPM）的治理规则沉淀进系统底层，而不是停留在制度文档里。
          </p>
        </div>

        <div className="orbit-stagger mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="surface-interactive flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--primary)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-[11px] tracking-wide text-[var(--subtle-foreground)]">
                    {item.tag}
                  </span>
                </div>
                <h3 className="mt-5 text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                  {item.title}
                </h3>
                <p className="mt-2 text-[13px] leading-[1.7] text-[var(--muted-foreground)]">
                  {item.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
