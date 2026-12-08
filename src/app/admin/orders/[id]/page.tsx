import { redirect } from "next/navigation";
import { getAdminSession } from "@/server/auth/session";
import { hasPermission } from "@/server/permissions/rbac";
import AdminOrderDetailClient from "@/components/admin/AdminOrderDetailClient";

export const dynamic = "force-dynamic";

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (!hasPermission(session.role, "orders:read")) redirect("/admin");

  const { id } = await params;
  return <AdminOrderDetailClient orderId={id} session={session} />;
}
