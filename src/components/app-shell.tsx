"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { permits, type Permission } from "../../auth-security/permissions";
import { Icon } from "@/components/icons";

type NavItem = { href: string; label: string; icon: string };
const GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Situation room", items: [
    { href: "/overview", label: "Overview", icon: "overview" },
    { href: "/results", label: "Results collation", icon: "results" },
    { href: "/analytics", label: "Analytics & scenarios", icon: "analytics" },
    { href: "/assistant", label: "AI assistant", icon: "assistant" },
  ] },
  { label: "Operations", items: [
    { href: "/submissions", label: "Submissions", icon: "submissions" },
    { href: "/verification", label: "Verification queue", icon: "verification" },
    { href: "/polling-units", label: "Polling units", icon: "units" },
    { href: "/agents", label: "Agents & roles", icon: "agents" },
    { href: "/field", label: "Field console", icon: "field" },
  ] },
  { label: "Intelligence", items: [
    { href: "/geospatial", label: "Geospatial", icon: "geo" },
    { href: "/incidents", label: "Incidents", icon: "incidents" },
    { href: "/reports", label: "Reports", icon: "reports" },
    { href: "/notifications", label: "Notifications", icon: "bell" },
    { href: "/audit", label: "Audit logs", icon: "audit" },
    { href: "/settings", label: "Settings", icon: "settings" },
  ] },
];



