import { redirect } from "next/navigation";
import { principal } from "../../auth-security/security";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const user = await principal();
  if (!user) redirect("/login");
  if (user.role === "auditor") redirect("/audit");
  if (user.role === "field_agent") redirect("/field");
  redirect("/overview");
}
