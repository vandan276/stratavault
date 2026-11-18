import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { isAdminSession } from "@/lib/auth/rbac";
import { AdminShell } from "@/components/layout/admin-shell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (!isAdminSession(session)) {
    redirect("/dashboard");
  }

  return (
    <AdminShell
      user={{
        userId: session.userId,
        email: session.email,
        fullName: session.fullName,
        primaryRole: session.primaryRole,
        roles: session.roles,
      }}
    >
      {children}
    </AdminShell>
  );
}
