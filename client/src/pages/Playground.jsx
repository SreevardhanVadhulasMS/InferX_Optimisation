import { useEffect, useState, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import axios from "axios";
import "./Playground.css";

const API = import.meta.env.VITE_API_URL;

function getRawEstimate(data) {
  return {
    tokens:      data.tokens_in_original,
    latency:     Math.round(data.tokens_in_original * 1.8 + 400),
    model:       "llama3:70b",
    cache:       "none",
    compression: "none",
  };
}

function getRealStats(data) {
  if (data.cache_hit) return {
    tokens:      0,
    latency:     data.latency_ms,
    model:       "—",
    cache:       data.cache_type === "exact" ? "Exact Hit" : "Semantic Hit",
    compression: "skipped (cached)",
  };
  return {
    tokens:      data.tokens_in_compressed,
    latency:     data.latency_ms,
    model:       data.model_used,
    cache:       "miss",
    compression: `${Math.round((1 - data.compression_ratio) * 100)}% reduction`,
  };
}

export default function Playground() {
  const navigate = useNavigate();
  const [user, setUser]         = useState(null);
  const [prompt, setPrompt]     = useState("");
  const [response, setResponse] = useState(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const [history, setHistory]   = useState([]);
  const [copied, setCopied]     = useState(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    try { setUser(JSON.parse(localStorage.getItem("inferx_user"))); } catch {}
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [prompt]);

  const handleLogout = () => {
    localStorage.removeItem("inferx_token");
    localStorage.removeItem("inferx_user");
    navigate("/");
  };

  const handleSubmit = async () => {
    if (!prompt.trim() || loading) return;
    setLoading(true); setError(""); setResponse(null);
    try {
      const { data } = await axios.post(
        `${API}/api/infer`,
        { prompt: prompt.trim() },
        { headers: { Authorization: `Bearer ${localStorage.getItem("inferx_token")}` }, timeout: 180000 }
      );
      setResponse(data);
      setHistory(h => [{ prompt: prompt.trim(), ...data }, ...h].slice(0, 25));
    } catch (e) {
      setError(e.response?.data?.message || "Something went wrong. Is the AI engine running?");
    } finally { setLoading(false); }
  };

  const handleKey   = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleSubmit(); };
  const handleCopy  = () => { navigator.clipboard.writeText(response.response); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const loadHistory = item => { setPrompt(item.prompt); setResponse(item); setError(""); };

  const raw  = response ? getRawEstimate(response) : null;
  const real = response ? getRealStats(response)   : null;

  const speedup     = raw && real ? (real.latency > 0 ? (raw.latency / real.latency).toFixed(1) : "∞") : null;
  const tokensSaved = raw && real ? raw.tokens - real.tokens : 0;
  const pctSaved    = raw ? Math.round((tokensSaved / Math.max(raw.tokens, 1)) * 100) : 0;

  return (
    <div className="pg">
      <div className="pg-bg" aria-hidden="true">
        <div className="pg-orb pg-orb-1" /><div className="pg-orb pg-orb-2" />
        <div className="pg-grid" />
      </div>

      {/* NAV */}
      <nav className="pg-nav">
        <span className="pg-logo">InferX</span>
        <span className="pg-nav-tag">// Playground</span>
        <div className="pg-nav-right">
          <Link to="/dashboard" className="pg-dash-link">Dashboard →</Link>
          {user && <span className="pg-user">{user.name || user.email}</span>}
          <button className="pg-logout" onClick={handleLogout}>Sign out</button>
        </div>
      </nav>

      <div className="pg-layout">
        {/* SIDEBAR */}
        <aside className="pg-sidebar">
          <p className="pg-sidebar-title">Recent</p>
          {history.length === 0
            ? <p className="pg-sidebar-empty">No prompts yet.</p>
            : history.map((h, i) => (
              <button key={i} className="pg-hist-item" onClick={() => loadHistory(h)}>
                <span className="pg-hist-prompt">{h.prompt.slice(0, 55)}{h.prompt.length > 55 ? "…" : ""}</span>
                <span className={`pg-hist-badge ${h.cache_hit ? "badge--hit" : "badge--miss"}`}>
                  {h.cache_hit ? h.cache_type : "llama"}
                </span>
              </button>
            ))
          }
        </aside>

        {/* MAIN */}
        <main className="pg-main">
          {/* PROMPT BOX */}
          <div className="pg-prompt-wrap">
            <textarea ref={textareaRef} className="pg-textarea"
              placeholder="Ask Llama anything… (Ctrl+Enter to submit)"
              value={prompt} onChange={e => setPrompt(e.target.value)}
              onKeyDown={handleKey} rows={4} disabled={loading}
            />
            <div className="pg-prompt-footer">
              <span className="pg-hint">Ctrl + Enter to send</span>
              <button className="pg-submit" onClick={handleSubmit} disabled={loading || !prompt.trim()}>
                {loading ? <><span className="pg-spinner" /> Thinking…</> : "Run →"}
              </button>
            </div>
          </div>

          {error && <div className="pg-error">{error}</div>}

          {/* RESULT */}
          {response && raw && real && (
            <div className="pg-response-wrap">
              {/* COMPARISON PANEL */}
              <div className="cmp-wrap">
                <div className="cmp-header">
                  <span className="cmp-header-label">Performance Comparison</span>
                  <div className="cmp-summary-pills">
                    <span className="cmp-pill cmp-pill--green">{tokensSaved.toLocaleString()} tokens saved</span>
                    <span className="cmp-pill cmp-pill--blue">{speedup}× faster</span>
                    <span className="cmp-pill cmp-pill--violet">{pctSaved}% less compute</span>
                  </div>
                </div>

                <div className="cmp-grid">
                  {/* WITHOUT */}
                  <div className="cmp-col cmp-col--bad">
                    <div className="cmp-col-header">
                      <span className="cmp-col-icon bad-icon">✗</span>
                      <div>
                        <p className="cmp-col-title">Without InferX</p>
                        <p className="cmp-col-sub">Raw Llama call</p>
                      </div>
                    </div>
                    {[
                      ["Tokens sent",  raw.tokens.toLocaleString()],
                      ["Est. latency", `~${raw.latency.toLocaleString()}ms`],
                      ["Model",        raw.model],
                      ["Cache",        raw.cache],
                      ["Compression",  raw.compression],
                    ].map(([l, v]) => (
                      <div key={l} className="cmp-row">
                        <span className="cmp-row-label">{l}</span>
                        <span className="cmp-row-val cmp-row-val--bad">{v}</span>
                      </div>
                    ))}
                    <div className="cmp-bar-wrap">
                      <div className="cmp-bar-track">
                        <div className="cmp-bar cmp-bar--bad" style={{ width: "100%" }} />
                      </div>
                      <span className="cmp-bar-label">100% of tokens used</span>
                    </div>
                  </div>

                  {/* VS */}
                  <div className="cmp-vs">
                    <div className="cmp-vs-line" />
                    <span className="cmp-vs-text">VS</span>
                    <div className="cmp-vs-line" />
                  </div>

                  {/* WITH */}
                  <div className="cmp-col cmp-col--good">
                    <div className="cmp-col-header">
                      <span className="cmp-col-icon good-icon">✓</span>
                      <div>
                        <p className="cmp-col-title">With InferX</p>
                        <p className="cmp-col-sub">
                          {response.cache_hit
                            ? response.cache_type === "exact" ? "Exact cache hit" : "Semantic cache hit"
                            : "Compressed + routed"}
                        </p>
                      </div>
                    </div>
                    {[
                      ["Tokens sent",    real.tokens.toLocaleString()],
                      ["Actual latency", `${real.latency.toLocaleString()}ms`],
                      ["Model",          real.model],
                      ["Cache",          real.cache],
                      ["Compression",    real.compression],
                    ].map(([l, v]) => (
                      <div key={l} className="cmp-row">
                        <span className="cmp-row-label">{l}</span>
                        <span className="cmp-row-val cmp-row-val--good">{v}</span>
                      </div>
                    ))}
                    <div className="cmp-bar-wrap">
                      <div className="cmp-bar-track">
                        <div className="cmp-bar cmp-bar--bg" />
                        <div className="cmp-bar cmp-bar--good" style={{ width: `${100 - pctSaved}%` }} />
                      </div>
                      <span className="cmp-bar-label cmp-bar-label--good">
                        {100 - pctSaved}% used · {pctSaved}% eliminated
                      </span>
                    </div>
                  </div>
                </div>

                {/* FOOTER STATS */}
                <div className="cmp-footer">
                  {[
                    [speedup + "×",                                                               "faster response"],
                    [tokensSaved.toLocaleString(),                                                "tokens eliminated"],
                    [pctSaved + "%",                                                              "compute saved"],
                    [response.cache_hit ? "0" : response.tokens_in_compressed.toLocaleString(),  "tokens sent to Llama"],
                  ].map(([num, desc], i, arr) => (
                    <div key={i} style={{ display: "contents" }}>
                      <span className="cmp-footer-stat">
                        <span className="cmp-footer-num">{num}</span>
                        <span className="cmp-footer-desc">{desc}</span>
                      </span>
                      {i < arr.length - 1 && <div className="cmp-footer-div" />}
                    </div>
                  ))}
                </div>
              </div>

              {/* RESPONSE TEXT */}
              <div className="pg-response-card">
                <div className="pg-response-header">
                  <span className="pg-response-label">// Response</span>
                  <button className="pg-copy" onClick={handleCopy}>{copied ? "Copied ✓" : "Copy"}</button>
                </div>
                <p className="pg-response-text">{response.response}</p>
              </div>
            </div>
          )}

          {/* EMPTY STATE */}
          {!response && !loading && !error && (
            <div className="pg-empty">
              <p className="pg-empty-tag">// 4-stage pipeline active</p>
              <p className="pg-empty-text">Every prompt shows a live comparison — what it costs raw vs what InferX actually spent.</p>
              <div className="pg-pipeline-steps">
                {[
                  { num: "01", name: "Exact Cache",    sub: "Redis · ~3ms" },
                  { num: "02", name: "Semantic Cache",  sub: "Qdrant · cosine 0.92" },
                  { num: "03", name: "LLMLingua",       sub: "65% token reduction" },
                  { num: "04", name: "Llama Router",    sub: "8B vs 70B routing" },
                ].map(s => (
                  <div key={s.num} className="pg-step">
                    <span className="pg-step-num">{s.num}</span>
                    <span className="pg-step-name">{s.name}</span>
                    <span className="pg-step-sub">{s.sub}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}