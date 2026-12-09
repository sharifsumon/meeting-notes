import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { requireAdmin } from "@/lib/admin-auth";
import { RANGES, type RangeId, usageStats, userStats } from "@/lib/admin-stats";

export const dynamic = "force-dynamic";

const num = new Intl.NumberFormat("en-US");
const minutes = (seconds: number) => num.format(Math.round(seconds / 60));
const TASKS: Record<string, string> = { transcribe: "Transcripts", notes: "Notes", translate: "Translations" };
const PROVIDERS: Record<string, string> = { gemini: "Gemini", groq: "Groq", deepgram: "Deepgram" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const asked = (await searchParams).range;
  const range: RangeId = RANGES.some((r) => r.id === asked) ? (asked as RangeId) : "30";
  const [people, usage] = await Promise.all([userStats(), usageStats(range)]);
  const { totals } = usage;

  return (
    <main className="flex w-full max-w-[1120px] flex-col gap-6 px-4 pt-7 pb-12 md:px-8">
      <div>
        <h1 className="text-[28px] font-extrabold tracking-[-0.02em]">Admin</h1>
        <p className="mt-1.5 text-[15px] text-muted">Who has signed up, and how many AI tokens and minutes of audio MinuteFlow has used.</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="section-label">Users</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          <Tile label="Registered users" value={num.format(people.total)} />
          <Tile label="New in the last 7 days" value={num.format(people.last7)} />
          <Tile label="New in the last 30 days" value={num.format(people.last30)} />
          <Tile label="Finished sign-up" value={num.format(people.consented)} note="Agreed to calendar access and recording" />
          <Tile label="Using their own Gemini key" value={num.format(people.ownKey)} />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-label">AI usage</h2>
          <div role="tablist" aria-label="Time range" className="flex flex-wrap gap-2">
            {RANGES.map((r) => {
              const on = r.id === range;
              return (
                <Link
                  key={r.id}
                  href={r.id === "30" ? "/admin" : `/admin?range=${r.id}`}
                  role="tab"
                  aria-selected={on}
                  className={`flex min-h-10 items-center rounded-full border px-4 text-sm ${
                    on ? "border-sky-200 bg-accent-soft font-semibold text-accent" : "border-line bg-white font-medium text-ink-2 hover:bg-page"
                  }`}
                >
                  {r.label}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          <Tile
            label="Tokens used"
            value={num.format(totals.inputTokens + totals.outputTokens)}
            note={`${num.format(totals.inputTokens)} in · ${num.format(totals.outputTokens)} out`}
          />
          <Tile
            label="On users' own Gemini keys"
            value={num.format(totals.ownKeyTokens)}
            note="Tokens not billed to the server's key"
          />
          <Tile label="Audio transcribed" value={`${minutes(totals.audioSeconds)} min`} note="Deepgram and Whisper, each pass" />
          <Tile label="AI requests" value={num.format(totals.requests)} />
          <Tile label="Calls recorded" value={num.format(usage.recordedCalls)} />
        </div>

        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="px-5 pt-4 text-left text-[15px] font-bold">By service and model</caption>
            <thead className="text-muted">
              <tr className="border-b border-line-soft">
                <Th>Service</Th>
                <Th>Model</Th>
                <Th>Used for</Th>
                <Th right>Requests</Th>
                <Th right>Input tokens</Th>
                <Th right>Output tokens</Th>
                <Th right>Audio (min)</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {usage.byModel.length === 0 ? (
                <EmptyRow cols={7} />
              ) : (
                usage.byModel.map((r) => (
                  <tr key={`${r.provider}/${r.model}/${r.task}`}>
                    <Td>{PROVIDERS[r.provider] ?? r.provider}</Td>
                    <Td className="font-mono text-[13px]">{r.model}</Td>
                    <Td>{TASKS[r.task] ?? r.task}</Td>
                    <Td right>{num.format(r.requests)}</Td>
                    <Td right>{num.format(r.inputTokens)}</Td>
                    <Td right>{num.format(r.outputTokens)}</Td>
                    <Td right>{r.audioSeconds ? minutes(r.audioSeconds) : "–"}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="px-5 pt-4 text-left text-[15px] font-bold">Top users</caption>
            <thead className="text-muted">
              <tr className="border-b border-line-soft">
                <Th>User</Th>
                <Th right>Calls</Th>
                <Th right>Tokens</Th>
                <Th right>Audio (min)</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {usage.byUser.length === 0 ? (
                <EmptyRow cols={4} />
              ) : (
                usage.byUser.map((u) => (
                  <tr key={u.userId ?? "deleted"}>
                    <Td>
                      {u.userId ? (
                        <>
                          <span className="font-semibold">{u.name ?? u.email}</span>
                          {u.name && <span className="block text-muted">{u.email}</span>}
                        </>
                      ) : (
                        <span className="text-muted">Deleted users</span>
                      )}
                    </Td>
                    <Td right>{num.format(u.meetings)}</Td>
                    <Td right>{num.format(u.tokens)}</Td>
                    <Td right>{u.audioSeconds ? minutes(u.audioSeconds) : "–"}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">Usage is counted from the release that added this page; calls processed before it aren&apos;t included.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-label">Newest sign-ups</h2>
        <ul className="card divide-y divide-line-soft">
          {people.latest.map((u, i) => (
            <li key={`${u.email}-${i}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="font-semibold">{u.name ?? u.email ?? "Unknown"}</span>
                {u.name && <span className="ml-2 text-muted">{u.email}</span>}
              </span>
              <span className="text-muted">
                {u.consentedAt ? "" : "Sign-up not finished · "}
                <LocalTime iso={u.createdAt.toISOString()} format="dateTime" />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="card px-5 py-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-[28px] font-extrabold tracking-[-0.02em] tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`px-5 py-2.5 font-semibold ${right ? "text-right" : ""}`}>{children}</th>;
}

function Td({ children, right, className = "" }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={`px-5 py-3 ${right ? "text-right tabular-nums" : ""} ${className}`}>{children}</td>;
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="px-5 py-4 text-muted">
        No AI usage in this range yet.
      </td>
    </tr>
  );
}
