import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { PortalShell } from "@/components/layout/portal-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <PortalShell
      user={{
        userId: session.userId,
        email: session.email,
        fullName: session.fullName,
        kycStatus: session.kycStatus,
        mfaEnabled: session.mfaEnabled,
        emailVerified: session.emailVerified,
        roles: session.roles,
      }}
    >
      {children}
    </PortalShell>
  );
}
