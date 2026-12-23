import type { ReactNode } from "react";

export function StaffPageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
          {eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl font-medium text-primary lg:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 text-sm text-muted">{description}</p>
        ) : null}
      </div>
      {children}
    </header>
  );
}
