// ── OS Borracharia PWA — grava direto no Supabase, com fila offline ──
const STORAGE_KEY = "bor-records";
const PENDING_KEY = "bor-pending-sync";
const FAILED_KEY  = "bor-failed";
const SEQ_KEY     = "bor-order-seq";

const SB_URL = window.SUPABASE_URL || "https://azhpxhrwhegfysoeqmft.supabase.co";
const SB_KEY = window.SUPABASE_ANON_KEY || "";
const SB_READ = { "apikey": SB_KEY, "Authorization": "Bearer " + SB_KEY };
const SB_WRITE = {
  "Content-Type": "application/json",
  "apikey": SB_KEY,
  "Authorization": "Bearer " + SB_KEY,
  "Prefer": "return=minimal"
};
const OS_ENDPOINT = SB_URL + "/rest/v1/os_borracharia";

// ── DOM ──
const form       = document.getElementById("bor-form");
const elNumero   = document.getElementById("numeroOS");
const elFrota    = document.getElementById("frota");
const elBorr     = document.getElementById("borracheiro");
const elData     = document.getElementById("data");
const elIni      = document.getElementById("horaIni");
const elFim      = document.getElementById("horaFim");
const elTempo    = document.getElementById("tempoCalc");
const recentList = document.getElementById("recent-list");
const connEl     = document.getElementById("connection-status");
const syncEl     = document.getElementById("db-sync-status");
const toast      = document.getElementById("toast");

// ── Helpers ──
function makeId() {
  return (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}
function pad(n, w) { return String(n).padStart(w, "0"); }
function localIso(d) {
  const dt = d || new Date();
  return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function escapeHtml(t) { const d = document.createElement("div"); d.textContent = t == null ? "" : t; return d.innerHTML; }
function getRecords() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; } }
function saveRecords(r) { localStorage.setItem(STORAGE_KEY, JSON.stringify(r)); }
function getPending() { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || "[]"); } catch { return []; } }
function savePending(q) { localStorage.setItem(PENDING_KEY, JSON.stringify(q)); }
function getFailed() { try { return JSON.parse(localStorage.getItem(FAILED_KEY) || "[]"); } catch { return []; } }
function saveFailed(f) { localStorage.setItem(FAILED_KEY, JSON.stringify(f)); }

// ── Número da O.S. ──
function getSeq() { return Number(localStorage.getItem(SEQ_KEY) || "0"); }
function setSeq(n) { localStorage.setItem(SEQ_KEY, String(n)); }
function fmtOS(n) { return "BOR-" + pad(n, 4); }
function showNextNumero() { elNumero.textContent = fmtOS(getSeq() + 1); }

async function seedSeqFromDB() {
  try {
    const r = await fetch(`${OS_ENDPOINT}?select=numero_os&order=numero_os.desc&limit=1`, { headers: SB_READ });
    if (!r.ok) return;
    const data = await r.json();
    if (Array.isArray(data) && data.length) {
      const n = parseInt(String(data[0].numero_os).replace("BOR-", ""), 10);
      if (!isNaN(n) && n > getSeq()) setSeq(n);
    }
  } catch (e) { console.warn("Sem número do banco:", e); }
  showNextNumero();
}

// ── Carregar frota e borracheiros ──
async function loadFrota() {
  try {
    const r = await fetch(`${SB_URL}/rest/v1/dim_frota?select=id_frota,modelo&ativo=eq.true&order=id_frota`, { headers: SB_READ });
    const data = r.ok ? await r.json() : [];
    elFrota.innerHTML = '<option value="">Selecione...</option>';
    (data || []).forEach(f => {
      const o = document.createElement("option");
      o.value = f.id_frota;
      o.textContent = f.modelo ? `${f.id_frota} - ${f.modelo}` : f.id_frota;
      elFrota.appendChild(o);
    });
    if (!data || !data.length) elFrota.innerHTML = '<option value="">Sem frota cadastrada</option>';
  } catch (e) {
    elFrota.innerHTML = '<option value="">Erro ao carregar frota</option>';
  }
}

