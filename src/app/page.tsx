import Link from "next/link";
import { getDataset, fmt } from "@/lib/data";
import { summary, partyTotals, collationBy, incidentSummary } from "@/lib/analytics";
import { Badge, Progress } from "@/components/ui";
import { Icon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const d = await getDataset();
  const s = summary(d);
  const parties = partyTotals(d);
  const states = collationBy(d, "state");
  const inc = incidentSummary(d);

  const environments = [
    {
      code: "Application A",
      title: "Field Agent Environment",
      audience: "Registered agents & observers",
      href: "/field",
      cta: "Open field console",
      icon: "field",
      summary: "Offline-first polling unit data collection with local browser queuing (not encrypted at rest), EC8A sheet capture, GPS coordinates, incident reporting and idempotent sync.",
      points: ["Works without internet connectivity", "Unique client IDs prevent duplicates", "USSD & SMS alternative reporting channel"],
    },
    {
      code: "Application B",
      title: "Verification & Administration",
      audience: "Verification officers & coordinators",
      href: "/verification",
      cta: "Open verification queue",
      icon: "verification",
      summary: "Structured human review comparing agent entries against AI-extracted document figures, automated reconciliation checks and role-scoped access control.",
      points: ["Separation of duties enforced", "Disputed records preserved for audit", "10 scoped roles across Nigeria's hierarchy"],
    },
    {
      code: "Application C",
      title: "Situation Room Intelligence",
      audience: "Analysts & situation room managers",
      href: "/overview",
      cta: "Enter situation room",
      icon: "overview",
      summary: "Central command dashboard uniting deterministic collation, geospatial coverage mapping, incident response, statistical scenarios and conversational AI.",
      points: ["Approved-only mathematical collation", "Three separated analytical layers", "Audit-ready CSV & situation reports"],
    },
  ];

  const capabilities = [
    {
      href: "/results",
      icon: "results",
      title: "Deterministic Results Collation",
      stat: `${fmt(s.aggregatedPUs)} approved units`,
      tone: "good",
      desc: "Automatic aggregation across polling unit, ward, LGA, state and national levels using pure arithmetic — distinguishing missing results from zero votes.",
    },
    {
      href: "/verification",
      icon: "submissions",
      title: "AI Result Sheet Extraction",
      stat: `${fmt(s.ocrCount)} OCR extractions`,
      tone: "info",
      desc: "Hybrid OCR and computer vision reads uploaded EC8A sheets, flags discrepancies against manual entry and routes low-confidence fields to human officers.",
    },
    {
      href: "/geospatial",
      icon: "geo",
      title: "Geospatial & GPS Validation",
      stat: `${fmt(s.gpsRecords)} GPS records`,
      tone: "good",
      desc: "Validates agent submission coordinates against registered polling unit boundaries while treating location discrepancies as confidential review triggers.",
    },
    {
      href: "/field",
      icon: "field",
      title: "Offline-First Synchronisation",
      stat: `${fmt(s.syncRecords)} synced queues`,
      tone: "neutral",
      desc: "Agents capture results, photos and incidents offline; when connectivity returns, background queues sync with server acknowledgements and duplicate protection.",
    },
    {
      href: "/incidents",
      icon: "incidents",
      title: "Incident & Emergency Desk",
      stat: `${fmt(inc.open)} open cases`,
      tone: inc.critical > 0 ? "bad" : "warn",
      desc: "Structured classification across eight incident categories with acknowledgement workflows, response history and restricted protection of individual locations.",
    },
    {
      href: "/assistant",
      icon: "assistant",
      title: "AI Situation Room Assistant",
      stat: "Read-only queries",
      tone: "info",
      desc: "Natural-language interrogation over controlled database APIs for LGA coverage, verification bottlenecks and situation summaries — zero write permissions.",
    },
  ];

  const dataLayers = [
    {
      step: "01",
      title: "Original submission",
      desc: "Field entries, EC8A photographs and GPS observations are stored immutably on receipt. Corrections are recorded as separate events.",
    },
    {
      step: "02",
      title: "AI document extraction",
      desc: "OCR outputs and confidence scores assist verification officers by highlighting mismatches — they never become verified results automatically.",
    },
    {
      step: "03",
      title: "Verified collation",
      desc: "Only human-reviewed submissions approved for aggregation enter ward, LGA, state and national totals via deterministic calculation.",
    },
    {
      step: "04",
      title: "Statistical scenarios",
      desc: "Completeness and weighted scenario estimates are visually isolated with sample coverage, assumptions and uncertainty intervals.",
    },
  ];

  const pipeline = [
    { stage: "01 · Capture", title: "Field & Telecom Channels", items: ["Offline Mobile App", "Web Portal", "USSD / SMS Gateway"] },
    { stage: "02 · Protect", title: "Security & API Gateway", items: ["RBAC & MFA", "Idempotent Sync IDs", "Encrypted Storage"] },
    { stage: "03 · Verify", title: "AI Assist & Human Review", items: ["EC8A OCR Extraction", "Reconciliation Checks", "Officer Sign-Off"] },
    { stage: "04 · Analyse", title: "Situation Room & Audit", items: ["Deterministic Collation", "GIS & Incident Desk", "SHA-256 Audit Trail"] },
  ];

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur border-b border-[var(--line)]">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-[8px] bg-[var(--accent)] flex items-center justify-center">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinejoin="round">
                <path d="M4 5h16v14H4z" />
                <path d="m8 12 3 3 5-6" />
              </svg>
            </div>
            <div>
              <div className="text-[15px] font-semibold tracking-[-0.03em] leading-none text-[var(--ink)]">BallotWatch</div>
              <div className="text-[9px] uppercase tracking-[0.16em] text-[var(--muted)] mt-1">ERMC-SRIS Platform</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-[12.5px] font-medium text-[var(--ink-2)]">
            <a href="#environments" className="hover:text-[var(--ink)] transition-colors">Environments</a>
            <a href="#capabilities" className="hover:text-[var(--ink)] transition-colors">Capabilities</a>
            <a href="#safeguards" className="hover:text-[var(--ink)] transition-colors">Safeguards</a>
            <a href="#architecture" className="hover:text-[var(--ink)] transition-colors">Architecture</a>
            <Link href="/audit" className="hover:text-[var(--ink)] transition-colors">Audit Trail</Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link href="/field" className="btn hidden sm:inline-flex">
              <Icon name="field" size={14} /> Field console
            </Link>
            <Link href="/overview" className="btn btn-primary">
              Enter Situation Room <Icon name="arrow" size={14} />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[var(--line)] bg-white">
        <div
          className="absolute inset-0 pointer-events-none opacity-60"
          style={{
            backgroundImage: "radial-gradient(#d4dfd9 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.45), transparent 85%)",
          }}
        />
        <div className="relative max-w-[1240px] mx-auto px-5 sm:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Editorial Copy */}
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#cde3d8] bg-[#eff7f3] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] mb-6">
                <span className="live-dot" />
                <span>Election Results Management, Collation &amp; Situation Room Intelligence</span>
              </div>

              <h1 className="text-[clamp(2.15rem,4.3vw,3.35rem)] font-semibold tracking-[-0.04em] leading-[1.06] text-[var(--ink)]">
                Transparent election collation, built for verification and audit.
              </h1>

              <p className="mt-5 text-[15px] leading-[1.68] text-[var(--ink-2)] max-w-[540px]">
                BallotWatch is an integrated, offline-capable platform for polling unit data collection, AI-assisted result sheet extraction, structured human verification, geospatial validation and situation room intelligence.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/overview" className="btn btn-primary !px-5 !py-2.5 !text-[13px]">
                  Open Situation Room <Icon name="arrow" size={15} />
                </Link>
                <Link href="/field" className="btn !px-5 !py-2.5 !text-[13px]">
                  <Icon name="field" size={15} /> Try Offline Field Console
                </Link>
                <Link href="/assistant" className="btn !px-4 !py-2.5 !text-[13px]">
                  <Icon name="assistant" size={15} /> Ask AI Assistant
                </Link>
              </div>

              <div className="mt-9 pt-7 border-t border-[var(--line)] grid grid-cols-3 gap-4 max-w-[500px]">
                <div>
                  <div className="text-[20px] font-semibold tracking-[-0.03em] tnum text-[var(--ink)]">{fmt(s.totalPUs)}</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">Registered polling units</div>
                </div>
                <div>
                  <div className="text-[20px] font-semibold tracking-[-0.03em] tnum text-[var(--ink)]">15 modules</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">Integrated ERMC-SRIS</div>
                </div>
                <div>
                  <div className="text-[20px] font-semibold tracking-[-0.03em] tnum text-[var(--ink)]">SHA-256</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">Hash-chained audit log</div>
                </div>
              </div>
            </div>

            {/* Live Situation Room Preview Panel */}
            <div className="lg:col-span-6">
              <div className="card overflow-hidden shadow-[0_18px_50px_rgba(17,29,27,0.08)]">
                <div className="bg-[var(--navy)] text-white px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="live-dot shrink-0" />
                    <span className="text-[12px] font-semibold truncate">2026 National Collation Simulation</span>
                  </div>
                  <span className="mono text-[10px] text-[#8fb2a4] shrink-0">LIVE POSTGRESQL DATA</span>
                </div>

                <div className="p-5 sm:p-6 space-y-5 bg-white">
                  {/* Coverage header */}
                  <div>
                    <div className="flex items-baseline justify-between mb-2">
                      <span className="eyebrow">National reporting coverage</span>
                      <span className="text-[22px] font-semibold tnum tracking-[-0.03em] text-[var(--ink)]">{s.coverage.toFixed(1)}%</span>
                    </div>
                    <Progress value={s.coverage} height={8} />
                    <div className="flex justify-between text-[11px] text-[var(--muted)] mt-1.5">
                      <span>{fmt(s.reportingPUs)} of {fmt(s.totalPUs)} polling units reported</span>
                      <span>{fmt(s.missingPUs)} awaiting submission</span>
                    </div>
                  </div>

                  {/* Mini KPI Row */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-lg border border-[var(--line)] bg-[#fbfcfb] p-3">
                      <div className="eyebrow text-[9.5px]">Approved</div>
                      <div className="text-[19px] font-semibold tnum text-[var(--accent)] mt-1">{fmt(s.includedApproved)}</div>
                      <div className="text-[10px] text-[var(--muted)] mt-0.5">In collation</div>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-[#fbfcfb] p-3">
                      <div className="eyebrow text-[9.5px]">In review</div>
                      <div className="text-[19px] font-semibold tnum text-[var(--amber)] mt-1">{fmt(s.pending)}</div>
                      <div className="text-[10px] text-[var(--muted)] mt-0.5">Human queue</div>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-[#fbfcfb] p-3">
                      <div className="eyebrow text-[9.5px]">Verified votes</div>
                      <div className="text-[19px] font-semibold tnum text-[var(--ink)] mt-1">{fmt(s.votes)}</div>
                      <div className="text-[10px] text-[var(--muted)] mt-0.5">Approved only</div>
                    </div>
                  </div>

                  {/* Verified party distribution */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="eyebrow">Verified collation by party</span>
                      <Badge tone="good" dot>Layer 1 · Actual</Badge>
                    </div>
                    <div className="space-y-2.5">
                      {parties.map((p) => (
                        <div key={p.partyId}>
                          <div className="flex items-center justify-between text-[11.5px] mb-1">
                            <span className="flex items-center gap-2 font-semibold text-[var(--ink)]">
                              <span className="w-2 h-2 rounded-[2px]" style={{ background: p.color }} />
                              {p.abbreviation}
                              <span className="font-normal text-[var(--muted)] hidden sm:inline">{p.name}</span>
                            </span>
                            <span className="tnum">
                              <strong className="text-[var(--ink)]">{fmt(p.votes)}</strong>
                              <span className="text-[var(--muted)] ml-1.5">{p.share.toFixed(1)}%</span>
                            </span>
                          </div>
                          <div className="bar-track" style={{ height: 5 }}>
                            <div className="bar-fill" style={{ width: `${p.share}%`, background: p.color }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* State coverage chips */}
                  <div className="pt-4 border-t border-[var(--line)] grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {states.map((st) => (
                      <div key={st.id} className="rounded-md border border-[var(--line)] px-2.5 py-2">
                        <div className="text-[11px] font-semibold text-[var(--ink)] truncate">{st.name}</div>
                        <div className="text-[10.5px] text-[var(--muted)] tnum mt-0.5">{st.coverage.toFixed(0)}% · {st.approved} ok</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="px-5 py-3 bg-[#f8faf9] border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--muted)]">
                  <span>Independent observation simulation · Not an official INEC result</span>
                  <Link href="/results" className="font-semibold text-[var(--accent)] hover:underline">Inspect collation →</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Operational Environments */}
      <section id="environments" className="max-w-[1240px] mx-auto w-full px-5 sm:px-8 py-16 sm:py-20">
        <div className="max-w-2xl mb-10">
          <div className="eyebrow eyebrow-accent mb-2">One integrated platform</div>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.035em] leading-tight text-[var(--ink)]">
            Three operational environments, one auditable source of truth.
          </h2>
          <p className="mt-3 text-[13.5px] text-[var(--ink-2)] leading-relaxed">
            Built to scale seamlessly from a single polling unit or LGA pilot to full state-wide and national monitoring across Nigeria&apos;s administrative hierarchy.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {environments.map((env) => (
            <div key={env.code} className="card p-6 flex flex-col justify-between hover:border-[#b9cbc2] transition-colors">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                    <Icon name={env.icon} size={19} />
                  </div>
                  <span className="eyebrow text-[9.5px]">{env.code}</span>
                </div>
                <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--ink)]">{env.title}</h3>
                <div className="text-[11.5px] font-medium text-[var(--accent)] mt-1">{env.audience}</div>
                <p className="text-[12.5px] text-[var(--ink-2)] leading-relaxed mt-3">{env.summary}</p>
                <div className="hairline my-5" />
                <ul className="space-y-2.5 text-[12px] text-[var(--ink-2)]">
                  {env.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <Icon name="check" size={14} className="text-[var(--accent)] mt-0.5 shrink-0" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-[var(--line)]">
                <Link href={env.href} className="text-[12.5px] font-semibold text-[var(--accent)] inline-flex items-center gap-1.5 hover:gap-2.5 transition-all">
                  {env.cta} <Icon name="arrow" size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="capabilities" className="bg-white border-y border-[var(--line)]">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <div className="eyebrow eyebrow-accent mb-2">Core software modules</div>
              <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.035em] leading-tight text-[var(--ink)]">
                Engineered for accuracy under real-world field conditions.
              </h2>
            </div>
            <Link href="/overview" className="btn">
              Explore all 15 modules <Icon name="arrow" size={14} />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {capabilities.map((cap) => (
              <Link
                key={cap.title}
                href={cap.href}
                className="group card p-5 hover:border-[var(--accent)] hover:shadow-[0_8px_24px_rgba(15,107,87,0.06)] transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="w-9 h-9 rounded-md bg-[#f2f6f4] text-[var(--ink)] group-hover:bg-[var(--accent)] group-hover:text-white transition-colors flex items-center justify-center">
                      <Icon name={cap.icon} size={17} />
                    </div>
                    <Badge tone={cap.tone}>{cap.stat}</Badge>
                  </div>
                  <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                    {cap.title}
                  </h3>
                  <p className="text-[12.5px] text-[var(--ink-2)] leading-relaxed mt-2">{cap.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-between text-[11.5px] font-semibold text-[var(--ink-2)] group-hover:text-[var(--accent)]">
                  <span>Open module</span>
                  <Icon name="arrow" size={13} />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Integrity & Data Separation Band */}
      <section id="safeguards" className="bg-[var(--navy)] text-[#d4e0db]">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="eyebrow text-[#6fd0ab] mb-2">Credibility &amp; data provenance</div>
              <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.035em] leading-tight text-white">
                Strict separation between observation, verification and projection.
              </h2>
              <p className="mt-4 text-[13.5px] leading-relaxed text-[#a8bcb4]">
                Every submission preserves its full lineage. AI assists with extraction and natural-language reporting, while deterministic mathematics and human verification officers remain the sole authority for collation.
              </p>

              <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.04] p-4 text-[12px] leading-relaxed text-[#b7cbc3]">
                <strong className="text-white block mb-1">Legal &amp; institutional independence</strong>
                BallotWatch is an independent, technically auditable election monitoring and collation platform designed with Nigeria Data Protection Act 2023 safeguards. It is not an official INEC system and does not replace official result certification.
              </div>

              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link href="/audit" className="btn !bg-[var(--accent)] !border-[var(--accent)] !text-white hover:!bg-[#0c5847]">
                  Inspect SHA-256 Audit Trail <Icon name="arrow" size={14} />
                </Link>
                <Link href="/analytics" className="btn !bg-transparent !border-white/20 !text-white hover:!bg-white/10">
                  Review Methodology
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {dataLayers.map((layer) => (
                <div key={layer.step} className="rounded-xl border border-white/10 bg-white/[0.035] p-5">
                  <div className="mono text-[11px] font-semibold text-[#6fd0ab] mb-2">LAYER {layer.step}</div>
                  <h3 className="text-[15px] font-semibold text-white tracking-[-0.015em]">{layer.title}</h3>
                  <p className="mt-2 text-[12px] leading-relaxed text-[#a8bcb4]">{layer.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Pipeline */}
      <section id="architecture" className="max-w-[1240px] mx-auto w-full px-5 sm:px-8 py-16 sm:py-20">
        <div className="max-w-2xl mb-10">
          <div className="eyebrow eyebrow-accent mb-2">Modular system architecture</div>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.035em] leading-tight text-[var(--ink)]">
            From polling unit capture to audited national collation.
          </h2>
          <p className="mt-3 text-[13.5px] text-[var(--ink-2)] leading-relaxed">
            Modular components let teams upgrade OCR models, add telecommunications gateways or scale database read replicas without rebuilding the core platform.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {pipeline.map((p, idx) => (
            <div key={p.stage} className="card p-5 relative">
              <div className="flex items-center justify-between mb-3">
                <span className="eyebrow eyebrow-accent">{p.stage}</span>
                {idx < pipeline.length - 1 && (
                  <span className="hidden lg:inline-flex text-[var(--muted)]">
                    <Icon name="arrow" size={14} />
                  </span>
                )}
              </div>
              <h3 className="text-[14.5px] font-semibold text-[var(--ink)] mb-3">{p.title}</h3>
              <ul className="space-y-2 text-[12px] text-[var(--ink-2)]">
                {p.items.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="max-w-[1240px] mx-auto w-full px-5 sm:px-8 pb-16 sm:pb-20">
        <div className="card p-8 sm:p-10 bg-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-xl">
            <div className="eyebrow eyebrow-accent mb-2">Interactive demonstration ready</div>
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
              Explore the live BallotWatch simulation environment.
            </h2>
            <p className="mt-2 text-[13px] text-[var(--ink-2)] leading-relaxed">
              Switch roles in the header to test separation of duties, submit offline polling unit results in the Field Console, approve cases in the Verification Queue and query the Situation Room Assistant.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link href="/overview" className="btn btn-primary !px-5 !py-2.5 !text-[13px]">
              Launch Situation Room <Icon name="arrow" size={14} />
            </Link>
            <Link href="/reports" className="btn !px-4 !py-2.5 !text-[13px]">
              <Icon name="reports" size={14} /> Reports &amp; Exports
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-[var(--line)] bg-white">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 pb-8 border-b border-[var(--line)] text-[12px]">
            <div className="col-span-2 sm:col-span-1">
              <div className="flex items-center gap-2 font-semibold text-[14px] text-[var(--ink)]">
                <span className="w-6 h-6 rounded-[6px] bg-[var(--accent)] inline-flex items-center justify-center">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2"><path d="M4 5h16v14H4z" /><path d="m8 12 3 3 5-6" /></svg>
                </span>
                BallotWatch
              </div>
              <p className="text-[11.5px] text-[var(--muted)] mt-2.5 leading-relaxed">
                Election Results Management, Collation &amp; Situation Room Intelligence System (ERMC-SRIS).
              </p>
            </div>
            <div>
              <div className="eyebrow mb-3">Situation Room</div>
              <ul className="space-y-2 text-[var(--ink-2)]">
                <li><Link href="/overview" className="hover:text-[var(--accent)]">Election Overview</Link></li>
                <li><Link href="/results" className="hover:text-[var(--accent)]">Results Collation</Link></li>
                <li><Link href="/analytics" className="hover:text-[var(--accent)]">Analytics &amp; Projections</Link></li>
                <li><Link href="/assistant" className="hover:text-[var(--accent)]">AI Assistant</Link></li>
              </ul>
            </div>
            <div>
              <div className="eyebrow mb-3">Field &amp; Verification</div>
              <ul className="space-y-2 text-[var(--ink-2)]">
                <li><Link href="/field" className="hover:text-[var(--accent)]">Field Agent Console</Link></li>
                <li><Link href="/submissions" className="hover:text-[var(--accent)]">Submissions Register</Link></li>
                <li><Link href="/verification" className="hover:text-[var(--accent)]">Verification Queue</Link></li>
                <li><Link href="/polling-units" className="hover:text-[var(--accent)]">Polling Unit Directory</Link></li>
              </ul>
            </div>
            <div>
              <div className="eyebrow mb-3">Intelligence &amp; Governance</div>
              <ul className="space-y-2 text-[var(--ink-2)]">
                <li><Link href="/geospatial" className="hover:text-[var(--accent)]">Geospatial &amp; GPS</Link></li>
                <li><Link href="/incidents" className="hover:text-[var(--accent)]">Incident Desk</Link></li>
                <li><Link href="/reports" className="hover:text-[var(--accent)]">Report Generation</Link></li>
                <li><Link href="/audit" className="hover:text-[var(--accent)]">Audit Trail</Link></li>
              </ul>
            </div>
          </div>
          <div className="pt-6 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--muted)]">
            <span>BallotWatch · Independent election observation &amp; situation room platform</span>
            <span>Simulated demonstration figures · Not an official INEC system</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
