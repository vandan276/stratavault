import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas">
      <PublicNavbar />
      <main className="min-w-0 flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
