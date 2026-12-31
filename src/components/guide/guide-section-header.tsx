export function GuideSectionHeader({
  index,
  title,
  description,
}: {
  index: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="max-w-2xl space-y-2">
      <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--primary)]">
        {index}
      </p>
      <h2 className="text-xl font-bold tracking-[-0.015em] text-[var(--foreground)]">{title}</h2>
      {description ? (
        <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{description}</p>
      ) : null}
    </div>
  );
}
