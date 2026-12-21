// certificate.js — 증명서 발급 탭 (재직증명서)
// 직원 정보를 등록해두고, 법인정보/인감관리에 저장된 값을 그대로 끌어와 재직증명서 PDF를 만들어요.
// 발급한 PDF는 데이터 폴더에 저장되고, 발급대장에 번호·용도·발급자가 남아요.
// 주민등록번호는 일부러 받지 않아요 (생년월일까지만 표시).

FILES.certificates = "certificates.json";
DEFAULTS.certificates = { employees: [], issued: [] };

const CERT_FONT = '"Noto Serif KR", "Nanum Myeongjo", "AppleMyungjo", "Batang", serif';
const CERT_FONT_CSS = [400, 700].map((w) => `https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-kr@5.3.2/${w}.css`);

// todayStr()는 UTC 기준이라 오전 9시 전에는 어제 날짜가 나와요. 증명서 날짜는 로컬 기준으로 따로 구해요.
function certToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function certDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "";
}
// 발급번호: 연도별 일련번호. 예) 제2026-001호
function certNextNo(issued, issueDate) {
  const year = (issueDate || certToday()).slice(0, 4);
  const max = issued.reduce((m, r) => {
    const hit = /^제(\d{4})-(\d+)호$/.exec(r.no || "");
    return hit && hit[1] === year ? Math.max(m, Number(hit[2])) : m;
  }, 0);
  return `제${year}-${String(max + 1).padStart(3, "0")}호`;
}
// 등기 임원 중 대표이사가 있으면 그 직함을, 없으면(사내이사 1인 법인 등) "대표자"로 표시해요.
function certRepresentative(corp) {
  const officers = corp.officers || [];
  const ceo = officers.find((o) => /대표/.test(o.role || ""));
  if (ceo) return { title: ceo.role, name: ceo.name };
  return { title: "대표자", name: officers.length === 1 ? officers[0].name : "" };
}
// 발급 가능한지 확인하고, 안 되면 이유를 돌려줘요.
function certProblem(emp, f) {
  if (!emp) return "직원을 선택해주세요.";
  if (!emp.name || !emp.birth || !emp.position || !emp.hireDate) return "직원의 성명·생년월일·직위·입사일을 먼저 채워주세요.";
  if (!certDate(f.issueDate)) return "발급일을 입력해주세요.";
  if (emp.hireDate > f.issueDate) return "입사일이 발급일보다 늦어요.";
  if (emp.leaveDate && emp.leaveDate < f.issueDate) return "발급일 기준으로 이미 퇴사한 직원이라 재직증명서를 발급할 수 없어요.";
  if (!f.repName) return "대표자 성명을 입력해주세요.";
  return "";
}

// 저장 직전에는 항상 드라이브에서 최신본을 다시 읽어요. 읽기에 실패하면 loadModule이 기본값(빈 목록)을
// 돌려주는데, 그대로 저장하면 기존 직원/발급대장이 지워지므로 여기서 멈춰요.
async function loadCertificatesFresh() {
  const data = await loadModule("certificates", true);
  if (data === DEFAULTS.certificates) throw new Error("드라이브에서 최신 데이터를 읽지 못했어요. 잠시 후 다시 시도해주세요.");
  return { ...data, employees: data.employees || [], issued: data.issued || [] };
}

