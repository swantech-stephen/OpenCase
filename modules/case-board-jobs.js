// Function Module: runs the case board's slow work (arranging, 3D best angle and spread) in a Web Worker
// (case-board-worker.js) and shows its progress in a bar across the top of the board, with Cancel. One job at a
// time: starting another cancels the one running. Without workers (or if the worker can't start) the same work
// runs here on the page, as before.

const WORKER_URL = new URL("./case-board-worker.js", import.meta.url);
let boardWorker = null, boardWorkerFailed = false, jobSeq = 0, currentJob = null;

function boardJobWorker() {
  if (boardWorker || boardWorkerFailed || typeof Worker !== "function") return boardWorker;
  try {
    boardWorker = new Worker(WORKER_URL);
    boardWorker.onmessage = ev => {
      const { id, progress, result, error } = ev.data || {};
      if (!currentJob || currentJob.id !== id) return;
      if (progress != null) { caseBoardShowProgress(currentJob.label, progress); return; }
      const job = currentJob;
      currentJob = null;
      caseBoardShowProgress(null);
      if (error) job.reject(new Error(error)); else job.resolve(result);
    };
    boardWorker.onerror = ev => {
      // The worker couldn't load (an old browser, a blocked script): run jobs on the page from now on
      ev.preventDefault?.();
      boardWorkerFailed = true;
      boardWorker = null;
      const job = currentJob;
      currentJob = null;
      if (job) runOnPage(job).then(job.resolve, job.reject);
    };
  } catch {
    boardWorkerFailed = true;
    boardWorker = null;
  }
  return boardWorker;
}

// The same work on the page (the page freezes until it's done, but the bar shows first)
function runOnPage({ op, input, label }) {
  caseBoardShowProgress(label, 0);
  return new Promise((resolve, reject) => setTimeout(() => {
    try {
      let result;
      if (op === "arrange") result = CaseBoardLayout.arrangeData(input, input.mode);
      else if (op === "bestAngle") result = CaseBoard3D.bestAngle(input.pts, input.links);
      else if (op === "spread3d") {
        const { pos } = CaseBoard3D.spreadOut(input.pts, input.links);
        const pts = input.pts.map(p => (pos[p.id] ? Object.assign({}, p, { x: pos[p.id].x + p.w / 2, y: pos[p.id].y + p.h / 2 }) : p));
        result = { pos, best: CaseBoard3D.bestAngle(pts, input.links) };
      }
      resolve(result);
    } catch (err) { reject(err); } finally { caseBoardShowProgress(null); }
  }, 30));
}

/**
 * Runs `op` ("arrange", "bestAngle" or "spread3d") on `input`, showing `label` and the progress. Resolves with the
 * result, or with null when it was cancelled (by Cancel, or by another job starting).
 */
window.caseBoardJob = function caseBoardJob(op, input, label) {
  caseBoardCancelJob();
  return new Promise((resolve, reject) => {
    const job = { id: ++jobSeq, op, input, label, resolve, reject };
    const worker = boardJobWorker();
    if (!worker) { runOnPage(job).then(resolve, reject); return; }
    currentJob = job;
    caseBoardShowProgress(label, 0);
    worker.postMessage({ id: job.id, op, input });
  });
};

window.caseBoardJobRunning = function caseBoardJobRunning() {
  return Boolean(currentJob);
};

// Stops the running job: the worker is thrown away (a new one starts with the next job) and the job resolves null
window.caseBoardCancelJob = function caseBoardCancelJob() {
  if (!currentJob) return;
  const job = currentJob;
  currentJob = null;
  if (boardWorker) { boardWorker.terminate(); boardWorker = null; }
  caseBoardShowProgress(null);
  job.resolve(null);
};

// Puts the bar back after the board is redrawn while a job runs
window.caseBoardRestoreProgress = function caseBoardRestoreProgress() {
  const s = caseBoardShowProgress.state;
  if (s && currentJob) caseBoardShowProgress(s.label, s.fraction);
};

// The bar across the top of the board (label and fraction done); null hides it
window.caseBoardShowProgress = function caseBoardShowProgress(label, fraction = 0) {
  caseBoardShowProgress.state = label == null ? null : { label, fraction };
  const root = document.getElementById("caseBoard");
  if (!root) return;
  let bar = root.querySelector(".board-progress");
  if (label == null) { bar?.remove(); root.classList.remove("is-busy"); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "board-progress";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.innerHTML = `<div class="board-progress-fill"></div><span class="board-progress-text"></span>
      <button type="button" class="btn btn-small board-progress-cancel" onclick="caseBoardCancelJob()">Cancel</button>`;
    root.prepend(bar);
  }
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  root.classList.add("is-busy");
  bar.setAttribute("aria-valuenow", String(pct));
  bar.setAttribute("aria-label", label);
  bar.querySelector(".board-progress-fill").style.width = `${Math.max(3, pct)}%`;
  bar.querySelector(".board-progress-text").textContent = `${label}… ${pct}%`;
};
