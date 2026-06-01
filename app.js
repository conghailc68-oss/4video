/* ── State ── */
let jobs = [];
let jobCounter = 0;
let running = new Set();
let jobQueue = [];
let isProcessing = false;
let minuteStarts = [];

const MODELS = ['Veo 3-Fast', 'Veo 3', 'Veo 2', 'Veo 2-Turbo', 'Kling 1.6', 'Sora', 'Gen-3 Alpha'];
const RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const INPUT_TYPES = ['Văn bản thành video', 'Ảnh thành video', 'Khung thành video'];

/* ── Utilities ── */
function ts() {
  return new Date().toTimeString().slice(0, 8);
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/* ── Logging ── */
function log(msg, type = 'info') {
  const panel = document.getElementById('log-panel');
  const cls = { success: 'log-success', error: 'log-error', warn: 'log-warn' }[type] || 'log-info';
  const div = document.createElement('div');
  div.className = 'log-line';
  div.innerHTML = `<span class="log-time">${ts()}</span><span class="${cls}">${escHtml(msg)}</span>`;
  panel.appendChild(div);
  panel.scrollTop = panel.scrollHeight;
}

function clearLog() {
  document.getElementById('log-panel').innerHTML =
    `<div class="log-line"><span class="log-time">${ts()}</span><span class="log-info">Đã xóa nhật ký.</span></div>`;
}

/* ── Settings ── */
function updateSettings() {
  const rl = parseInt(document.getElementById('rate-limit').value) || 4;
  document.getElementById('rate-badge').textContent = `giới hạn ${rl} video/phút`;
}

/* ── Job management ── */
function addJob(prefill = {}) {
  if (jobs.length >= 50) { log('Đã đạt giới hạn 50 việc.', 'warn'); return; }
  jobCounter++;
  const job = {
    id: jobCounter,
    prompt: prefill.prompt || '',
    type: prefill.type || INPUT_TYPES[0],
    model: prefill.model || MODELS[0],
    ratio: prefill.ratio || '16:9',
    qty: prefill.qty || 1,
    file: null,
    fileName: '',
    status: 'pending',
    videos: [],
    retries: 0,
    _progress: null,
  };
  jobs.push(job);
  renderJobs();
  updateStats();
  return job;
}

function removeJob(id) {
  const j = jobs.find(x => x.id === id);
  if (j && (j.status === 'running' || j.status === 'queued')) {
    log('Không thể xóa việc đang chạy.', 'warn'); return;
  }
  jobs = jobs.filter(x => x.id !== id);
  renderJobs();
  updateStats();
}

function clearDone() {
  jobs = jobs.filter(x => x.status !== 'done');
  renderJobs();
  updateStats();
}

function handleFile(id, inp) {
  const j = jobs.find(x => x.id === id);
  if (!j || !inp.files[0]) return;
  j.file = inp.files[0];
  j.fileName = j.file.name;
  renderJobs();
}

/* ── Rendering ── */
function renderJobs() {
  const tb = document.getElementById('jobs-body');
  if (jobs.length === 0) {
    tb.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:28px;color:var(--hint)">Chưa có việc nào. Nhấn "+ Thêm hàng" để bắt đầu.</td></tr>`;
    document.getElementById('totals-info').textContent = '';
    return;
  }
  tb.innerHTML = jobs.map((j, i) => renderRow(j, i)).join('');

  jobs.forEach(j => {
    const sel = document.getElementById('type-' + j.id);
    if (sel) sel.addEventListener('change', e => {
      j.type = e.target.value;
      const fc = document.getElementById('file-cell-' + j.id);
      if (fc) fc.style.opacity = j.type === INPUT_TYPES[0] ? '.3' : '1';
    });
    ['prompt', 'model', 'ratio', 'qty'].forEach(field => {
      const el = document.getElementById(field + '-' + j.id);
      if (el) el.addEventListener('change', e => {
        j[field] = field === 'qty' ? (parseInt(e.target.value) || 1) : e.target.value;
      });
    });
    const pr = document.getElementById('prompt-' + j.id);
    if (pr) pr.addEventListener('input', e => j.prompt = e.target.value);
  });

  const done = jobs.filter(x => x.status === 'done').length;
  document.getElementById('btn-dl-all').style.display = done > 0 ? 'inline-flex' : 'none';
  const totalVideos = jobs.reduce((s, j) => s + j.qty, 0);
  document.getElementById('totals-info').innerHTML =
    `<strong>${jobs.length}</strong> việc &nbsp;·&nbsp; <strong>${totalVideos}</strong> video tổng cộng`;
}

function renderRow(j, i) {
  const locked = j.status === 'running' || j.status === 'queued';
  const dis = locked ? 'disabled' : '';
  const modelOpts = MODELS.map(m => `<option${j.model === m ? ' selected' : ''}>${m}</option>`).join('');
  const ratioOpts = RATIOS.map(r => `<option${j.ratio === r ? ' selected' : ''}>${r}</option>`).join('');
  const typeOpts  = INPUT_TYPES.map(t => `<option${j.type === t ? ' selected' : ''}>${t}</option>`).join('');
  const fileOp = j.type !== INPUT_TYPES[0];
  const fileClass = j.fileName ? 'file-btn has-file' : 'file-btn';
  const fileLabel = j.fileName
    ? j.fileName.slice(0, 12) + (j.fileName.length > 12 ? '…' : '')
    : '<i class="ti ti-upload"></i> tải lên';
  const prog = j.status === 'running' && j._progress != null
    ? `<div class="progress-bar" style="margin-top:4px"><div class="progress-fill" style="width:${j._progress}%"></div></div>` : '';

  return `<tr class="job-row" id="row-${j.id}">
    <td style="color:var(--hint);font-size:11px">${i + 1}</td>
    <td><input type="text" id="prompt-${j.id}" value="${escHtml(j.prompt)}" placeholder="mô tả nội dung video…" ${dis}></td>
    <td><select id="type-${j.id}" ${dis}>${typeOpts}</select></td>
    <td><select id="model-${j.id}" ${dis}>${modelOpts}</select></td>
    <td><select id="ratio-${j.id}" ${dis}>${ratioOpts}</select></td>
    <td><input type="number" id="qty-${j.id}" value="${j.qty}" min="1" max="10" ${dis} style="width:50px;text-align:center"></td>
    <td id="file-cell-${j.id}" style="opacity:${fileOp ? 1 : .3}">
      <label class="${fileClass}" for="file-input-${j.id}">${fileLabel}</label>
      <input type="file" id="file-input-${j.id}" accept="image/*" ${dis} onchange="handleFile(${j.id},this)">
    </td>
    <td>${statusBadge(j)}${prog}</td>
    <td>
      ${renderActions(j)}
      <button class="btn sm danger" style="margin-left:4px" onclick="removeJob(${j.id})" ${dis} title="Xóa việc này"><i class="ti ti-trash"></i></button>
    </td>
  </tr>`;
}

function statusBadge(j) {
  const map = {
    pending: `<span class="status-badge badge-pending"><span class="dot"></span>chờ</span>`,
    queued:  `<span class="status-badge badge-queued"><span class="dot"></span>hàng đợi</span>`,
    running: `<span class="status-badge badge-running"><span class="dot spin"></span>đang chạy</span>`,
    done:    `<span class="status-badge badge-done"><span class="dot"></span>xong ×${j.videos.length}</span>`,
    error:   `<span class="status-badge badge-error"><span class="dot"></span>thất bại</span>`,
  };
  return map[j.status] || '';
}

function renderActions(j) {
  let out = '';
  if (j.status === 'done') {
    out += `<button class="view-btn" onclick="viewVideo(${j.id})"><i class="ti ti-eye"></i> xem</button> `;
    out += `<button class="dl-btn" onclick="fakeDownload(${j.id})"><i class="ti ti-download"></i> lưu</button>`;
  }
  if (j.status === 'error') {
    out += `<button class="retry-btn" onclick="retryJob(${j.id})"><i class="ti ti-refresh"></i> thử lại</button>`;
  }
  return out;
}

function updateJobRow(j) {
  const fill = document.querySelector(`#row-${j.id} .progress-fill`);
  if (fill) fill.style.width = j._progress + '%';
}

/* ── Stats ── */
function updateStats() {
  document.getElementById('s-total').textContent   = jobs.length;
  document.getElementById('s-queued').textContent  = jobs.filter(x => x.status === 'queued').length;
  document.getElementById('s-running').textContent = jobs.filter(x => x.status === 'running').length;
  document.getElementById('s-done').textContent    = jobs.filter(x => x.status === 'done').length;
  document.getElementById('s-failed').textContent  = jobs.filter(x => x.status === 'error').length;

  const total = jobs.length;
  const fin = jobs.filter(x => x.status === 'done' || x.status === 'error').length;
  const prog = document.getElementById('overall-progress');
  if (isProcessing || fin > 0) {
    prog.style.display = 'flex';
    document.getElementById('progress-text').textContent = `${fin} / ${total} hoàn thành`;
    document.getElementById('progress-fill').style.width = total > 0 ? Math.round(fin / total * 100) + '%' : '0%';
  } else {
    prog.style.display = 'none';
  }
  const done = jobs.filter(x => x.status === 'done').length;
  document.getElementById('btn-dl-all').style.display = done > 0 ? 'inline-flex' : 'none';
}

/* ── Rate limiting ── */
function canStartNow() {
  const rl = parseInt(document.getElementById('rate-limit').value) || 4;
  const now = Date.now();
  minuteStarts = minuteStarts.filter(t => now - t < 60000);
  return minuteStarts.length < rl;
}
function recordStart() { minuteStarts.push(Date.now()); }

/* ── Queue engine ── */
async function submitAll() {
  const pending = jobs.filter(x => x.status === 'pending');
  if (pending.length === 0) { log('Không có việc nào đang chờ.', 'warn'); return; }

  const empty = pending.filter(j => !j.prompt.trim());
  if (empty.length) {
    log(`${empty.length} việc chưa có mô tả — vui lòng điền đầy đủ.`, 'warn');
    empty.forEach(j => { j.status = 'error'; });
    renderJobs(); updateStats(); return;
  }

  isProcessing = true;
  log(`Đang gửi ${pending.length} việc vào hàng đợi…`);
  pending.forEach(j => { j.status = 'queued'; jobQueue.push(j.id); });
  renderJobs(); updateStats();
  document.getElementById('btn-submit').disabled = true;
  processQueue();
}

async function processQueue() {
  const maxConcur = parseInt(document.getElementById('concurrency').value) || 4;
  while (jobQueue.length > 0 || running.size > 0) {
    while (running.size < maxConcur && jobQueue.length > 0) {
      if (!canStartNow()) {
        log('Đã đạt giới hạn tốc độ. Đang chờ 5 giây…', 'warn');
        await sleep(5000);
        continue;
      }
      const id = jobQueue.shift();
      const j = jobs.find(x => x.id === id);
      if (!j || j.status === 'error') continue;
      running.add(id);
      recordStart();
      runJob(j).finally(() => { running.delete(id); updateStats(); });
    }
    await sleep(500);
    updateStats();
  }
  isProcessing = false;
  document.getElementById('btn-submit').disabled = false;
  const done = jobs.filter(x => x.status === 'done').length;
  const failed = jobs.filter(x => x.status === 'error').length;
  log(`Hàng đợi hoàn tất. ${done} thành công, ${failed} thất bại.`, done > 0 && failed === 0 ? 'success' : 'info');
  updateStats();
}

async function runJob(j) {
  j.status = 'running'; j._progress = 0;
  renderJobs();
  log(`[Việc ${j.id}] Bắt đầu: "${j.prompt.slice(0, 45)}${j.prompt.length > 45 ? '…' : ''}" (${j.model}, ${j.ratio}, ×${j.qty})`);

  try {
    const videoUrls = await submitJobToAPI(j, (pct) => {
      j._progress = Math.round(pct);
      updateJobRow(j);
    });

    j.status = 'done';
    j._progress = null;
    j.videos = videoUrls.map((url, i) => ({ id: i + 1, url }));
    log(`[Việc ${j.id}] Hoàn thành — đã tạo ${j.videos.length} video.`, 'success');

  } catch (err) {
    j.status = 'error';
    j._progress = null;
    log(`[Việc ${j.id}] Lỗi: ${err.message}`, 'error');
  }

  renderJobs(); updateStats();
}

function retryJob(id) {
  const j = jobs.find(x => x.id === id);
  if (!j) return;
  j.status = 'queued'; j.retries++;
  jobQueue.push(id);
  running.delete(id);
  log(`[Việc ${j.id}] Đã xếp lại hàng để thử lại.`, 'warn');
  renderJobs(); updateStats();
  if (!isProcessing) { isProcessing = true; processQueue(); }
}

/* ── Video modal ── */
function viewVideo(id) {
  const j = jobs.find(x => x.id === id);
  if (!j) return;
  document.getElementById('modal-title').textContent = `Video — Việc #${j.id} (${j.qty} đầu ra)`;
  document.getElementById('modal-prompt').textContent = j.prompt;
  document.getElementById('video-modal').classList.add('open');
}
function closeModal() { document.getElementById('video-modal').classList.remove('open'); }

/* ── Download actions ── */
function fakeDownload(id) {
  const j = jobs.find(x => x.id === id);
  if (!j) return;
  j.videos.forEach((v, i) => {
    if (!v.url || v.url === '#') { log(`[Việc ${j.id}] Không có URL video để tải.`, 'warn'); return; }
    const a = document.createElement('a');
    a.href = v.url;
    a.download = `vidqueue_job${j.id}_video${i + 1}.mp4`;
    a.click();
  });
  log(`[Việc ${j.id}] Đang tải ${j.videos.length} video…`, 'success');
}

function downloadAll() {
  const done = jobs.filter(x => x.status === 'done');
  let count = 0;
  done.forEach(j => {
    j.videos.forEach((v, i) => {
      if (!v.url || v.url === '#') return;
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = v.url;
        a.download = `vidqueue_job${j.id}_video${i + 1}.mp4`;
        a.click();
      }, count * 300);
      count++;
    });
  });
  log(`Đang tải ${count} video từ ${done.length} việc…`, 'success');
}

/* ── Init ── */
document.getElementById('btn-add-job').addEventListener('click', () => addJob());
document.getElementById('video-modal').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeModal();
});

addJob({ prompt: 'Flycam quét qua thung lũng mờ sương lúc bình minh', type: 'Văn bản thành video', model: 'Veo 3-Fast', ratio: '16:9', qty: 2 });
addJob({ prompt: 'Phố phường cyberpunk đèn neon trong mưa đêm', type: 'Văn bản thành video', model: 'Veo 3', ratio: '9:16', qty: 1 });
addJob({ prompt: 'Sóng biển vỗ vào ghềnh đá, quay chậm', type: 'Ảnh thành video', model: 'Veo 2', ratio: '16:9', qty: 1 });
updateStats();
log('Đã tải 3 việc mẫu. Thêm việc mới hoặc nhấn "Gửi tất cả".');