// ---------------- 화면 ----------------
Modules.certificate = async function (ctx) {
  const data = await ctx.load("certificates");
  const employees = [...(data.employees || [])].sort((a, b) => (a.hireDate || "").localeCompare(b.hireDate || ""));
  const issued = data.issued || [];
  const today = certToday();
  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="issueCertBtn" ${employees.length ? "" : "disabled"}>재직증명서 발급</button>
      <button class="btn btn-secondary" id="addEmployeeBtn">+ 직원 등록</button>
    </div>
    <p class="hint" style="margin-top:0">직원을 등록해두면 법인정보와 인감을 자동으로 채워 재직증명서 PDF를 만들어요. 발급한 파일은 데이터 폴더에 저장돼서, 폴더를 공유받은 동료도 볼 수 있어요.</p>
    <div class="panel table-panel cert-panel">
      <h3>직원 (총 ${employees.length}명)</h3>
      ${
        employees.length
          ? `<table class="data-table"><thead><tr><th>성명</th><th>부서</th><th>직위</th><th>입사일</th><th>상태</th><th></th></tr></thead><tbody>
        ${employees
          .map((e) => {
            const left = e.leaveDate && e.leaveDate < today;
            return `<tr>
            <td><b>${esc(e.name)}</b></td><td>${esc(e.dept) || "-"}</td><td>${esc(e.position)}</td><td>${esc(e.hireDate)}</td>
            <td><span class="tag ${left ? "" : "tag-ok"}">${left ? `퇴사 ${esc(e.leaveDate)}` : "재직중"}</span></td>
            <td>
              ${left ? "" : `<button class="btn btn-tiny btn-primary" data-issue-cert="${esc(e.id)}">발급</button>`}
              <button class="btn btn-tiny btn-secondary" data-edit-employee="${esc(e.id)}">수정</button>
              <button class="btn btn-tiny btn-danger" data-del-employee="${esc(e.id)}">삭제</button>
            </td></tr>`;
          })
          .join("")}</tbody></table>`
          : `<div class="empty">등록된 직원이 없어요. "+ 직원 등록"으로 먼저 추가해주세요.</div>`
      }
    </div>
    <div class="panel table-panel cert-panel">
      <h3>발급대장 (총 ${issued.length}건)</h3>
      ${
        issued.length
          ? `<table class="data-table"><thead><tr><th>발급번호</th><th>발급일</th><th>성명</th><th>용도</th><th>제출처</th><th>발급자</th><th></th></tr></thead><tbody>
        ${issued
          .map(
            (r) => `<tr><td>${esc(r.no)}</td><td>${esc(r.issueDate)}</td><td>${esc(r.name)}</td><td>${esc(r.purpose) || "-"}</td><td>${esc(r.submitTo) || "-"}</td><td>${esc(r.issuedBy)}</td>
            <td><button class="btn btn-tiny btn-secondary" data-download-cert="${esc(r.id)}">다운로드</button></td></tr>`
          )
          .join("")}</tbody></table>`
          : `<div class="empty">아직 발급한 증명서가 없어요.</div>`
      }
    </div>`;
};

Modules.employeeForm = function (e) {
  const v = e || {};
  return `
    <h3>${e ? "직원 정보 수정" : "직원 등록"}</h3>
    <div class="form-grid">
      <label>성명 * <input id="e_name" value="${esc(v.name)}"></label>
      <label>생년월일 * <input type="date" id="e_birth" value="${esc(v.birth)}"></label>
      <label>주소 <input id="e_address" value="${esc(v.address)}" placeholder="비워두면 증명서에 주소 줄이 빠져요"></label>
      <label>부서 <input id="e_dept" value="${esc(v.dept)}"></label>
      <label>직위 * <input id="e_position" value="${esc(v.position)}" placeholder="예: 매니저"></label>
      <label>담당업무 <input id="e_duty" value="${esc(v.duty)}"></label>
      <label>입사일 * <input type="date" id="e_hireDate" value="${esc(v.hireDate)}"></label>
      <label>퇴사일 (재직 중이면 비워두세요) <input type="date" id="e_leaveDate" value="${esc(v.leaveDate)}"></label>
    </div>
    <div class="modal-actions">
      <button class="btn btn-secondary" data-close>취소</button>
      <button class="btn btn-primary" id="saveEmployeeBtn">저장</button>
    </div>`;
};

Modules.certificateForm = function (employees, corp, selectedId) {
  const rep = certRepresentative(corp);
  const seals = corp.seals || {};
  const sealOpts = [["usage", "사용인감"], ["corporate", "법인인감"]].filter(([k]) => seals[k] && seals[k].imageDataUrl);
  return `
    <h3>재직증명서 발급</h3>
    <div class="cert-issue">
      <div class="form-grid">
        <label>직원 <select id="cert_emp">${employees.map((e) => `<option value="${esc(e.id)}" ${e.id === selectedId ? "selected" : ""}>${esc(e.name)} · ${esc(e.position)}</option>`).join("")}</select></label>
        <label>용도 <input id="cert_purpose" list="certPurposes" placeholder="예: 금융기관 제출용"></label>
        <datalist id="certPurposes"><option value="금융기관 제출용"><option value="관공서 제출용"><option value="비자 신청용"><option value="지원사업 신청용"></datalist>
        <label>제출처 <input id="cert_submitTo" placeholder="선택"></label>
        <label>발급일 <input type="date" id="cert_issueDate" value="${certToday()}"></label>
        <label>대표자 직함 <input id="cert_repTitle" value="${esc(rep.title)}"></label>
        <label>대표자 성명 <input id="cert_repName" value="${esc(rep.name)}"></label>
        <label>날인 <select id="cert_seal">${sealOpts.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}<option value="">날인 없음 (출력 후 직접 날인)</option></select></label>
        <p class="hint cert-problem" id="certProblem"></p>
      </div>
      <div class="cert-preview"><canvas id="certCanvas" aria-label="재직증명서 미리보기"></canvas></div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-secondary" data-close>취소</button>
      <button class="btn btn-primary" id="confirmCertBtn">PDF 발급</button>
    </div>`;
};

// ---------------- 증명서 그리기 (A4, 300dpi 캔버스 → PDF) ----------------
// 미리보기와 PDF가 같은 그림을 쓰기 때문에, 화면에서 본 그대로 출력돼요.
function ensureCertFontCss() {
  return Promise.all(
    CERT_FONT_CSS.map((href) => {
      if (document.querySelector(`link[href="${href}"]`)) return null;
      return new Promise((resolve) => {
        const l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = href;
        l.onload = l.onerror = resolve; // 글꼴을 못 받아도 기기의 명조체로 계속 진행해요.
        document.head.appendChild(l);
      });
    })
  );
}

function loadCertImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("인감 이미지를 불러오지 못했어요."));
    img.src = src;
  });
}

// d: { no, emp, corp, purpose, submitTo, issueDate, repTitle, repName, sealImage }
async function drawCertificate(canvas, d) {
  const { emp, corp } = d;
  const fullCompany = corp.name || "";
  const company = fullCompany.replace(/\s*\([A-Za-z0-9 .,&-]+\)\s*$/, ""); // 서명란에는 영문 병기를 빼요.
  const blankDate = "          년      월      일";
  const period = emp.hireDate ? `${certDate(emp.hireDate)}  ~  현재` : `${blankDate}  ~  현재`;

  const sections = [
    ["인적사항", [
      [["성    명", emp.name], ["생년월일", certDate(emp.birth)]],
      ...(emp.address || d.blank ? [[["주    소", emp.address]]] : []),
    ]],
    ["재직사항", [
      [["회 사 명", fullCompany], ["사업자등록번호", corp.bizNo]],
      [["소 재 지", corp.address]],
      [["부    서", emp.dept], ["직    위", emp.position]],
      ...(emp.duty || d.blank ? [[["담당업무", emp.duty]]] : []),
      [["재직기간", period]],
    ]],
    ["발급사항", [[["용    도", d.purpose], ["제 출 처", d.submitTo]]]],
  ];

  const statement = "위 사람은 위와 같이 당사에 재직하고 있음을 증명합니다.";
  const issueText = certDate(d.issueDate) || blankDate;
  await ensureCertFontCss();
  const allText = JSON.stringify(sections) + statement + issueText + company + d.repTitle + d.repName + (d.no || "") + "재직증명서발급번호(인)";
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 40px "Noto Serif KR"`, allText).catch(() => null)));
  const sealImg = d.sealImage ? await loadCertImage(d.sealImage) : null;

  const S = 300 / 25.4; // 1mm = 11.8px
  const W = 210, H = 297, L = 22, R = W - 22;
  canvas.width = Math.round(W * S);
  canvas.height = Math.round(H * S);
  const g = canvas.getContext("2d");
  g.scale(S, S);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.textBaseline = "middle";
  const PT = 25.4 / 72;
  const font = (pt, w) => (g.font = `${w || 400} ${pt * PT}px ${CERT_FONT}`);
  const text = (s, x, y, align) => {
    g.textAlign = align || "left";
    g.fillText(s, x, y);
  };
  const wrap = (s, max) => {
    const lines = [""];
    for (const word of String(s || "").split(/(?<= )/)) {
      if (g.measureText(lines[lines.length - 1] + word.trimEnd()).width <= max) {
        lines[lines.length - 1] += word;
        continue;
      }
      if (lines[lines.length - 1]) lines.push("");
      for (const ch of word) {
        if (g.measureText(lines[lines.length - 1] + ch).width > max) lines.push("");
        lines[lines.length - 1] += ch;
      }
    }
    return lines.map((l) => l.trimEnd());
  };

  g.fillStyle = "#111";
  g.strokeStyle = "#222";
  font(10.5);
  text(`발급번호  ${d.no || ""}`, L, 26);
  font(27, 700);
  text("재  직  증  명  서", W / 2, 48, "center");

  let y = 68;
  const labelW = 31, half = (R - L) / 2, pad = 3.5, lineH = 5.6;
  for (const [title, rows] of sections) {
    font(11.5, 700);
    text(title, L, y);
    y += 5;
    const top = y;
    for (const cells of rows) {
      font(11);
      const cellW = cells.length === 2 ? half : R - L;
      const wrapped = cells.map(([, v]) => wrap(v, cellW - labelW - pad * 2));
      const h = Math.max(11, Math.max(...wrapped.map((w) => w.length)) * lineH + 5);
      cells.forEach(([label], i) => {
        const x = L + i * half;
        g.fillStyle = "#f3f4f6";
        g.fillRect(x, y, labelW, h);
        g.fillStyle = "#111";
        font(10.5, 700);
        text(label, x + labelW / 2, y + h / 2, "center");
        font(11);
        wrapped[i].forEach((l, k) => text(l, x + labelW + pad, y + h / 2 + (k - (wrapped[i].length - 1) / 2) * lineH));
        g.lineWidth = 0.15;
        g.strokeRect(x, y, cellW, h);
        g.beginPath();
        g.moveTo(x + labelW, y);
        g.lineTo(x + labelW, y + h);
        g.stroke();
      });
      y += h;
    }
    g.lineWidth = 0.45;
    g.strokeRect(L, top, R - L, y - top);
    y += 10;
  }

  y = Math.max(y + 10, 208);
  font(13);
  text(statement, W / 2, y, "center");
  font(12.5);
  text(issueText, W / 2, y + 17, "center");
  font(17, 700);
  text(company, W / 2, y + 35, "center");
  // 대표자 줄: "(인)" 위에 도장이 겹치게 찍어요.
  font(13.5, 400);
  const line = `${d.repTitle || ""}    ${d.repName || ""}`;
  const mark = "(인)";
  const gap = 8;
  const lineW = g.measureText(line).width, markW = g.measureText(mark).width;
  const x0 = (W - lineW - gap - markW) / 2;
  text(line, x0, y + 47);
  g.fillStyle = "#777";
  text(mark, x0 + lineW + gap, y + 47);
  if (sealImg) {
    const sh = 19, sw = sh * (sealImg.naturalWidth / sealImg.naturalHeight); // 실제 인감 크기 ≈ 19mm
    g.drawImage(sealImg, x0 + lineW + gap + markW / 2 - sw / 2, y + 47 - sh / 2, sw, sh);
  }
}