export function AppShell({ children, role, name, election, notifications }: { children: ReactNode; role: string; name: string; election: { selectedElectionId: string | null; elections: { id: string; title: string; active: boolean }[] }; notifications: { id: string; title: string; body: string; createdAt: string }[] }) {
  const pathname = usePathname();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [clock, setClock] = useState("");
  const [electionBusy, setElectionBusy] = useState(false);
  const [electionError, setElectionError] = useState("");

  const signOut = async () => {
    await fetch("/api/session", { method: "DELETE" });
    window.location.replace(new URL("/login", window.location.origin).href);
  };

  const changeElection = async (id: string) => {
    setElectionBusy(true);
    setElectionError("");
    try {
      const response = await fetch("/api/election", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ electionId: id }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Unable to change election.");
      window.location.reload();
    } catch (error) {
      setElectionError(error instanceof Error ? error.message : "Unable to change election.");
      setElectionBusy(false);
    }
  };


  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Africa/Lagos" }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { const timer=setTimeout(()=>{setMobileOpen(false);setShowNotifs(false);},0); return ()=>clearTimeout(timer); }, [pathname]);

  if (pathname === "/") return <>{children}</>;

  const current = GROUPS.flatMap((g) => g.items).find((i) => i.href === pathname)?.label ?? "Situation Room";


  return (
    <div className="min-h-screen">
      {mobileOpen && <div className="fixed inset-0 bg-black/65 z-30 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 shell-sidebar text-[var(--ink-2)] flex flex-col transition-transform duration-200 ${collapsed ? "lg:w-[68px] w-[236px]" : "w-[236px]"} ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <Link href="/" className="h-[62px] flex items-center gap-2.5 px-[18px] border-b border-white/8 shrink-0 hover:bg-white/[0.03] transition-colors">
          <div className="w-7 h-7 rounded-[7px] shell-brand-mark flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 5h16v14H4z"/><path d="m8 12 3 3 5-6"/></svg>
          </div>
          <div className={collapsed ? "lg:hidden" : ""}>
            <div className="text-[14px] font-semibold tracking-[-0.03em] text-white leading-tight">BallotWatch</div>
            <div className="text-[9px] uppercase tracking-[0.16em] text-[#a79a8f] mt-0.5">Situation Room</div>
          </div>
        </Link>

        <nav className="flex-1 overflow-y-auto py-4 px-2.5 scroll-thin">
          {GROUPS.map(g=>({...g,items:g.items.filter(item=>{ const permission:Permission=item.href==="/field"?"submit":item.href==="/verification"?"verify":item.href==="/audit"?"audit":item.href==="/agents"||item.href==="/settings"?"agents":item.href==="/reports"?"report":"read"; return permits(role,permission); })})).filter(g=>g.items.length>0).map((g) => (
            <div key={g.label} className="mb-5">
              <div className={`eyebrow text-[9.5px] text-[#95877c] px-2.5 mb-2 ${collapsed ? "lg:hidden" : ""}`}>{g.label}</div>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link key={item.href} href={item.href} title={item.label} className={`flex items-center gap-2.5 rounded-[6px] px-2.5 py-[8px] text-[12.5px] transition-colors ${active ? "bg-[#352116] text-[#ff914e] font-semibold" : "text-[#bcb3aa] hover:bg-white/5 hover:text-white"}`}>
                      <span className={`shrink-0 ${active ? "text-[#ff7626]" : ""}`}><Icon name={item.icon} size={15} /></span>
                      <span className={collapsed ? "lg:hidden" : ""}>{item.label}</span>
                      {active && <span className={`ml-auto w-1 h-1 rounded-full bg-[#ff7626] ${collapsed ? "lg:hidden" : ""}`} />}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`px-4 py-3.5 border-t border-white/8 ${collapsed ? "lg:hidden" : ""}`}>
          <div className="flex items-center gap-2 text-[10px] text-[#a79a8f]"><span className="live-dot" /> Independent platform</div>
          <div className="text-[10px] text-[#95877c] mt-1.5 leading-relaxed">Independent observation platform. Not an official INEC system.</div>
          <button className="mt-3 text-xs text-[var(--accent)]" onClick={() => void signOut()}>Sign out</button>
        </div>
      </aside>

      <div className={`min-h-screen flex flex-col transition-[margin] duration-200 ${collapsed ? "lg:ml-[68px]" : "lg:ml-[236px]"}`}>
        <header className="shell-header sticky top-0 z-20 border-b border-[var(--line)] h-[62px] flex items-center justify-between px-4 sm:px-6 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button className="shell-action inline-flex items-center justify-center lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Icon name="menu" size={18} /></button>
            <button className="p-1.5 -ml-1 text-[var(--muted)] hidden lg:block hover:text-[var(--ink)]" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle navigation"><Icon name="menu" size={17} /></button>
            <div className="hidden sm:flex items-center gap-2 text-[12px] text-[var(--muted)] whitespace-nowrap">
              <span>ERMC-SRIS</span><Icon name="chevron" size={11} /><span className="text-[var(--ink)] font-semibold">{current}</span>
            </div>
            <span className="sm:hidden text-[13px] font-semibold truncate">{current}</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden xl:flex items-center gap-2 text-[11px] text-[var(--ink-2)] border border-[var(--line)] rounded-md px-2.5 py-1.5">
              <span className="live-dot" /><span className="font-medium">Live session</span><span className="mono text-[var(--muted)]">{clock} WAT</span>
            </div>
            <div className="hidden sm:flex items-center gap-2 border border-[var(--line)] rounded-full px-2.5 py-[5px]">
              <span className="eyebrow text-[9px]">Signed in as</span>
              <span className="text-xs font-semibold hidden sm:inline">{role.replaceAll("_"," ")}</span><button className="text-[11px] text-[var(--ink-2)] hover:text-[var(--accent)]" onClick={() => void signOut()}>Sign out</button>
            </div>
            <div className="relative">
              <button className="shell-action inline-flex items-center justify-center relative" onClick={() => setShowNotifs(!showNotifs)} aria-label="Notifications">
                <Icon name="bell" size={16} />
                <span className="absolute -top-1 -right-1 w-[15px] h-[15px] rounded-full bg-[var(--accent)] text-[#160b05] text-[9px] font-bold flex items-center justify-center">{notifications.length}</span>
              </button>
              {showNotifs && (
                <div className="absolute right-0 mt-2 w-[310px] max-h-[370px] overflow-y-auto card shadow-lg z-50 scroll-thin">
                  <div className="card-head"><div className="card-title">Notification centre</div><Link href="/notifications" className="text-[11px] font-semibold text-[var(--accent)]">View all</Link></div>
                  {notifications.length === 0 && <div className="px-4 py-3 text-[12px] text-[var(--muted)]">No recent notifications.</div>}
                  {notifications.slice(0, 5).map((n) => (
                    <div key={n.id} className="px-4 py-3 border-b border-[var(--line)] last:border-0">
                      <div className="text-[12px] font-semibold">{n.title}</div>
                      <div className="text-[11px] text-[var(--ink-2)] mt-1 leading-relaxed">{n.body}</div>
                      <div className="text-[10px] text-[var(--muted)] mt-1.5">{new Date(n.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })} WAT</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-full bg-[#352116] text-[var(--accent)] flex items-center justify-center text-[11px] font-bold border border-[#684326]" aria-label={name}>{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</div>
          </div>
        </header>
        <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--line)] bg-[var(--canvas)] flex flex-wrap items-center gap-3">
          <label htmlFor="global-election" className="eyebrow">Election context</label>
          <select id="global-election" className="select !w-auto max-w-full !py-1.5" value={election.selectedElectionId ?? ""} disabled={electionBusy || !election.elections.length} onChange={e => void changeElection(e.target.value)}>
            {election.elections.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
          {electionError && <span role="alert" className="text-sm text-[var(--red)]">{electionError}</span>}
        </div>
        <main className="shell-main flex-1 px-4 sm:px-6 py-6 max-w-[1600px] w-full mx-auto">{children}</main>
        <footer className="shell-footer px-6 py-4 border-t border-[var(--line)] text-[10.5px] text-[var(--muted)] flex flex-wrap gap-x-4 gap-y-1 justify-between">
          <span>BallotWatch · Election Results Management, Collation &amp; Situation Room Intelligence</span>
          <span>Independent monitoring · Figures require verification</span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Quick navigation">
        {([
          { href: "/overview", label: "Home", icon: "overview", permission: "read" },
          { href: "/results", label: "Results", icon: "results", permission: "read" },
          { href: "/assistant", label: "Assistant", icon: "assistant", permission: "read", central: true },
          { href: "/incidents", label: "Incidents", icon: "incidents", permission: "read" },
          { href: "/field", label: "Field", icon: "field", permission: "submit" },
          { href: "/audit", label: "Audit", icon: "audit", permission: "audit" },
        ] as const).filter(item => permits(role, item.permission)).map(item => (
          <Link key={item.href} href={item.href} className="mobile-nav-item" aria-current={pathname.startsWith(item.href) ? "page" : undefined}>
            <span className={"central" in item ? "mobile-nav-center" : ""}><Icon name={item.icon} size={19} /></span>
            <span>{item.label}</span>
          </Link>
        ))}
        <button className="mobile-nav-item" onClick={() => setMobileOpen(true)} aria-label="More navigation options"><Icon name="menu" size={19} /><span>More</span></button>
      </nav>
    </div>
  );
}
