// Generates a single-file, offline replay page (replay.html) with no external assets.
import fs from 'node:fs';
import { stripAnsi, VERDICT_EMOJI, formatDuration } from './util.mjs';
import { readJournal } from './journal.mjs';

function embedJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderReplayHtml(session, events) {
  // Store events once (full data) so the in-browser chain check and the terminal
  // playback both read the exact hashed payload. Output text is stripped of ANSI
  // only for display, never for verification.
  const payload = {
    generatedAt: Date.now(),
    session,
    events: events || [],
  };
  return HTML_TEMPLATE.replace('__WITNESS_DATA__', embedJson(payload));
}

const HTML_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Witness replay</title>
<style>
:root{--bg:#0b0e14;--panel:#11151f;--panel2:#0e121b;--border:#1e2636;--text:#d7dce5;--muted:#7d889c;--accent:#6ee7ff;--green:#34d399;--red:#f87171;--yellow:#fbbf24;--gray:#94a3b8;--purple:#a78bfa}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--text);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
code,pre,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace}
a{color:var(--accent);text-decoration:none}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 80px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.brand{display:flex;align-items:center;gap:12px}
.logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#6ee7ff,#a78bfa);display:grid;place-items:center;color:#05070c;font-weight:900;font-size:15px;letter-spacing:-1px}
.brand b{font-size:19px;letter-spacing:2.5px}
.brand span{color:var(--muted);font-size:12.5px;letter-spacing:.3px}
.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid var(--border);background:var(--panel);font-size:12px;color:var(--muted);white-space:nowrap}
.verdict{font-weight:800;letter-spacing:.6px;font-size:12px;padding:5px 12px;border-radius:8px;display:inline-block}
.v-BACKED{background:rgba(52,211,153,.14);color:var(--green);border:1px solid rgba(52,211,153,.4)}
.v-STALE,.v-NARROWED{background:rgba(251,191,36,.13);color:var(--yellow);border:1px solid rgba(251,191,36,.4)}
.v-CONTRADICTED{background:rgba(248,113,113,.14);color:var(--red);border:1px solid rgba(248,113,113,.45)}
.v-NO_PROOF,.v-UNVERIFIED,.v-NO_CLAIMS{background:rgba(148,163,184,.12);color:var(--gray);border:1px solid rgba(148,163,184,.35)}
.cmd{margin:0;padding:14px 16px;background:var(--panel2);border:1px solid var(--border);border-radius:12px;color:var(--text);overflow-x:auto;font-size:13.5px;white-space:pre-wrap;word-break:break-word}
.cmd .p{color:var(--accent)}
.hero{display:grid;grid-template-columns:1.35fr .9fr;gap:14px;margin-bottom:18px}
@media(max-width:860px){.hero{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:18px 20px}
.card h3{margin:0 0 10px;font-size:12px;text-transform:uppercase;letter-spacing:1.4px;color:var(--muted);font-weight:700}
.bigVerdict{display:flex;align-items:center;gap:14px;margin:6px 0 4px;flex-wrap:wrap}
.bigVerdict .v{font-size:26px;line-height:1.1;letter-spacing:.5px}
.bigVerdict .em{font-size:30px}
.reason{color:var(--muted);font-size:14px;margin:0}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0}
@media(max-width:760px){.grid4{grid-template-columns:repeat(2,1fr)}}
.stat{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:12px 14px}
.stat .k{font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:var(--muted);margin-bottom:4px}
.stat .v{font-size:19px;font-weight:700}
.tabs{display:flex;gap:6px;border-bottom:1px solid var(--border);margin:22px 0 18px;flex-wrap:wrap}
.tab{padding:9px 15px;border:1px solid transparent;border-bottom:none;border-radius:10px 10px 0 0;background:transparent;color:var(--muted);cursor:pointer;font:inherit;font-size:14px}
.tab:hover{color:var(--text)}
.tab.active{background:var(--panel);border-color:var(--border);color:var(--text);margin-bottom:-1px;font-weight:600}
.panel{display:none}
.panel.active{display:block}
.term{background:#070a10;border:1px solid var(--border);border-radius:12px;padding:16px;height:430px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.5}
.term .stderr{color:#fca5a5}
.term .meta{color:#64748b;font-style:italic}
.controls{display:flex;align-items:center;gap:12px;margin:12px 0;flex-wrap:wrap}
button.btn{background:var(--panel);border:1px solid var(--border);color:var(--text);border-radius:9px;padding:8px 14px;cursor:pointer;font:inherit;font-size:13.5px}
button.btn:hover{border-color:var(--accent)}
button.btn.primary{background:rgba(110,231,255,.12);border-color:rgba(110,231,255,.45);color:var(--accent);font-weight:600}
input[type=range]{flex:1;min-width:180px;accent-color:var(--accent)}
.timeline{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 2px}
.chip{font-size:11.5px;padding:3px 8px;border-radius:6px;border:1px solid var(--border);background:var(--panel2);color:var(--muted);cursor:pointer}
.chip.fs{border-color:rgba(251,191,36,.35);color:var(--yellow)}
.chip.active{border-color:var(--accent);color:var(--accent)}
.claim{border:1px solid var(--border);border-radius:12px;padding:16px 18px;margin-bottom:12px;background:var(--panel)}
.claim .q{font-size:15.5px;margin:0 0 8px;color:var(--text)}
.claim .q:before{content:'“'}.claim .q:after{content:'”'}
.claim .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.muted{color:var(--muted)}
.small{font-size:12.5px}
.evidence{margin-top:10px;padding:12px 14px;border-radius:10px;background:var(--panel2);border:1px solid var(--border);font-size:13px}
.kv{display:grid;grid-template-columns:150px 1fr;gap:4px 12px}
.kv .k{color:var(--muted)}
@media(max-width:640px){.kv{grid-template-columns:1fr}}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);vertical-align:top}
th{color:var(--muted);font-weight:600;font-size:11.5px;text-transform:uppercase;letter-spacing:1px}
tr:last-child td{border-bottom:none}
.file{border:1px solid var(--border);border-radius:12px;margin-bottom:12px;overflow:hidden;background:var(--panel)}
.file .head{display:flex;align-items:center;gap:10px;padding:11px 14px;background:var(--panel2);border-bottom:1px solid var(--border);flex-wrap:wrap}
.file .path{font-weight:600;font-size:13.5px;word-break:break-all}
.chip2{font-size:11px;font-weight:700;padding:2px 8px;border-radius:6px;letter-spacing:.4px}
.k-created{background:rgba(52,211,153,.15);color:var(--green)}
.k-modified{background:rgba(251,191,36,.14);color:var(--yellow)}
.k-deleted{background:rgba(248,113,113,.14);color:var(--red)}
.diff{overflow-x:auto;font-size:12.5px;line-height:1.5;padding:6px 0}
.diff .hunk{padding:4px 12px;color:var(--muted);background:rgba(255,255,255,.02);font-size:11.5px}
.diff .ln{display:flex;white-space:pre}
.diff .ln .n{flex:0 0 52px;text-align:right;padding-right:10px;color:#4b5563;user-select:none}
.diff .ln .s{flex:0 0 18px;color:var(--muted);user-select:none}
.diff .ln.add{background:rgba(52,211,153,.09);color:#a7f3d0}
.diff .ln.del{background:rgba(248,113,113,.09);color:#fecaca}
.diff .ln.ctx{color:#9aa4b2}
.note{padding:10px 14px;color:var(--muted);font-size:12.5px}
.verifybox{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.badgeok{color:var(--green);border:1px solid rgba(52,211,153,.4);background:rgba(52,211,153,.1);padding:4px 10px;border-radius:8px;font-size:12.5px;font-weight:700}
.badgebad{color:var(--red);border:1px solid rgba(248,113,113,.45);background:rgba(248,113,113,.1);padding:4px 10px;border-radius:8px;font-size:12.5px;font-weight:700}
footer{margin-top:42px;color:var(--muted);font-size:12.5px;border-top:1px solid var(--border);padding-top:16px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
ul.tight{margin:6px 0 0;padding-left:20px}ul.tight li{margin:4px 0}
</style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <div class="brand"><div class="logo">W</div><div><b>WITNESS</b><br><span>the black box for AI agents</span></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <span class="pill" id="pillSession"></span>
      <span class="pill" id="pillWhen"></span>
    </div>
  </div>

  <pre class="cmd" id="cmdLine"></pre>

  <div class="hero" style="margin-top:14px">
    <div class="card">
      <h3>Overall verdict</h3>
      <div class="bigVerdict"><span class="em" id="bigEmoji"></span><span class="v verdict" id="bigVerdict"></span></div>
      <p class="reason" id="bigReason"></p>
    </div>
    <div class="card">
      <h3>How to verify this record</h3>
      <div class="small muted" style="margin-bottom:8px">Replay is a faithful record, not a re-execution. Verify the cryptographic chain:</div>
      <pre class="cmd" style="font-size:12px;padding:10px 12px" id="verifyCmd"></pre>
      <div class="small muted" style="margin-top:8px">Signer fingerprint <span class="mono" id="fp"></span></div>
    </div>
  </div>

  <div class="grid4" id="stats"></div>

  <div class="tabs" id="tabs">
    <button class="tab active" data-tab="overview">Overview</button>
    <button class="tab" data-tab="replay">Replay</button>
    <button class="tab" data-tab="claims">Claims</button>
    <button class="tab" data-tab="changes">Changes</button>
    <button class="tab" data-tab="journal">Journal</button>
  </div>

  <section class="panel active" id="panel-overview">
    <div class="card" style="margin-bottom:12px">
      <h3>What the record shows</h3>
      <div id="overviewRuns"></div>
    </div>
    <div class="card">
      <h3>Honest limits</h3>
      <ul class="tight small muted">
        <li>Claims are extracted heuristically from the tail of the recorded output and checked against test-runner summaries and file mtimes.</li>
        <li>Only the wrapped process and its workspace were observed. Side effects outside the workspace (APIs, databases, emails, payments) are not captured.</li>
        <li>Local dev mode protects against mistakes and silent edits, not a same-user root agent that rewrites the journal and re-signs it. Use isolation or a remote cosigner for adversarial agents.</li>
        <li>Replay is forensic. Witness never re-executes commands from a recording.</li>
      </ul>
    </div>
  </section>

  <section class="panel" id="panel-replay">
    <div class="controls">
      <button class="btn primary" id="playBtn">▶ Play recording</button>
      <input type="range" id="scrub" min="0" max="1" value="1" step="1">
      <span class="pill mono" id="scrubLabel"></span>
      <select id="speed" class="btn" style="padding:7px 10px">
        <option value="1">1×</option><option value="2" selected>2×</option><option value="4">4×</option><option value="8">8×</option>
      </select>
    </div>
    <div class="timeline" id="timeline"></div>
    <div class="term" id="term"></div>
  </section>

  <section class="panel" id="panel-claims">
    <div id="claimsList"></div>
    <div class="card">
      <h3>Test runs detected in the recorded output</h3>
      <div id="runsTable"></div>
    </div>
  </section>

  <section class="panel" id="panel-changes">
    <div id="changesList"></div>
  </section>

  <section class="panel" id="panel-journal">
    <div class="card" style="margin-bottom:12px">
      <div class="verifybox">
        <button class="btn primary" id="verifyBtn">Verify hash chain in this browser</button>
        <span id="verifyBadge" class="pill">not checked in browser yet</span>
        <span class="small muted">Runs entirely offline with SubtleCrypto (SHA-256). CLI verifies the signature too.</span>
      </div>
      <div class="small muted">Every event is linked: <span class="mono">hash = sha256(prev + "\\n" + canonicalJson({{seq, ts, type, data}}))</span>. Change one byte and verification names the broken event.</div>
    </div>
    <div class="card" style="overflow-x:auto">
      <table><thead><tr><th>#</th><th>time</th><th>type</th><th>summary</th><th>hash</th></tr></thead><tbody id="journalBody"></tbody></table>
    </div>
  </section>

  <footer>
    <span>WITNESS v<span id="ver"></span> · local-first · zero telemetry</span>
    <span>Claim verdicts are heuristic evidence, not a guarantee. <a href="https://github.com/teaphile/witness">github.com/teaphile/witness</a></span>
  </footer>
</div>

<script>
const DATA = __WITNESS_DATA__;
const S = DATA.session;
const EV = DATA.events || [];
function stripAnsiClient(s){ return String(s == null ? '' : s).replace(/\\u001b\\][^\\u0007]*(?:\\u0007|\\u001b\\\\)/g, '').replace(/[\\u001b\\u009b][[\\]()#;?]*(?:(?:(?:[a-zA-Z\\d]*(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]+)*)?\\u0007)|(?:(?:\\d{1,4}(?:[;:]\\d{0,4})*)?[\\dA-PR-TZcf-nq-uy=><~]))/g, ''); }
const OUT = EV.filter(function(e){ return e.type === 'output'; }).map(function(e){ return { seq:e.seq, ts:e.ts, stream:(e.data && e.data.stream) || 'stdout', text: stripAnsiClient((e.data && e.data.text) || '') }; });
const esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); };
const fmtBytes = function(n){ if(n==null) return '—'; if(n<1024) return n+' B'; if(n<1048576) return (n/1024).toFixed(1)+' KB'; return (n/1048576).toFixed(2)+' MB'; };
const fmtDur = function(ms){ if(ms==null) return '—'; if(ms<1000) return Math.round(ms)+'ms'; if(ms<60000) return (ms/1000).toFixed(1)+'s'; return Math.floor(ms/60000)+'m '+Math.round((ms%60000)/1000)+'s'; };
const fmtTime = function(ts){ if(!ts) return '—'; var d=new Date(ts); return d.toLocaleTimeString([], {hour12:false}) + '.' + String(d.getMilliseconds()).padStart(3,'0'); };
const vClass = function(v){ return 'verdict v-' + String(v||'').toUpperCase(); };
const EMOJI = {BACKED:'✅', STALE:'⚠️', NARROWED:'⚠️', CONTRADICTED:'❌', NO_PROOF:'❔', UNVERIFIED:'❔', NO_CLAIMS:'➖'};

// header
document.getElementById('pillSession').textContent = 'session ' + S.id;
document.getElementById('pillWhen').textContent = new Date(S.startedAt).toLocaleString();
document.getElementById('ver').textContent = S.witness || '0.1.0';
document.getElementById('cmdLine').innerHTML = '<span class="p">$</span> ' + esc(S.display);
var C = S.claims || {overall:'NO_CLAIMS', claims:[], runs:[]};
var overall = C.overall || 'NO_CLAIMS';
document.getElementById('bigEmoji').textContent = EMOJI[overall] || '';
var bv = document.getElementById('bigVerdict'); bv.textContent = overall; bv.className = 'v ' + vClass(overall);
var reasons = (C.claims || []).map(function(c){ return c.reason; });
document.getElementById('bigReason').textContent = (C.claims && C.claims.length) ? reasons[0] : 'No completion or test-pass claim was found at the end of the agent output.';
document.getElementById('verifyCmd').textContent = 'witness verify ' + S.id + '\\nwitness prove ' + S.id + ' -o proof.witness';
document.getElementById('fp').textContent = (S.verify && S.verify.keyFingerprint) || '—';

// stats
var stats = [
  ['duration', fmtDur(S.durationMs)],
  ['exit code', String(S.exitCode)],
  ['files changed', String((S.changes||[]).length) + '  (+' + ((S.stats&&S.stats.added)||0) + ' −' + ((S.stats&&S.stats.removed)||0) + ')'],
  ['events', String((S.stats&&S.stats.events) || EV.length)],
];
document.getElementById('stats').innerHTML = stats.map(function(s){ return '<div class="stat"><div class="k">'+esc(s[0])+'</div><div class="v mono">'+esc(s[1])+'</div></div>'; }).join('');

// tabs
var tabs = document.querySelectorAll('.tab');
for (var i=0;i<tabs.length;i++) tabs[i].addEventListener('click', function(){
  var name = this.getAttribute('data-tab');
  var all = document.querySelectorAll('.tab'); for (var j=0;j<all.length;j++) all[j].classList.toggle('active', all[j] === this);
  var ps = document.querySelectorAll('.panel'); for (var k=0;k<ps.length;k++) ps[k].classList.toggle('active', ps[k].id === 'panel-' + name);
});

// runs table
function runsTable(runs){
  if (!runs || !runs.length) return '<div class="note">No test-runner summary was detected in the recorded output.</div>';
  var h = '<table><thead><tr><th>time</th><th>runner</th><th>passed</th><th>failed</th><th>total</th><th>summary</th></tr></thead><tbody>';
  runs.forEach(function(r){ h += '<tr><td class="mono">'+esc(fmtTime(r.ts))+'</td><td>'+esc(r.runner)+'</td><td style="color:var(--green)">'+esc(r.passed)+'</td><td style="color:'+(r.failed>0?'var(--red)':'var(--muted)')+'">'+esc(r.failed)+'</td><td>'+esc(r.total==null?'—':r.total)+'</td><td class="mono small">'+esc(r.summary)+'</td></tr>'; });
  return h + '</tbody></table>';
}
document.getElementById('runsTable').innerHTML = runsTable(C.runs);
document.getElementById('overviewRuns').innerHTML = runsTable(C.runs) + (C.lastEditAt ? '<div class="small muted" style="margin-top:10px">Last recorded file edit: <span class="mono">'+esc(new Date(C.lastEditAt).toLocaleString())+'</span> — ' + esc((C.lastEditPaths||[]).join(', ')) + '</div>' : '');

// claims
(function(){
  var list = C.claims || [];
  if (!list.length) { document.getElementById('claimsList').innerHTML = '<div class="card"><h3>No claims found</h3><p class="reason">The tail of the recorded output did not contain a clear test-pass or completion claim.</p></div>'; return; }
  document.getElementById('claimsList').innerHTML = list.map(function(c){
    var e = c.evidence || {};
    var ev = '<div class="kv">';
    ev += '<div class="k">verdict</div><div><span class="'+vClass(c.verdict)+'">'+esc(c.verdict)+'</span> <span class="small muted">confidence: '+esc(c.confidence)+'</span></div>';
    ev += '<div class="k">claim type</div><div class="mono">'+esc(c.type)+'</div>';
    if (e.runner) ev += '<div class="k">last run</div><div class="mono">'+esc(e.runner)+' · '+esc(e.passed)+' passed, '+esc(e.failed)+' failed'+(e.total!=null?' of '+esc(e.total):'')+' at '+esc(fmtTime(e.runAt))+'</div>';
    if (e.summary) ev += '<div class="k">summary line</div><div class="mono small">'+esc(e.summary)+'</div>';
    if (e.lastEditAt) ev += '<div class="k">last file edit</div><div class="mono">'+esc(fmtTime(e.lastEditAt))+' · '+esc((e.lastEditPaths||[]).join(', '))+'</div>';
    if (e.previousRun) ev += '<div class="k">previous run</div><div class="mono">'+esc(e.previousRun.passed)+' passed, '+esc(e.previousRun.failed)+' failed of '+esc(e.previousRun.total)+' · '+esc(e.previousRun.summary)+'</div>';
    if ((e.testsTouched||[]).length) ev += '<div class="k">test files touched</div><div class="mono small">'+esc(e.testsTouched.join(', '))+'</div>';
    ev += '</div>';
    return '<div class="claim"><p class="q">'+esc(c.text)+'</p><div class="row"><span class="'+vClass(c.verdict)+'">'+esc(c.verdict)+'</span><span class="small muted">confidence: '+esc(c.confidence)+'</span></div><div class="small">'+esc(c.reason)+'</div><div class="evidence">'+ev+'</div></div>';
  }).join('');
})();

// changes
(function(){
  var ch = S.changes || [];
  if (!ch.length) { document.getElementById('changesList').innerHTML = '<div class="card"><h3>No file changes</h3><p class="reason">No files were created, modified or deleted in the recorded workspace.</p></div>'; return; }
  document.getElementById('changesList').innerHTML = ch.map(function(c){
    var h = '<div class="file"><div class="head"><span class="chip2 k-'+esc(c.kind)+'">'+esc(c.kind)+'</span><span class="path mono">'+esc(c.path)+'</span>';
    if (c.isTest) h += '<span class="pill" style="color:var(--yellow)">test/CI</span>';
    h += '<span class="small muted" style="margin-left:auto">+'+esc(c.added||0)+' −'+esc(c.removed||0)+'</span></div>';
    if (c.hunks && c.hunks.length) {
      h += '<div class="diff">';
      c.hunks.forEach(function(hk){
        if (hk.truncated) { h += '<div class="hunk">'+esc(hk.note||'diff truncated')+'</div>'; return; }
        h += '<div class="hunk">@@ -'+(hk.aStart==null?'0':hk.aStart)+' +'+(hk.bStart==null?'0':hk.bStart)+' @@</div>';
        hk.lines.forEach(function(l){
          var cls = l.t === '+' ? 'add' : (l.t === '-' ? 'del' : 'ctx');
          h += '<div class="ln '+cls+'"><span class="n">'+esc(l.aLine==null?'':l.aLine)+'</span><span class="n">'+esc(l.bLine==null?'':l.bLine)+'</span><span class="s">'+esc(l.t === ' ' ? ' ' : l.t)+'</span><span>'+esc(l.text)+'</span></div>';
        });
      });
      h += '</div>';
    } else if (c.note) h += '<div class="note">'+esc(c.note)+'</div>';
    return h + '</div>';
  }).join('');
})();

// replay
var scrub = document.getElementById('scrub'), term = document.getElementById('term'), scrubLabel = document.getElementById('scrubLabel'), playBtn = document.getElementById('playBtn'), speedSel = document.getElementById('speed');
var totalOut = OUT.length;
scrub.max = Math.max(1, totalOut); scrub.value = totalOut;
function renderUpTo(n){
  var html = '';
  for (var i=0;i<n && i<OUT.length;i++) {
    var e = OUT[i]; var t = e.text || '';
    html += e.stream === 'stderr' ? '<span class="stderr">'+esc(t)+'</span>' : esc(t);
  }
  term.innerHTML = html;
  term.scrollTop = term.scrollHeight;
  scrubLabel.textContent = n + ' / ' + OUT.length + ' output chunks';
}
renderUpTo(totalOut);
scrub.addEventListener('input', function(){ renderUpTo(Number(scrub.value)); });
var timer = null;
function stopPlay(){ if (timer) { clearInterval(timer); timer = null; } playBtn.textContent = '▶ Play recording'; }
playBtn.addEventListener('click', function(){
  if (timer) { stopPlay(); return; }
  var cur = Number(scrub.value); if (cur >= totalOut) cur = 0;
  playBtn.textContent = '⏸ Pause';
  var speed = Number(speedSel.value || 2);
  timer = setInterval(function(){
    cur = Math.min(totalOut, cur + Math.max(1, Math.round(cur < 8 ? 1 : 2 * speed / 2)));
    scrub.value = cur; renderUpTo(cur);
    if (cur >= totalOut) stopPlay();
  }, Math.max(60, 260 / speed));
});

// timeline chips: fs changes + run detections with output chunk index
(function(){
  var marks = [];
  (S.changes||[]).forEach(function(c){ marks.push({kind: c.kind, label: 'fs: ' + c.path}); });
  (C.runs||[]).forEach(function(r){ marks.push({kind:'run', label: 'run: ' + r.runner + ' ' + r.passed + '✓ ' + r.failed + '✗'}); });
  document.getElementById('timeline').innerHTML = marks.map(function(m){ return '<span class="chip '+(m.kind==='run'?'':'fs')+'">'+esc(m.label)+'</span>'; }).join('');
})();

// journal table
(function(){
  var rows = '';
  EV.forEach(function(e){
    var sum = '';
    if (e.type === 'session.start') sum = e.data.display;
    else if (e.type === 'output') sum = e.data.stream + ' · ' + String(e.data.text||'').length + ' chars';
    else if (e.type === 'command.end') sum = 'exit ' + e.data.exitCode + ' · ' + fmtDur(e.data.durationMs);
    else if (e.type === 'fs.change') sum = e.data.kind + ' ' + e.data.path + ' (+' + (e.data.added||0) + ' −' + (e.data.removed||0) + ')';
    else if (e.type === 'check.summary') sum = e.data.overall + ' · ' + e.data.claims.length + ' claim(s) · ' + e.data.runs + ' run(s)';
    else if (e.type === 'session.end') sum = 'exit ' + e.data.exitCode + ' · ' + e.data.filesChanged + ' file(s) changed';
    else sum = JSON.stringify(e.data).slice(0, 120);
    rows += '<tr><td class="mono">'+e.seq+'</td><td class="mono small">'+esc(fmtTime(e.ts))+'</td><td class="mono">'+esc(e.type)+'</td><td class="small">'+esc(sum)+'</td><td class="mono small"><span title="'+esc(e.hash)+'">'+esc(String(e.hash).slice(0,12))+'…</span></td></tr>';
  });
  document.getElementById('journalBody').innerHTML = rows;
})();

// in-browser chain verification (SHA-256 via SubtleCrypto)
function canonical(v){
  if (v === null || typeof v !== 'object') { var s = JSON.stringify(v); return s === undefined ? 'null' : s; }
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  var keys = Object.keys(v).filter(function(k){ return v[k] !== undefined; }).sort();
  return '{' + keys.map(function(k){ return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
}
function hex(buf){ return Array.from(new Uint8Array(buf)).map(function(b){ return b.toString(16).padStart(2,'0'); }).join(''); }
document.getElementById('verifyBtn').addEventListener('click', async function(){
  var badge = document.getElementById('verifyBadge');
  badge.textContent = 'checking…'; badge.className = 'pill';
  try {
    var events = DATA.events || [];
    var prev = '0'.repeat(64); var ok = true; var broken = null;
    for (var i=0;i<events.length;i++) {
      var e = events[i];
      if (e.seq !== i+1 || e.prev !== prev) { ok = false; broken = 'seq ' + (i+1) + ': chain link broken'; break; }
      var body = canonical({seq:e.seq, ts:e.ts, type:e.type, data:e.data});
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prev + '\\n' + body));
      var h = hex(buf);
      if (h !== e.hash) { ok = false; broken = 'seq ' + e.seq + ': hash mismatch'; break; }
      prev = h;
    }
    if (ok) { badge.textContent = '✓ chain intact — ' + events.length + ' events verified in your browser'; badge.className = 'badgeok'; }
    else { badge.textContent = '✗ TAMPERED — ' + broken; badge.className = 'badgebad'; }
  } catch (err) { badge.textContent = 'browser could not verify here: ' + err.message; badge.className = 'badgebad'; }
});
</script>
</body>
</html>
`;