async function certificateToPdf(canvas, title) {
  await loadScriptOnce(PDF_LIB_SRC);
  const doc = await PDFLib.PDFDocument.create();
  doc.setTitle(title);
  const png = await doc.embedPng(canvas.toDataURL("image/png"));
  const page = doc.addPage([595.28, 841.89]);
  page.drawImage(png, { x: 0, y: 0, width: 595.28, height: 841.89 });
  return doc.save();
}

function downloadPdfBytes(bytes, fileName) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------- 이벤트 ----------------
function openEmployeeForm(emp) {
  openModal(Modules.employeeForm(emp));
  $("#saveEmployeeBtn").addEventListener("click", async () => {
    const rec = { id: emp ? emp.id : uid() };
    ["name", "birth", "address", "dept", "position", "duty", "hireDate", "leaveDate"].forEach((k) => (rec[k] = $("#e_" + k).value.trim()));
    if (!rec.name || !rec.birth || !rec.position || !rec.hireDate) return alert("성명, 생년월일, 직위, 입사일은 꼭 입력해주세요.");
    if (rec.leaveDate && rec.leaveDate < rec.hireDate) return alert("퇴사일이 입사일보다 빨라요.");
    const btn = $("#saveEmployeeBtn");
    btn.disabled = true;
    try {
      const d = await loadCertificatesFresh();
      const idx = d.employees.findIndex((e) => e.id === rec.id);
      if (idx >= 0) d.employees[idx] = rec;
      else d.employees.push(rec);
      await saveModule("certificates", d);
      closeModal();
      refreshCurrentTab();
    } catch (err) {
      console.error(err);
      setSyncStatus("저장 실패", false);
      alert("저장하지 못했어요: " + (err?.message || "알 수 없는 오류"));
      btn.disabled = false;
    }
  });
}

