import type { ReactNode } from "react";
import { StaffShell } from "@/components/staff-shell";

export default function CashierLayout({ children }: { children: ReactNode }) {
  return <StaffShell>{children}</StaffShell>;
}
