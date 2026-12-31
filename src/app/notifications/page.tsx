import { getDataset, timeAgo } from "@/lib/data";
import { PageHeader, Card, Stat, Badge, Note } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const d = await getDataset();
  const items = [...d.notifications].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const channels = [...new Set(items.map((i) => i.channel))];
  const tone = (c: string) => c === "incident" ? "bad" : c === "verification" ? "warn" : c === "report" || c === "sync" ? "good" : "info";
  return (
    <>
      <PageHeader eyebrow="Module 14 · Notifications & communication" title="Notification centre" description="Review notification records available to your account. External delivery integrations require configuration." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <Stat label="Messages recorded" value={items.length} meta="Across all channels" />
        <Stat label="Unread" value={items.filter((i) => !i.isRead).length} meta="In-app notification state" tone="warn" />
        <Stat label="Recorded channels" value={channels.length} meta={channels.join(" · ")} />
        <Stat label="Incident alerts" value={items.filter((i) => i.category === "incident").length} meta="Restricted escalation workflow" />
      </div>
      <div className="mb-4"><Note tone="accent">This log records available notifications. Push, SMS, email and USSD delivery are coming soon.</Note></div>
      <Card title="Message log" sub="Newest first · channel and recipient scope shown for each message" bodyClass="p-0">
        <div className="divide-y divide-[var(--line)]">
          {items.length === 0 && <div className="px-5 py-6 text-sm text-[var(--muted)]">No notifications available.</div>}
          {items.map((n) => (
            <div key={n.id} className="px-5 py-4 flex gap-4 hover:bg-[#211d19]">
              <div className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${n.isRead ? "bg-[var(--line-strong)]" : "bg-[var(--accent)]"}`} />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="text-[12.5px] font-semibold">{n.title}</span><Badge tone={tone(n.category)}>{n.category}</Badge><Badge tone="neutral">{n.channel}</Badge></div>
                <div className="text-[11.5px] text-[var(--ink-2)] mt-1.5 leading-relaxed">{n.body}</div>
                <div className="text-[10.5px] text-[var(--muted)] mt-2">To: {n.recipient.replaceAll("_", " ")} · {timeAgo(n.createdAt)}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