async function openCertificateForm(selectedId) {
  const [data, corp] = await Promise.all([loadModule("certificates"), loadModule("corp")]);
  if (!corp.name) return alert("법인정보 탭에서 회사명을 먼저 등록해주세요.");
  const today = certToday();
  const employees = (data.employees || []).filter((e) => !e.leaveDate || e.leaveDate >= today);
  if (!employees.length) return alert("재직 중인 직원이 없어요.");
  openModal(Modules.certificateForm(employees, corp, selectedId), { wide: true });

  const read = (no) => {
    const f = { purpose: $("#cert_purpose").value.trim(), submitTo: $("#cert_submitTo").value.trim(), issueDate: $("#cert_issueDate").value, repTitle: $("#cert_repTitle").value.trim(), repName: $("#cert_repName").value.trim() };
    const sealType = $("#cert_seal").value;
    return { ...f, no, corp, sealType, emp: employees.find((e) => e.id === $("#cert_emp").value), sealImage: sealType ? corp.seals[sealType].imageDataUrl : null };
  };
  let seq = 0;
  const preview = async () => {
    const mine = ++seq;
    const d = read(certNextNo(data.issued || [], $("#cert_issueDate").value));
    const problem = certProblem(d.emp, d);
    $("#certProblem").textContent = problem;
    $("#confirmCertBtn").disabled = !!problem;
    const tmp = document.createElement("canvas"); // 입력이 빨라도 마지막 내용만 화면에 반영되게 해요.
    try {
      await drawCertificate(tmp, d);
    } catch (err) {
      console.error(err);
      if (mine === seq && $("#certProblem")) $("#certProblem").textContent = err.message;
      return;
    }
    const cv = $("#certCanvas");
    if (mine !== seq || !cv) return;
    // 300dpi 원본을 그대로 줄이면 글자가 깨져 보여서, 화면 크기에 맞춰 부드럽게 줄여 그려요.
    cv.width = Math.min(tmp.width, Math.round((cv.clientWidth || 540) * Math.max(2, window.devicePixelRatio || 1)));
    cv.height = Math.round((cv.width * tmp.height) / tmp.width);
    const pg = cv.getContext("2d");
    pg.imageSmoothingQuality = "high";
    pg.drawImage(tmp, 0, 0, cv.width, cv.height);
  };
  let timer;
  $$(".cert-issue input, .cert-issue select").forEach((el) =>
    el.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(preview, 200);
    })
  );
  preview();

  $("#confirmCertBtn").addEventListener("click", async () => {
    const btn = $("#confirmCertBtn");
    const form = read("");
    const problem = certProblem(form.emp, form);
    if (problem) return alert(problem);
    btn.disabled = true;
    btn.textContent = "발급 중...";
    try {
      const no = certNextNo((await loadCertificatesFresh()).issued, form.issueDate);
      const canvas = document.createElement("canvas");
      await drawCertificate(canvas, { ...form, no });
      const fileName = `재직증명서_${form.emp.name}_${no.slice(1, -1)}.pdf`;
      const bytes = await certificateToPdf(canvas, `재직증명서 ${no}`);
      setSyncStatus("저장 중...", true);
      const uploaded = await Drive.uploadDocument(dataFolderId, new File([bytes], fileName, { type: "application/pdf" }), null);
      const d = await loadCertificatesFresh();
      d.issued.unshift({
        id: uid(), no, type: "재직증명서", employeeId: form.emp.id, name: form.emp.name, purpose: form.purpose, submitTo: form.submitTo,
        issueDate: form.issueDate, sealType: form.sealType, issuedBy: ctx.user.name || ctx.user.email, createdAt: new Date().toISOString(), fileId: uploaded.id, fileName,
      });
      await saveModule("certificates", d);
      downloadPdfBytes(bytes, fileName);
      closeModal();
      refreshCurrentTab();
    } catch (err) {
      console.error(err);
      setSyncStatus("발급 실패", false);
      alert("증명서를 발급하지 못했어요: " + (err?.message || "알 수 없는 오류"));
      btn.disabled = false;
      btn.textContent = "PDF 발급";
    }
  });
}

