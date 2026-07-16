(() => {
  const byId = id => document.getElementById(id);
  let latest = null;
  let importToken = "";

  const bytes = value => {
    const number = Number(value || 0);
    if (number < 1024) return `${number} B`;
    if (number < 1024 ** 2) return `${(number / 1024).toFixed(1)} KB`;
    if (number < 1024 ** 3) return `${(number / 1024 ** 2).toFixed(1)} MB`;
    return `${(number / 1024 ** 3).toFixed(1)} GB`;
  };

  function notice(message, tone = "") {
    const element = byId("maintenanceNotice");
    element.textContent = message || "";
    element.className = `maintenance-notice${tone ? ` is-${tone}` : ""}`;
  }

  function metric(label, value, warning = false) {
    return `<div class="maintenance-metric ${warning ? "is-warning" : "is-good"}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  }

  function renderMaintenance(data) {
    latest = data;
    const report = data.report || { summary: {} };
    const summary = report.summary || {};
    byId("maintenanceMetrics").innerHTML = [
      metric("数据库状态", data.database?.integrity === "ok" && !data.database?.foreign_key_errors ? "正常" : "需检查", data.database?.integrity !== "ok" || data.database?.foreign_key_errors),
      metric("数据库大小", bytes(data.database?.size)),
      metric("结构版本", `v${data.database?.schema_version || 0}`),
      metric("缺失图片", summary.missing_images || 0, summary.missing_images > 0),
      metric("孤立图片", summary.orphan_images || 0, summary.orphan_images > 0),
      metric("孤立缩略图", summary.orphan_thumbs || 0, summary.orphan_thumbs > 0),
      metric("重复名称", summary.duplicate_names || 0, summary.duplicate_names > 0),
      metric("缺少封面", summary.missing_cover || 0, summary.missing_cover > 0),
      metric("缺少日期", summary.missing_date || 0, summary.missing_date > 0),
    ].join("");
    const issueLines = [];
    if (report.missing_images?.length) issueLines.push(`缺失文件：${report.missing_images.slice(0, 8).join("、")}`);
    if (report.orphan_images?.length) issueLines.push(`孤立图片：${report.orphan_images.slice(0, 8).join("、")}`);
    if (report.duplicate_names?.length) issueLines.push(`重复名称键：${report.duplicate_names.slice(0, 8).join("、")}`);
    if (data.recent_errors?.length) issueLines.push(`最近错误：${data.recent_errors[0].request_id} · ${data.recent_errors[0].error_type}`);
    byId("maintenanceIssues").innerHTML = issueLines.length
      ? issueLines.map(line => `<p>${escapeHtml(line)}</p>`).join("")
      : "<p>没有发现数据库、图片引用或运行错误问题。</p>";
    byId("recycleOrphans").disabled = !(summary.orphan_images || summary.orphan_thumbs);
    renderBackups(data.backups || [], data.restore_pending);
  }

  function renderBackups(backups, restorePending) {
    byId("backupList").innerHTML = backups.length ? backups.map(item => `
      <article class="backup-row" data-backup="${escapeHtml(item.name)}">
        <div><strong>${escapeHtml(item.name)}</strong><small>${bytes(item.size)} · ${escapeHtml(item.modified_at || "")}${restorePending ? " · 已有恢复计划" : ""}</small></div>
        <div class="backup-actions">
          <button type="button" data-backup-action="verify">验证</button>
          <a href="/api/maintenance/backups/${encodeURIComponent(item.name)}" download>下载</a>
          <button type="button" data-backup-action="restore">计划恢复</button>
          <button class="danger" type="button" data-backup-action="delete">删除</button>
        </div>
      </article>`).join("") : "<div class='empty-list'>尚未创建备份。建议先生成第一份可验证快照。</div>";
  }

  async function refreshMaintenance() {
    notice("正在检查数据库与文件引用…");
    try {
      const data = await api("/api/maintenance");
      renderMaintenance(data);
      notice("检查完成", "success");
    } catch (error) {
      notice(error.message, "error");
    }
  }

  byId("openSystemMaintenance")?.addEventListener("click", () => {
    openModal("maintenanceModal", "#refreshMaintenance");
    refreshMaintenance();
  });
  byId("closeSystemMaintenance")?.addEventListener("click", () => closeModal("maintenanceModal"));
  byId("maintenanceModal")?.addEventListener("click", event => { if (event.target === byId("maintenanceModal")) closeModal("maintenanceModal"); });
  byId("refreshMaintenance")?.addEventListener("click", refreshMaintenance);

  const qualityPreference = byId("cosmicQualityPreference");
  if (qualityPreference) {
    qualityPreference.value = localStorage.getItem("toyCabinetCosmicQuality") || "auto";
    qualityPreference.addEventListener("change", () => {
      localStorage.setItem("toyCabinetCosmicQuality", qualityPreference.value);
      applyCosmicQuality();
      notice("宇宙性能档位已保存，场景会自动平滑调整", "success");
    });
  }

  byId("createSystemBackup")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    setControlBusy(button, true, "正在备份");
    notice("正在创建数据库与图片快照，请不要关闭容器…");
    try {
      await api("/api/maintenance/backups", { method: "POST", body: JSON.stringify({ label: "manual" }) });
      await refreshMaintenance();
      notice("备份已经创建并通过完整性检查", "success");
    } catch (error) {
      notice(error.message, "error");
    } finally {
      setControlBusy(button, false);
    }
  });

  byId("recycleOrphans")?.addEventListener("click", async () => {
    const confirmed = await themedDialog({ title: "回收孤立文件", message: "孤立文件将移动到 data/recycle-bin，不会直接删除。", confirmLabel: "移动到回收站" });
    if (!confirmed) return;
    try {
      const result = await api("/api/maintenance/recycle-orphans", { method: "POST", body: "{}" });
      renderMaintenance(result.maintenance);
      notice(`已移动 ${result.moved.length} 个文件到回收站`, "success");
    } catch (error) {
      notice(error.message, "error");
    }
  });

  byId("backupList")?.addEventListener("click", async event => {
    const action = event.target.closest("[data-backup-action]")?.dataset.backupAction;
    if (!action) return;
    const name = event.target.closest("[data-backup]")?.dataset.backup;
    if (!name) return;
    try {
      if (action === "verify") {
        notice(`正在验证 ${name}…`);
        await api(`/api/maintenance/backups/${encodeURIComponent(name)}/verify`, { method: "POST", body: "{}" });
        notice("备份数据库、清单和图片哈希均正常", "success");
      } else if (action === "restore") {
        const confirmed = await themedDialog({ title: "计划恢复备份", message: "恢复将在下次容器重启前执行，并自动创建当前数据的回滚备份。", confirmLabel: "确认计划恢复", danger: true });
        if (!confirmed) return;
        await api(`/api/maintenance/backups/${encodeURIComponent(name)}/restore`, { method: "POST", body: "{}" });
        await refreshMaintenance();
        notice("恢复计划已保存，请在方便时重启容器", "success");
      } else if (action === "delete") {
        const confirmed = await themedDialog({ title: "删除备份", message: name, confirmLabel: "删除备份", danger: true });
        if (!confirmed) return;
        await api(`/api/maintenance/backups/${encodeURIComponent(name)}`, { method: "DELETE" });
        await refreshMaintenance();
      }
    } catch (error) {
      notice(error.message, "error");
    }
  });

  byId("maintenanceImportForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const file = byId("maintenanceImportFile").files?.[0];
    if (!file) return notice("请先选择 CSV 或 JSON 文件", "error");
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await api("/api/maintenance/import/preview", { method: "POST", body });
      importToken = result.token;
      const counts = result.counts || {};
      byId("importPreview").innerHTML = `
        <div class="import-summary"><span>新增 <strong>${counts.create || 0}</strong></span><span>更新 <strong>${counts.update || 0}</strong></span><span>冲突 <strong>${counts.conflict || 0}</strong></span><span>无效 <strong>${counts.invalid || 0}</strong></span></div>
        <div class="import-preview-list">${result.preview.map(item => `<div class="import-preview-row is-${escapeHtml(item.action)}"><span>第 ${item.row} 行</span><b>${escapeHtml(item.action)}</b><span>${escapeHtml(item.name || item.reason || "")}</span></div>`).join("")}</div>`;
      byId("commitMaintenanceImport").hidden = !(counts.create || counts.update);
      notice("预览完成；冲突与无效记录不会写入", "success");
    } catch (error) {
      notice(error.message, "error");
    }
  });

  byId("commitMaintenanceImport")?.addEventListener("click", async event => {
    if (!importToken) return;
    const confirmed = await themedDialog({ title: "确认导入收藏记录", message: "只会写入预览中标记为新增或更新的记录。", confirmLabel: "开始导入" });
    if (!confirmed) return;
    setControlBusy(event.currentTarget, true, "正在导入");
    try {
      const result = await api("/api/maintenance/import/commit", { method: "POST", body: JSON.stringify({ token: importToken }) });
      importToken = "";
      byId("commitMaintenanceImport").hidden = true;
      byId("importPreview").innerHTML = "";
      await load({ keepPage: true, quiet: true });
      await refreshMaintenance();
      notice(`已处理 ${result.processed} 条记录`, "success");
    } catch (error) {
      notice(error.message, "error");
    } finally {
      setControlBusy(event.currentTarget, false);
    }
  });
})();