async function loadBorracheiros() {
  try {
    const r = await fetch(`${SB_URL}/rest/v1/dim_colaborador?select=nome&ativo=eq.true&order=nome`, { headers: SB_READ });
    const data = r.ok ? await r.json() : [];
    elBorr.innerHTML = '<option value="">Selecione...</option>';
    (data || []).forEach(c => {
      const o = document.createElement("option");
      o.value = c.nome;
      o.textContent = c.nome;
      elBorr.appendChild(o);
    });
    if (!data || !data.length) elBorr.innerHTML = '<option value="">Sem borracheiro cadastrado</option>';
  } catch (e) {
    elBorr.innerHTML = '<option value="">Erro ao carregar</option>';
  }
}

// ── Status visual ──
document.querySelectorAll('.status-opt input').forEach(inp => {
  inp.addEventListener("change", () => {
    document.querySelectorAll('.status-opt').forEach(l => l.classList.remove("sel"));
    if (inp.checked) inp.closest('.status-opt').classList.add("sel");
  });
});

// ── Cálculo de tempo ──
function minutosEntre() {
  if (!elData.value || !elIni.value || !elFim.value) return null;
  const ini = new Date(`${elData.value}T${elIni.value}:00`);
  const fim = new Date(`${elData.value}T${elFim.value}:00`);
  if (isNaN(ini) || isNaN(fim)) return null;
  return Math.round((fim - ini) / 60000);
}
function calcTempo() {
  const m = minutosEntre();
  if (m == null) { elTempo.textContent = ""; return; }
  if (m <= 0) { elTempo.textContent = "⚠ Hora fim deve ser maior que a de início"; elTempo.style.color = "var(--red)"; return; }
  elTempo.style.color = "var(--gold)";
  elTempo.textContent = `⏱ Tempo: ${Math.floor(m / 60)}h ${m % 60}min`;
}
[elData, elIni, elFim].forEach(el => el.addEventListener("input", calcTempo));

// ── Status de conexão / sync ──
function updateConn() {
  connEl.textContent = navigator.onLine ? "Online" : "Offline — salvando no aparelho";
  connEl.className = "connection-status " + (navigator.onLine ? "online" : "offline");
}
function updateSync() {
  const n = getPending().length;
  const f = getFailed().length;
  if (n === 0 && f === 0) {
    syncEl.textContent = "Sincronização em dia.";
    syncEl.className = "connection-status online";
  } else if (n > 0 && f === 0) {
    syncEl.textContent = `${n} O.S. aguardando envio.`;
    syncEl.className = "connection-status offline";
  } else if (n === 0 && f > 0) {
    syncEl.textContent = `⚠ ${f} O.S. com erro — precisa revisar.`;
    syncEl.className = "connection-status offline";
  } else {
    syncEl.textContent = `${n} aguardando · ⚠ ${f} com erro.`;
    syncEl.className = "connection-status offline";
  }
}

// ── Envio ao Supabase ──
// Retorna { ok: true } em sucesso.
// Em falha: { ok:false, fatal:true }  -> erro do servidor (4xx), não adianta repetir, tira da fila.
//           { ok:false, fatal:false } -> falha de rede/conexão, mantém na fila pra tentar de novo.
async function syncOne(record) {
  try {
    const r = await fetch(OS_ENDPOINT, {
      method: "POST",
      headers: SB_WRITE,
      body: JSON.stringify(record.payload)
    });
    if (r.ok || r.status === 201) return { ok: true };
    let body = "";
    try { body = await r.text(); } catch (_) {}
    return { ok: false, fatal: r.status >= 400 && r.status < 500, error: `HTTP ${r.status}: ${body}` };
  } catch (e) {
    return { ok: false, fatal: false, error: String(e) };
  }
}

let syncing = false;
async function processQueue() {
  if (!navigator.onLine) { updateSync(); return; }
  if (syncing) return; // evita rodar duas vezes ao mesmo tempo (ex: timer + evento online juntos)
  syncing = true;
  try {
    let q = getPending();
    const stuck = [];
    let i = 0;
    while (i < q.length) {
      const result = await syncOne(q[i]);
      if (result.ok) {
        q.splice(i, 1); // removido com sucesso, não avança índice
      } else if (result.fatal) {
        console.error("Registro rejeitado pelo servidor, tirando da fila:", q[i]?.payload?.numero_os, result.error);
        stuck.push({ ...q[i], error: result.error, falhou_em: localIso() });
        q.splice(i, 1); // isola o item ruim, não trava os próximos
      } else {
        // falha de rede: deixa na fila e passa pro próximo item por agora
        i++;
      }
    }
    savePending(q);
    if (stuck.length) {
      saveFailed([...getFailed(), ...stuck]);
    }
  } finally {
    syncing = false;
    updateSync();
  }
}

