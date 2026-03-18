import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import axios from "axios";
import "./Dashboard.css";

const API = import.meta.env.VITE_API_URL;
const H   = () => ({ Authorization: `Bearer ${localStorage.getItem("inferx_token")}` });

function StatCard({ label, value, sub, accent = "#5b8ef0" }) {
  return (
    <div className="sc" style={{ "--accent": accent }}>
      <span className="sc-val">{value}</span>
      <span className="sc-label">{label}</span>
      {sub && <span className="sc-sub">{sub}</span>}
    </div>
  );
}

function Bar({ label, value, max, color }) {
  const w = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="mb">
      <div className="mb-top">
        <span className="mb-label">{label}</span>
        <span className="mb-val">{value.toLocaleString()}</span>
      </div>
      <div className="mb-track">
        <div className="mb-fill" style={{ width: `${w}%`, background: color }} />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser]       = useState(null);
  const [stats, setStats]     = useState(null);
  const [history, setHistory] = useState([]);
  const [cache, setCache]     = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try { setUser(JSON.parse(localStorage.getItem("inferx_user"))); } catch {}
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const [s, h, c] = await Promise.all([
        axios.get(`${API}/api/history/stats`, { headers: H() }),
        axios.get(`${API}/api/history`,       { headers: H() }),
        axios.get(`${API}/api/infer/stats`,   { headers: H() }).catch(() => ({ data: null })),
      ]);
      setStats(s.data); setHistory(h.data); setCache(c.data);
    } catch (e) {
      if (e.response?.status === 401) { localStorage.removeItem("inferx_token"); navigate("/login"); }
    } finally { setLoading(false); }
  };

  const logout = () => { localStorage.removeItem("inferx_token"); localStorage.removeItem("inferx_user"); navigate("/"); };
  const fmt    = n  => n?.toLocaleString() ?? "—";
  const fmtMs  = ms => ms >= 1000 ? `${(ms/1000).toFixed(1)}s` : `${ms}ms`;
  const misses = (stats?.totalPrompts ?? 0) - (stats?.exactHits ?? 0) - (stats?.semanticHits ?? 0);

  return (
    <div className="db">
      <div className="db-bg" aria-hidden>
        <div className="db-orb db-orb-1"/><div className="db-orb db-orb-2"/>
        <div className="db-grid"/>
      </div>

      <nav className="db-nav">
        <span className="db-logo">InferX</span>
        <span className="db-nav-tag">Dashboard</span>
        <div className="db-nav-r">
          <Link to="/app" className="db-pg-link">← Playground</Link>
          {user && <span className="db-user">{user.name || user.email}</span>}
          <button className="db-logout" onClick={logout}>Sign out</button>
        </div>
      </nav>

      <div className="db-body">
        {loading ? (
          <div className="db-loading"><span className="db-spin" /><span>Loading analytics…</span></div>
        ) : (
          <>
            {/* OVERVIEW */}
            <section className="db-section">
              <p className="db-tag"> Overview</p>
              <div className="sc-grid">
                <StatCard label="Total Prompts"    value={fmt(stats?.totalPrompts)}                                        sub="all time"           accent="#5b8ef0"/>
                <StatCard label="Tokens Saved"     value={fmt(stats?.totalTokensSaved)}                                    sub="vs raw Llama"       accent="#34d399"/>
                <StatCard label="Cache Hit Rate"   value={`${stats?.cacheHitRate ?? 0}%`}                                  sub="exact + semantic"   accent="#9f7aea"/>
                <StatCard label="Avg Latency"      value={stats?.avgLatencyMs ? fmtMs(stats.avgLatencyMs) : "—"}           sub="with InferX"        accent="#22d3ee"/>
                <StatCard label="Token Reduction"  value={`${stats?.tokenReductionPct ?? 0}%`}                             sub="via compression"    accent="#5b8ef0"/>
                <StatCard label="Raw Tokens"       value={fmt(stats?.totalTokensOrig)}                                     sub="original total"     accent="#9f7aea"/>
              </div>
            </section>

            {/* BREAKDOWN */}
            <section className="db-section">
              <div className="db-cards">

                <div className="db-card">
                  <p className="db-card-title">Cache Hits</p>
                  <div className="db-card-body">
                    <Bar label="Exact Cache (Redis)"     value={stats?.exactHits    ?? 0} max={stats?.totalPrompts ?? 1} color="linear-gradient(90deg,#5b8ef0,#22d3ee)"/>
                    <Bar label="Semantic Cache (Qdrant)" value={stats?.semanticHits  ?? 0} max={stats?.totalPrompts ?? 1} color="linear-gradient(90deg,#9f7aea,#ec4899)"/>
                    <Bar label="Cache Misses"            value={misses}                    max={stats?.totalPrompts ?? 1} color="linear-gradient(90deg,#f87171,#fb923c)"/>
                  </div>
                  <div className="db-card-foot">
                    <span className="db-fn">{stats?.exactHits ?? 0}</span><span className="db-fl">exact</span>
                    <div className="db-fd"/>
                    <span className="db-fn">{stats?.semanticHits ?? 0}</span><span className="db-fl">semantic</span>
                    <div className="db-fd"/>
                    <span className="db-fn">{misses}</span><span className="db-fl">misses</span>
                  </div>
                </div>

                <div className="db-card">
                  <p className="db-card-title">Model Routing</p>
                  <div className="db-card-body">
                    <Bar label="Llama 3 8B  (fast)"   value={stats?.llama8bCount  ?? 0} max={(stats?.llama8bCount ?? 0) + (stats?.llama70bCount ?? 0) || 1} color="linear-gradient(90deg,#34d399,#22d3ee)"/>
                    <Bar label="Llama 3 70B (smart)"  value={stats?.llama70bCount ?? 0} max={(stats?.llama8bCount ?? 0) + (stats?.llama70bCount ?? 0) || 1} color="linear-gradient(90deg,#9f7aea,#5b8ef0)"/>
                  </div>
                  <div className="db-card-foot">
                    <span className="db-fn">{stats?.llama8bCount ?? 0}</span><span className="db-fl">8B calls</span>
                    <div className="db-fd"/>
                    <span className="db-fn">{stats?.llama70bCount ?? 0}</span><span className="db-fl">70B calls</span>
                  </div>
                </div>

                {cache && (
                  <div className="db-card">
                    <p className="db-card-title">Cache Memory</p>
                    <div className="db-card-body">
                      <Bar label={`Redis (${cache.redis?.ttl_hours}h TTL)`}           value={cache.redis?.keys    ?? 0} max={10000}                          color="linear-gradient(90deg,#5b8ef0,#22d3ee)"/>
                      <Bar label={`Qdrant (${cache.qdrant?.evict_after_days}d evict)`} value={cache.qdrant?.vectors ?? 0} max={cache.qdrant?.max_vectors ?? 50000} color="linear-gradient(90deg,#9f7aea,#ec4899)"/>
                    </div>
                    <div className="db-card-foot">
                      <span className="db-fn">{fmt(cache.redis?.keys)}</span><span className="db-fl">redis keys</span>
                      <div className="db-fd"/>
                      <span className="db-fn">{fmt(cache.qdrant?.vectors)}</span><span className="db-fl">vectors</span>
                      <div className="db-fd"/>
                      <span className="db-fn">{cache.qdrant?.usage_pct ?? 0}%</span><span className="db-fl">capacity</span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* ECONOMICS */}
            <section className="db-section">
              <p className="db-tag">Economics — InferX vs Raw Llama</p>
              <div className="db-econ">
                <div className="db-econ-col econ-bad">
                  <p className="econ-title">Without InferX</p>
                  {[
                    ["Tokens processed", fmt(stats?.totalTokensOrig)],
                    ["Cache hits",       "0"],
                    ["Compression",      "none"],
                    ["Model always",     "llama3:70b"],
                    ["Est. compute",     "100%"],
                  ].map(([l, v]) => (
                    <div key={l} className="econ-row">
                      <span>{l}</span><span className="econ-bad-v">{v}</span>
                    </div>
                  ))}
                </div>
                <div className="econ-vs">
                  <div className="econ-vs-line"/><span className="econ-vs-txt">VS</span><div className="econ-vs-line"/>
                </div>
                <div className="db-econ-col econ-good">
                  <p className="econ-title">With InferX</p>
                  {[
                    ["Tokens processed", fmt((stats?.totalTokensOrig ?? 0) - (stats?.totalTokensSaved ?? 0))],
                    ["Cache hits",       `${(stats?.exactHits ?? 0) + (stats?.semanticHits ?? 0)} requests`],
                    ["Compression",      `${stats?.tokenReductionPct ?? 0}% avg reduction`],
                    ["Smart routing",    `${stats?.llama8bCount ?? 0} on 8B · ${stats?.llama70bCount ?? 0} on 70B`],
                    ["Actual compute",   `${100 - (stats?.tokenReductionPct ?? 0)}% of baseline`],
                  ].map(([l, v]) => (
                    <div key={l} className="econ-row">
                      <span>{l}</span><span className="econ-good-v">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="db-econ-summary">
                {[
                  [fmt(stats?.totalTokensSaved), "tokens eliminated"],
                  [`${stats?.cacheHitRate ?? 0}%`, "requests from cache"],
                  [`${stats?.tokenReductionPct ?? 0}%`, "compute reduction"],
                ].map(([n, l], i, arr) => (
                  <div key={i} style={{ display: "contents" }}>
                    <div className="des"><span className="des-n">{n}</span><span className="des-l">{l}</span></div>
                    {i < arr.length - 1 && <div className="des-div"/>}
                  </div>
                ))}
              </div>
            </section>

            {/* HISTORY TABLE */}
            <section className="db-section">
              <p className="db-tag">Prompt History</p>
              {history.length === 0
                ? <p className="db-empty">No prompts yet. Go to the playground and run some queries.</p>
                : (
                  <div className="db-table-wrap">
                    <table className="db-table">
                      <thead><tr>
                        <th>Prompt</th><th>Cache</th><th>Tokens In</th>
                        <th>Saved</th><th>Model</th><th>Latency</th><th>Time</th>
                      </tr></thead>
                      <tbody>
                        {history.map((h, i) => (
                          <tr key={i}>
                            <td className="td-prompt" title={h.prompt}>{h.prompt.slice(0, 60)}{h.prompt.length > 60 ? "…" : ""}</td>
                            <td><span className={`td-badge ${h.cacheHit ? "td-hit" : "td-miss"}`}>{h.cacheHit ? h.cacheType : "miss"}</span></td>
                            <td className="td-mono">{h.tokensInOriginal.toLocaleString()}</td>
                            <td className="td-mono td-green">{h.tokensSaved.toLocaleString()}</td>
                            <td className="td-mono">{h.modelUsed ?? "—"}</td>
                            <td className="td-mono">{fmtMs(h.latencyMs)}</td>
                            <td className="td-time">{new Date(h.createdAt).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              }
            </section>
          </>
        )}
      </div>
    </div>
  );
}