function bindCertificateEvents() {
  const find = async (key, id) => ((await loadModule("certificates"))[key] || []).find((x) => x.id === id);
  $("#addEmployeeBtn")?.addEventListener("click", () => openEmployeeForm(null));
  $("#issueCertBtn")?.addEventListener("click", () => openCertificateForm());
  $$("[data-issue-cert]").forEach((b) => b.addEventListener("click", () => openCertificateForm(b.dataset.issueCert)));
  $$("[data-edit-employee]").forEach((b) => b.addEventListener("click", async () => openEmployeeForm(await find("employees", b.dataset.editEmployee))));
  $$("[data-del-employee]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("직원 정보를 삭제할까요? 퇴사한 경우에는 삭제 대신 '수정'에서 퇴사일을 입력해주세요. (발급대장은 그대로 남아요)")) return;
      try {
        const d = await loadCertificatesFresh();
        d.employees = d.employees.filter((e) => e.id !== b.dataset.delEmployee);
        await saveModule("certificates", d);
        refreshCurrentTab();
      } catch (err) {
        console.error(err);
        setSyncStatus("삭제 실패", false);
        alert("삭제하지 못했어요: " + (err?.message || "알 수 없는 오류"));
      }
    })
  );
  $$("[data-download-cert]").forEach((b) =>
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        const r = await find("issued", b.dataset.downloadCert);
        const { base64 } = await Drive.downloadFileAsBase64(r.fileId);
        downloadPdfBytes(base64ToUint8(base64), r.fileName);
      } catch (err) {
        console.error(err);
        alert("다운로드에 실패했어요.");
      } finally {
        b.disabled = false;
      }
    })
  );
}