function enqueue(record) {
  const q = getPending();
  q.push(record);
  savePending(q);
  updateSync();
  processQueue();
}

// ── Recentes (local) ──
function renderRecent() {
  const records = getRecords().slice(-6).reverse();
  recentList.innerHTML = "";
  if (!records.length) {
    recentList.innerHTML = '<li class="recent-item recent-empty">Nenhum serviço ainda.</li>';
    return;
  }
  records.forEach(r => {
    const p = r.payload;
    const pen = p.status === "PENDENTE";
    const li = document.createElement("li");
    li.className = "recent-item" + (pen ? " pen" : "");
    li.innerHTML = `
      <span class="recent-os">${escapeHtml(p.numero_os)}</span>
      <span class="recent-info">${escapeHtml(p.id_frota)} · ${escapeHtml((p.borracheiro || "").split(" ")[0])}</span>
      <span class="recent-badge ${pen ? "pen" : "fin"}">${pen ? "PEN" : "FIN"}</span>`;
    recentList.appendChild(li);
  });
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
}

// ── Submit ──
form.addEventListener("submit", (e) => {
  e.preventDefault();

  const id_frota = elFrota.value.trim();
  const borracheiro = elBorr.value.trim();
  const descricao = document.getElementById("descricao").value.trim();
  const status = (document.querySelector('input[name="status"]:checked') || {}).value || "FINALIZADO";

  if (!id_frota) { showToast("Selecione a frota."); elFrota.focus(); return; }
  if (!borracheiro) { showToast("Selecione o borracheiro."); elBorr.focus(); return; }
  if (!descricao) { showToast("Descrição é obrigatória."); document.getElementById("descricao").focus(); return; }

  const tempo = minutosEntre();
  if (tempo == null) { showToast("Preencha data e horários."); return; }
  if (tempo <= 0) { showToast("Hora fim deve ser maior que início."); return; }

  const numero_os = fmtOS(getSeq() + 1);
  const dtIni = `${elData.value}T${elIni.value}:00`;
  const dtFim = `${elData.value}T${elFim.value}:00`;

  const payload = {
    numero_os:       numero_os,
    id_frota:        id_frota,
    horimetro:       String(document.getElementById("horimetro").value || "0"),
    borracheiro:     borracheiro,
    tipo_manutencao: document.getElementById("tipo").value,
    hora_entrada:    elIni.value + ":00",
    hora_saida:      elFim.value + ":00",
    dt_inicio:       dtIni,
    dt_fim:          dtFim,
    tempo_minutos:   tempo,
    status:          status,
    descricao:       descricao,
    observacao:      document.getElementById("observacao").value.trim() || null,
    criado_em:       localIso()
  };

  // grava local + enfileira (nunca falha silenciosamente)
  setSeq(getSeq() + 1);
  const record = { id: makeId(), payload };
  const recs = getRecords();
  recs.push(record);
  saveRecords(recs);
  enqueue(record);

  form.reset();
  elData.value = localIso().slice(0, 10);
  elIni.value = "07:00";
  elFim.value = "08:00";
  document.querySelectorAll('.status-opt').forEach((l, i) => l.classList.toggle("sel", i === 0));
  elTempo.textContent = "";
  showNextNumero();
  renderRecent();
  showToast(`✅ ${numero_os} salva!`);
  seedSeqFromDB();
});

// ── Service Worker ──
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js?v=1", { updateViaCache: "none" });
      reg.update();
    } catch (err) { console.error("SW error:", err); }
  });
}

// ── Init ──
window.addEventListener("online", () => { updateConn(); processQueue(); });
window.addEventListener("offline", updateConn);

elData.value = localIso().slice(0, 10);
updateConn();
updateSync();
processQueue();
renderRecent();
loadFrota();
loadBorracheiros();
seedSeqFromDB();

// tenta sincronizar periodicamente enquanto o app estiver aberto
// (cobre o caso de abrir rápido, salvar e fechar antes do evento "online" disparar)
setInterval(processQueue, 60000);
