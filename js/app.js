/**
 * Big Eyes, Small Mouth (BESM) 4th Edition - Character Architect Application Controller
 */

document.addEventListener("DOMContentLoaded", () => {
  // Initialize Application State
  const roller = new BESM4EDiceRoller();
  let currentCharacter = BESM4EStorage.getActiveCharacter();
  let currentAttrFilter = "all";
  let currentSkillTierFilter = "all";
  let currentDefectFilter = "all";
  let currentRollMode = "standard";

  // Tactical Conditions Catalog
  const CONDITIONS = [
    { id: "stunned", label: "Stunned", desc: "Cannot take actions for 1 round" },
    { id: "shocked", label: "Shocked", desc: "Suffered single-hit damage >= Shock Threshold; -1 to next action" },
    { id: "prone", label: "Prone", desc: "Attacks against you gain Minor Edge; must spend movement to stand" },
    { id: "blinded", label: "Blinded", desc: "Vision-based actions face Minor Obstacle; DCV reduced" },
    { id: "bleeding", label: "Bleeding", desc: "Suffers 5 HP damage per combat round until treated" },
    { id: "restrained", label: "Restrained", desc: "Locomotion stopped; actions face Minor Obstacle" },
    { id: "cloaked", label: "Concealed / Incorporeal", desc: "Attacks against you face Minor Obstacle" }
  ];

  // ========================================================================
  // Toast Notifications
  // ========================================================================
  function showToast(message, duration = 2500) {
    const toast = document.getElementById("app-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.style.display = "block";
    requestAnimationFrame(() => {
      toast.style.transform = "translateY(0)";
      toast.style.opacity = "1";
    });

    setTimeout(() => {
      toast.style.transform = "translateY(50px)";
      toast.style.opacity = "0";
      setTimeout(() => { toast.style.display = "none"; }, 300);
    }, duration);
  }

  // ========================================================================
  // Theme Management
  // ========================================================================
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    BESM4EStorage.setTheme(theme);
    if (typeof syncPlayHistoryPopout === "function") {
      syncPlayHistoryPopout();
    }
  }

  const initialTheme = BESM4EStorage.getTheme();
  applyTheme(initialTheme);

  document.getElementById("btn-toggle-theme").addEventListener("click", () => {
    const activeTheme = document.documentElement.getAttribute("data-theme");
    const nextTheme = activeTheme === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
    showToast(`Switched to ${nextTheme} theme`);
  });

  // ========================================================================
  // Tab Navigation
  // ========================================================================
  const navTabs = document.querySelectorAll(".nav-tab");
  navTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const targetPaneId = tab.getAttribute("data-tab");
      navTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");

      document.querySelectorAll(".tab-pane").forEach(pane => {
        pane.classList.remove("active");
      });
      const activePane = document.getElementById(targetPaneId);
      if (activePane) {
        activePane.classList.add("active");
      }

      // Re-render views if entering sheet, play, or advancement
      if (targetPaneId === "sheet-pane") {
        closePlayHistoryPopover();
        renderPrintSheet();
      } else if (targetPaneId === "play-pane") {
        renderPlayMode();
      } else if (targetPaneId === "advancement-pane") {
        closePlayHistoryPopover();
        renderAdvancement();
      } else {
        closePlayHistoryPopover();
      }
    });
  });

  // ========================================================================
  // Modal Utilities
  // ========================================================================
  function openModal(modalId) {
    if (modalId === "modal-add-attribute" || modalId === "modal-add-skill" || modalId === "modal-add-defect" || modalId === "modal-add-weapon") {
      ["modal-add-attribute", "modal-add-skill", "modal-add-defect", "modal-add-weapon"].forEach(id => {
        if (id !== modalId) {
          const other = document.getElementById(id);
          if (other) other.classList.remove("open");
        }
      });
    }
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add("open");
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove("open");
      clearActiveContainerTarget();
    }
  }

  // ========================================================================
  // Universal HTML Dialog System (Alert, Confirm, Prompt)
  // Replaces browser-native dialogs with styled HTML modal dialogs.
  // ========================================================================
  let _activeDialogCleanup = null;
  let _activeDialogCancel = null;

  function showAppAlert(message, title = "📢 Notice", options = {}) {
    return new Promise((resolve) => {
      const modal = document.getElementById("modal-app-dialog");
      if (!modal) {
        window.alert(message);
        resolve();
        return;
      }

      if (_activeDialogCleanup) _activeDialogCleanup();

      const titleEl = document.getElementById("app-dialog-title");
      const msgEl = document.getElementById("app-dialog-message");
      const inputWrap = document.getElementById("app-dialog-input-container");
      const btnCancel = document.getElementById("btn-app-dialog-cancel");
      const btnConfirm = document.getElementById("btn-app-dialog-confirm");
      const btnClose = document.getElementById("btn-close-app-dialog");

      if (titleEl) titleEl.textContent = title || "📢 Notice";
      if (msgEl) msgEl.textContent = message || "";
      if (inputWrap) inputWrap.style.display = "none";
      if (btnCancel) btnCancel.style.display = "none";
      if (btnConfirm) {
        btnConfirm.textContent = options.confirmText || "OK";
        btnConfirm.className = "btn " + (options.confirmClass || "btn-primary");
      }

      const cleanup = () => {
        closeModal("modal-app-dialog");
        if (btnConfirm) btnConfirm.onclick = null;
        if (btnCancel) btnCancel.onclick = null;
        if (btnClose) btnClose.onclick = null;
        _activeDialogCleanup = null;
        _activeDialogCancel = null;
      };

      _activeDialogCleanup = cleanup;

      const handleOk = () => {
        cleanup();
        if (typeof options.onOk === "function") options.onOk();
        resolve();
      };

      _activeDialogCancel = handleOk;

      if (btnConfirm) btnConfirm.onclick = handleOk;
      if (btnClose) btnClose.onclick = handleOk;

      openModal("modal-app-dialog");
      setTimeout(() => btnConfirm?.focus(), 50);
    });
  }

  function showAppConfirm(message, onConfirmOrOptions, onCancelOrNull, maybeOptions = {}) {
    let onConfirm = null;
    let onCancel = null;
    let options = {};

    if (typeof onConfirmOrOptions === "function") {
      onConfirm = onConfirmOrOptions;
      if (typeof onCancelOrNull === "function") onCancel = onCancelOrNull;
      if (typeof maybeOptions === "object" && maybeOptions !== null) options = maybeOptions;
    } else if (typeof onConfirmOrOptions === "object" && onConfirmOrOptions !== null) {
      options = onConfirmOrOptions;
      onConfirm = options.onConfirm || null;
      onCancel = options.onCancel || null;
    }

    return new Promise((resolve) => {
      const modal = document.getElementById("modal-app-dialog");
      if (!modal) {
        const res = window.confirm(message);
        if (res) {
          if (typeof onConfirm === "function") onConfirm();
          resolve(true);
        } else {
          if (typeof onCancel === "function") onCancel();
          resolve(false);
        }
        return;
      }

      if (_activeDialogCleanup) _activeDialogCleanup();

      const titleEl = document.getElementById("app-dialog-title");
      const msgEl = document.getElementById("app-dialog-message");
      const inputWrap = document.getElementById("app-dialog-input-container");
      const btnCancel = document.getElementById("btn-app-dialog-cancel");
      const btnConfirm = document.getElementById("btn-app-dialog-confirm");
      const btnClose = document.getElementById("btn-close-app-dialog");

      if (titleEl) titleEl.textContent = options.title || "❓ Confirmation";
      if (msgEl) msgEl.textContent = message || "";
      if (inputWrap) inputWrap.style.display = "none";

      if (btnCancel) {
        btnCancel.style.display = "inline-flex";
        btnCancel.textContent = options.cancelText || "Cancel";
      }

      if (btnConfirm) {
        btnConfirm.textContent = options.confirmText || "Confirm";
        btnConfirm.className = "btn " + (options.confirmClass || "btn-primary");
      }

      const cleanup = () => {
        closeModal("modal-app-dialog");
        if (btnConfirm) btnConfirm.onclick = null;
        if (btnCancel) btnCancel.onclick = null;
        if (btnClose) btnClose.onclick = null;
        _activeDialogCleanup = null;
        _activeDialogCancel = null;
      };

      _activeDialogCleanup = cleanup;

      const handleConfirm = () => {
        cleanup();
        if (typeof onConfirm === "function") onConfirm();
        resolve(true);
      };

      const handleCancel = () => {
        cleanup();
        if (typeof onCancel === "function") onCancel();
        resolve(false);
      };

      _activeDialogCancel = handleCancel;

      if (btnConfirm) btnConfirm.onclick = handleConfirm;
      if (btnCancel) btnCancel.onclick = handleCancel;
      if (btnClose) btnClose.onclick = handleCancel;

      openModal("modal-app-dialog");
      setTimeout(() => btnConfirm?.focus(), 50);
    });
  }

  function showAppPrompt(message, defaultValue = "", onConfirmOrOptions, onCancelOrNull, maybeOptions = {}) {
    let onConfirm = null;
    let onCancel = null;
    let options = {};

    if (typeof onConfirmOrOptions === "function") {
      onConfirm = onConfirmOrOptions;
      if (typeof onCancelOrNull === "function") onCancel = onCancelOrNull;
      if (typeof maybeOptions === "object" && maybeOptions !== null) options = maybeOptions;
    } else if (typeof onConfirmOrOptions === "object" && onConfirmOrOptions !== null) {
      options = onConfirmOrOptions;
      onConfirm = options.onConfirm || null;
      onCancel = options.onCancel || null;
    }

    return new Promise((resolve) => {
      const modal = document.getElementById("modal-app-dialog");
      if (!modal) {
        const val = window.prompt(message, defaultValue);
        if (val !== null) {
          if (typeof onConfirm === "function") onConfirm(val);
          resolve(val);
        } else {
          if (typeof onCancel === "function") onCancel();
          resolve(null);
        }
        return;
      }

      if (_activeDialogCleanup) _activeDialogCleanup();

      const titleEl = document.getElementById("app-dialog-title");
      const msgEl = document.getElementById("app-dialog-message");
      const inputWrap = document.getElementById("app-dialog-input-container");
      const inputEl = document.getElementById("app-dialog-input");
      const btnCancel = document.getElementById("btn-app-dialog-cancel");
      const btnConfirm = document.getElementById("btn-app-dialog-confirm");
      const btnClose = document.getElementById("btn-close-app-dialog");

      if (titleEl) titleEl.textContent = options.title || "✏️ Input Required";
      if (msgEl) msgEl.textContent = message || "";
      if (inputWrap) inputWrap.style.display = "block";
      if (inputEl) {
        inputEl.value = defaultValue || "";
        inputEl.placeholder = options.placeholder || "";
      }

      if (btnCancel) {
        btnCancel.style.display = "inline-flex";
        btnCancel.textContent = options.cancelText || "Cancel";
      }

      if (btnConfirm) {
        btnConfirm.textContent = options.confirmText || "OK";
        btnConfirm.className = "btn " + (options.confirmClass || "btn-primary");
      }

      const cleanup = () => {
        closeModal("modal-app-dialog");
        if (btnConfirm) btnConfirm.onclick = null;
        if (btnCancel) btnCancel.onclick = null;
        if (btnClose) btnClose.onclick = null;
        if (inputEl) inputEl.onkeydown = null;
        _activeDialogCleanup = null;
        _activeDialogCancel = null;
      };

      _activeDialogCleanup = cleanup;

      const handleConfirm = () => {
        const val = inputEl ? inputEl.value : "";
        cleanup();
        if (typeof onConfirm === "function") onConfirm(val);
        resolve(val);
      };

      const handleCancel = () => {
        cleanup();
        if (typeof onCancel === "function") onCancel();
        resolve(null);
      };

      _activeDialogCancel = handleCancel;

      if (btnConfirm) btnConfirm.onclick = handleConfirm;
      if (btnCancel) btnCancel.onclick = handleCancel;
      if (btnClose) btnClose.onclick = handleCancel;

      if (inputEl) {
        inputEl.onkeydown = (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleConfirm();
          } else if (e.key === "Escape") {
            e.preventDefault();
            handleCancel();
          }
        };
      }

      openModal("modal-app-dialog");
      setTimeout(() => {
        if (inputEl) {
          inputEl.focus();
          inputEl.select();
        }
      }, 50);
    });
  }


  function showTraitInfoModal(traitDef, typeName, editContext = null) {
    if (!traitDef) return;
    const modal = document.getElementById("modal-trait-info");
    if (!modal) return;

    const titleEl = document.getElementById("trait-info-modal-title");
    const badgeEl = document.getElementById("trait-info-modal-badge");
    const costEl = document.getElementById("trait-info-modal-cost");
    const descEl = document.getElementById("trait-info-modal-desc");
    const sourceEl = document.getElementById("trait-info-modal-source");

    const isEnh = (typeName && typeName.toLowerCase().includes("enhancement")) || traitDef.costPerRank !== undefined;
    const icon = isEnh ? "✨ " : "⚠️ ";

    if (titleEl) titleEl.textContent = `${icon}${traitDef.name}`;
    if (badgeEl) {
      badgeEl.textContent = typeName || (isEnh ? "Enhancement" : "Limiter");
      badgeEl.className = isEnh ? "tag-pill modifier-pill-enhancement" : "tag-pill modifier-pill-limiter";
      badgeEl.style.fontWeight = "700";
      badgeEl.style.fontSize = "12pt";
    }
    if (costEl) {
      if (isEnh) {
        costEl.textContent = `+${traitDef.costPerRank || 1} CP / Rank${traitDef.maxRank ? ` (Max Rk: ${traitDef.maxRank})` : ""}`;
        costEl.style.color = "#10b981";
      } else {
        costEl.textContent = `-${traitDef.refundPerRank || 1} CP / Rank Refund${traitDef.maxRank ? ` (Max Rk: ${traitDef.maxRank})` : ""}`;
        costEl.style.color = "#ef4444";
      }
      costEl.style.fontWeight = "700";
      costEl.style.fontSize = "12pt";
    }
    if (descEl) {
      const isUnique = traitDef.id === "unique_limiter" || traitDef.id === "unique_enhancement";
      if (isUnique) {
        const initVal = editContext && typeof editContext.getValue === "function"
          ? (editContext.getValue() || "")
          : (editContext && editContext.value ? editContext.value : "");
        const placeholder = (editContext && editContext.placeholder) ||
          (isEnh ? "Describe unique enhancement (e.g. Silver Touch)..." : "Describe unique limiter (e.g. Only usable at night)...");
        descEl.innerHTML = `
          ${traitDef.description ? `<div style="margin-bottom: 0.65rem; color: var(--text-muted);">${escapeHtml(traitDef.description)}</div>` : ""}
          <label for="trait-info-modal-desc-input" style="display: block; font-weight: 600; margin-bottom: 0.35rem; font-size: 12pt;">
            ${isEnh ? "Custom Enhancement Description:" : "Custom Limiter Description:"}
          </label>
          <input type="text" id="trait-info-modal-desc-input" class="form-control trait-info-unique-desc-input" value="${escapeHtml(initVal)}" placeholder="${escapeHtml(placeholder)}" style="width: 100%; font-size: 12pt; padding: 0.35rem 0.5rem;">
        `;
        const inp = descEl.querySelector("#trait-info-modal-desc-input");
        if (inp && editContext && typeof editContext.onChange === "function") {
          inp.addEventListener("input", (e) => {
            editContext.onChange(e.target.value, false);
          });
          inp.addEventListener("change", (e) => {
            editContext.onChange(e.target.value.trim(), true);
          });
          inp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editContext.onChange(e.target.value.trim(), true);
              closeModal("modal-trait-info");
            }
          });
        }
      } else {
        descEl.textContent = traitDef.description || "No detailed rules description available.";
      }
      descEl.style.fontSize = "12pt";
    }
    if (sourceEl) {
      const srcText = traitDef.source === "extras" ? "BESM Extras Rulebook" : "BESM 4th Edition Core Rulebook";
      sourceEl.textContent = `Source: ${srcText}`;
      sourceEl.style.fontSize = "12pt";
    }

    openModal("modal-trait-info");
  }

  // ========================================================================
  // Anchored Trait Rules Description Popover Controller
  // ========================================================================
  let activePopoverTrigger = null;

  function formatPopoverHtml(info) {
    if (!info) return "<p>No description available.</p>";
    const text = info.fullDescription || info.description || "";
    const lines = text.split("\n").map(l => l.trim()).filter(Boolean);

    let html = "";
    let levelItems = [];

    function flushLevels() {
      if (levelItems.length > 0) {
        html += '<div class="popover-levels-box"><h5>Level Progression</h5><ul>';
        levelItems.forEach(item => {
          html += '<li>' + escapeHtml(item) + '</li>';
        });
        html += '</ul></div>';
        levelItems = [];
      }
    }

    for (const line of lines) {
      if (/^Level [1-9]\d*/.test(line) || /^Rank \d/i.test(line) || /^-\d+\s+Points?\b/i.test(line)) {
        levelItems.push(line);
        continue;
      } else {
        flushLevels();
      }

      if (/^(Attribute Cost:|Relevant Stat:|Multi-Genre Cost:|Defect Refund:|Skill Group:|Cost:|Source:)/i.test(line)) {
        continue;
      }
      if (/^Specialisations?:/i.test(line)) {
        html += '<p><strong>' + escapeHtml(line) + '</strong></p>';
        continue;
      }
      if (/^(ENHANCEMENTS?:|LIMITERS?:)/i.test(line)) {
        html += '<h5 class="popover-subhead">' + escapeHtml(line) + '</h5>';
        continue;
      }
      html += '<p>' + escapeHtml(line) + '</p>';
    }
    flushLevels();
    return html;
  }

  function showTraitAnchoredPopover(triggerEl, traitType, traitId) {
    if (!triggerEl || !traitId) return;
    const popover = document.getElementById("trait-anchored-popover");
    if (!popover) return;

    const info = BESM4E_RULES.getTraitFullInfo(traitType, traitId);
    if (!info) return;

    let customInstance = null;
    if (typeof currentCharacter !== "undefined" && currentCharacter) {
      if (traitType === "attribute" || traitType === "container") {
        customInstance = (currentCharacter.attributes || []).find(a => a.id === traitId);
        if (!customInstance) {
          for (const topAttr of (currentCharacter.attributes || [])) {
            if (topAttr.isContainer && topAttr.containerTraits && Array.isArray(topAttr.containerTraits.attributes)) {
              const foundSub = topAttr.containerTraits.attributes.find(ca => ca.id === traitId);
              if (foundSub) { customInstance = foundSub; break; }
            }
          }
        }
      } else if (traitType === "defect") {
        customInstance = (currentCharacter.defects || []).find(d => d.id === traitId);
        if (!customInstance) {
          for (const topAttr of (currentCharacter.attributes || [])) {
            if (topAttr.isContainer && topAttr.containerTraits && Array.isArray(topAttr.containerTraits.defects)) {
              const foundDef = topAttr.containerTraits.defects.find(cd => cd.id === traitId);
              if (foundDef) { customInstance = foundDef; break; }
            }
          }
        }
      }
    }

    const titleEl = document.getElementById("popover-trait-title");
    const badgesEl = document.getElementById("popover-trait-badges");
    const bodyEl = document.getElementById("popover-trait-body");
    const footerEl = document.getElementById("popover-trait-footer");

    let icon = "⚡ ";
    if (traitType === "skill" || traitType === "skill_group") icon = "🎯 ";
    if (traitType === "defect") icon = "⚠️ ";
    if (traitType === "container") icon = "📦 ";

    const displayTitle = (customInstance && customInstance.name && customInstance.name.toLowerCase() !== info.name.toLowerCase())
      ? `${customInstance.name} (${info.name})`
      : info.name;
    if (titleEl) titleEl.textContent = `${icon}${displayTitle}`;

    if (badgesEl) {
      let bHtml = "";
      if (info.category) {
        bHtml += `<span class="tag-pill" style="font-weight: 700;">${escapeHtml(info.category)}</span>`;
      }
      if (info.tier) {
        bHtml += `<span class="tag-pill" style="font-weight: 700;">${escapeHtml(info.tier)}</span>`;
      }
      if (info.cost) {
        bHtml += `<span class="tag-pill" style="color: #10b981; font-weight: 700;">${escapeHtml(info.cost)}</span>`;
      }
      if (info.refund) {
        bHtml += `<span class="tag-pill" style="color: #ef4444; font-weight: 700;">${escapeHtml(info.refund)}</span>`;
      }
      if (info.relevantStat && info.relevantStat !== "—") {
        bHtml += `<span class="tag-pill" style="color: var(--accent-primary); font-weight: 700;">Stat: ${escapeHtml(info.relevantStat)}</span>`;
      } else if (info.stat) {
        bHtml += `<span class="tag-pill" style="color: var(--accent-primary); font-weight: 700;">Stat: ${escapeHtml(info.stat)}</span>`;
      }
      badgesEl.innerHTML = bHtml;
    }

    if (bodyEl) {
      let customDescHtml = "";
      if (customInstance && customInstance.customDesc && (info.id === "unique_attribute" || info.id === "unique_defect" || customInstance.isCustom)) {
        const defObj = traitType === "defect" ? BESM4E_RULES.getDefectDef(info.id) : BESM4E_RULES.getAttributeDef(info.id);
        if (!defObj || customInstance.customDesc !== defObj.description) {
          customDescHtml = `<p style="border-left: 3px solid var(--accent-primary); padding-left: 0.6rem; margin-bottom: 0.65rem;"><strong>Custom Effect:</strong> ${escapeHtml(customInstance.customDesc)}</p>`;
        }
      }
      bodyEl.innerHTML = customDescHtml + formatPopoverHtml(info);
      bodyEl.scrollTop = 0;
    }

    if (footerEl) {
      footerEl.innerHTML = `<span>📖 ${escapeHtml(info.source || "BESM 4th Edition")}</span><span style="font-size: 11pt; opacity: 0.8;">Click anywhere to dismiss</span>`;
    }

    // Position popover anchored at triggerEl
    popover.style.display = "flex";
    popover.style.visibility = "hidden";
    const popWidth = Math.min(480, window.innerWidth - 32);
    popover.style.width = popWidth + "px";

    const rect = triggerEl.getBoundingClientRect();
    const popHeight = popover.offsetHeight;

    // Vertical alignment
    let top = rect.bottom + 8;
    if (top + popHeight > window.innerHeight - 16 && rect.top - popHeight - 8 > 16) {
      top = rect.top - popHeight - 8;
    }
    top = Math.max(16, Math.min(top, window.innerHeight - popHeight - 16));

    // Horizontal alignment
    let left = rect.left;
    if (left + popWidth > window.innerWidth - 16) {
      left = window.innerWidth - popWidth - 16;
    }
    left = Math.max(16, left);

    popover.style.top = top + "px";
    popover.style.left = left + "px";
    popover.style.visibility = "visible";
    popover.classList.add("open");
    activePopoverTrigger = triggerEl;
  }

  function hideTraitAnchoredPopover() {
    const popover = document.getElementById("trait-anchored-popover");
    if (popover) {
      popover.style.display = "none";
      popover.classList.remove("open");
    }
    activePopoverTrigger = null;
  }

  function toggleTraitAnchoredPopover(triggerEl, traitType, traitId) {
    if (activePopoverTrigger === triggerEl) {
      hideTraitAnchoredPopover();
    } else {
      showTraitAnchoredPopover(triggerEl, traitType, traitId);
    }
  }

  document.addEventListener("click", (e) => {
    const helpBtn = e.target.closest(".btn-trait-help-popover");
    if (helpBtn) {
      e.preventDefault();
      e.stopPropagation();
      const traitType = helpBtn.getAttribute("data-trait-type");
      const traitId = helpBtn.getAttribute("data-trait-id");
      toggleTraitAnchoredPopover(helpBtn, traitType, traitId);
      return;
    }

    const popover = document.getElementById("trait-anchored-popover");
    if (popover && popover.classList.contains("open")) {
      if (e.target.closest("#popover-close-btn") || !popover.contains(e.target)) {
        hideTraitAnchoredPopover();
      }
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTraitAnchoredPopover();
    }
  });

  window.addEventListener("resize", () => {
    if (activePopoverTrigger) {
      const type = activePopoverTrigger.getAttribute("data-trait-type");
      const id = activePopoverTrigger.getAttribute("data-trait-id");
      showTraitAnchoredPopover(activePopoverTrigger, type, id);
    }
  });

  document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        backdrop.classList.remove("open");
        clearActiveContainerTarget();
      }
    });
  });

  document.querySelectorAll(".modal-close-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const modal = btn.closest(".modal-backdrop");
      if (modal) {
        modal.classList.remove("open");
        clearActiveContainerTarget();
      }
    });
  });

  // ========================================================================
  // Container Context Targeting (Item, Companion, Minions, Alternate Form)
  // ========================================================================
  let activeContainerTarget = null;

  function setActiveContainerTarget(attrId) {
    if (!attrId) {
      clearActiveContainerTarget();
      return;
    }
    const container = currentCharacter ? currentCharacter.getContainerAttribute(attrId) : null;
    if (!container || !container.isContainer) {
      clearActiveContainerTarget();
      return;
    }
    activeContainerTarget = attrId;
    updateModalContainerBanners();
  }

  function clearActiveContainerTarget() {
    activeContainerTarget = null;
    updateModalContainerBanners();
  }

  function updateModalContainerBanners() {
    const banners = [
      document.getElementById("attr-modal-container-banner"),
      document.getElementById("skill-modal-container-banner"),
      document.getElementById("defect-modal-container-banner"),
      document.getElementById("weapon-modal-container-banner")
    ];

    if (!activeContainerTarget) {
      banners.forEach(b => {
        if (b) {
          b.style.display = "none";
          b.innerHTML = "";
        }
      });
      return;
    }

    const container = currentCharacter.getContainerAttribute(activeContainerTarget);
    if (!container) {
      activeContainerTarget = null;
      banners.forEach(b => {
        if (b) {
          b.style.display = "none";
          b.innerHTML = "";
        }
      });
      return;
    }

    const rawType = (container.containerType === "alternate" ? "alternate_form" : (container.containerType || "container"));
    const cType = rawType.toUpperCase();
    const cIcon = (rawType === "chassis") ? "🤖" : ((rawType === "companion") ? "🐾" : ((rawType === "alternate_form") ? "✨" : "📦"));
    banners.forEach(b => {
      if (b) {
        b.style.display = "flex";
        b.innerHTML = `
          <span>${cIcon} Adding to: <strong>${escapeHtml(container.name)}</strong> <span class="tag-pill" style="font-size: 12pt;">${cType}</span></span>
          <button type="button" class="btn-cancel-container-target" title="Remove target: Add to Character instead">✕</button>
        `;
        const cancelBtn = b.querySelector(".btn-cancel-container-target");
        if (cancelBtn) {
          cancelBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            clearActiveContainerTarget();
          });
        }
      }
    });
  }

  // ========================================================================
  // Character Selector & Management
  // ========================================================================
  function populateCharacterDropdown() {
    const dropdown = document.getElementById("char-select-dropdown");
    dropdown.innerHTML = "";
    const list = BESM4EStorage.getCharacterSummaries();

    list.forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.name || "Untitled"} (${c.tier.toUpperCase()})`;
      if (currentCharacter && c.id === currentCharacter.id) {
        opt.selected = true;
      }
      dropdown.appendChild(opt);
    });
  }

  // Save Confirmation Before Loading Another Character
  // ========================================================================
  function confirmSaveBeforeLoad(onProceed, onCancel) {
    readFormValues();
    const hasContent = Boolean(
      currentCharacter && (
        (currentCharacter.name && currentCharacter.name.trim()) ||
        currentCharacter.race ||
        currentCharacter.characterClass ||
        currentCharacter.appliedArchetypeId ||
        (currentCharacter.attributes && currentCharacter.attributes.length > 0) ||
        (currentCharacter.defects && currentCharacter.defects.length > 0) ||
        (currentCharacter.weapons && currentCharacter.weapons.length > 0) ||
        (currentCharacter.stats && (currentCharacter.stats.body > 0 || currentCharacter.stats.mind > 0 || currentCharacter.stats.soul > 0))
      )
    );

    if (!hasContent) {
      if (typeof onProceed === "function") onProceed();
      return;
    }

    const modal = document.getElementById("modal-confirm-save-on-load");
    if (!modal) {
      const charName = currentCharacter.name || "Untitled Character";
      showAppConfirm(
        `Do you want to save "${charName}" before loading another character?`,
        () => {
          saveCurrentCharacter(true);
          if (typeof onProceed === "function") onProceed();
        },
        () => {
          if (typeof onProceed === "function") onProceed();
        },
        { title: "💾 Save Character?", confirmText: "Save & Continue", cancelText: "Load Without Saving" }
      );
      return;
    }

    const nameEl = document.getElementById("confirm-save-char-name");
    if (nameEl) {
      nameEl.textContent = currentCharacter.name || "Untitled Character";
    }

    const btnSaveAndLoad = document.getElementById("btn-save-and-load");
    const btnLoadWithoutSave = document.getElementById("btn-load-without-save");
    const btnCancelLoad = document.getElementById("btn-cancel-load");
    const btnClose = document.getElementById("btn-close-save-prompt");

    const cleanup = () => {
      closeModal("modal-confirm-save-on-load");
      if (btnSaveAndLoad) btnSaveAndLoad.onclick = null;
      if (btnLoadWithoutSave) btnLoadWithoutSave.onclick = null;
      if (btnCancelLoad) btnCancelLoad.onclick = null;
      if (btnClose) btnClose.onclick = null;
    };

    if (btnSaveAndLoad) {
      btnSaveAndLoad.onclick = () => {
        cleanup();
        saveCurrentCharacter(true);
        if (typeof onProceed === "function") onProceed();
      };
    }

    if (btnLoadWithoutSave) {
      btnLoadWithoutSave.onclick = () => {
        cleanup();
        if (typeof onProceed === "function") onProceed();
      };
    }

    const handleCancel = () => {
      cleanup();
      if (typeof onCancel === "function") onCancel();
    };

    if (btnCancelLoad) btnCancelLoad.onclick = handleCancel;
    if (btnClose) btnClose.onclick = handleCancel;

    openModal("modal-confirm-save-on-load");
  }

  document.getElementById("char-select-dropdown").addEventListener("change", (e) => {
    const selectedId = e.target.value;
    if (selectedId === currentCharacter?.id) return;
    confirmSaveBeforeLoad(
      () => {
        const loaded = BESM4EStorage.loadCharacter(selectedId);
        if (loaded) {
          BESM4EStorage.clearCurrentFileHandle();
          currentCharacter = loaded;
          BESM4EStorage.setActiveId(selectedId);
          populateCharacterDropdown();
          refreshAll();
          showToast(`Loaded "${currentCharacter.name || "Untitled Character"}"`);
        }
      },
      () => {
        populateCharacterDropdown();
      }
    );
  });

  // Character Manager Modal
  // ========================================================================
  // Conventional Character File Manager (Save & Load Dialog)
  // ========================================================================
  function updateDefaultFolderDisplay() {
    const folderName = BESM4EStorage.getDefaultFolderName();
    const folderDisplays = [
      document.getElementById("library-default-folder-path"),
      document.getElementById("dialog-default-folder-path"),
      document.getElementById("settings-folder-display")
    ];
    const clearBtns = [
      document.getElementById("btn-clear-save-folder"),
      document.getElementById("btn-settings-clear-folder")
    ];

    folderDisplays.forEach(el => {
      if (!el) return;
      if (folderName) {
        el.textContent = `📁 ${folderName}`;
        el.style.color = "var(--accent-primary)";
      } else {
        el.textContent = "Not set (Browser Default)";
        el.style.color = "var(--text-muted)";
      }
    });

    clearBtns.forEach(btn => {
      if (!btn) return;
      btn.style.display = folderName ? "inline-flex" : "none";
    });

    const inputPath = document.getElementById("input-folder-path");
    if (inputPath && !inputPath.matches(":focus")) {
      inputPath.value = folderName || "";
    }
  }

  function openSaveLoadDialog(initialTab = "tab-save-char") {
    readFormValues();
    updateDefaultFolderDisplay();

    // Update Save Tab Preview & Filename
    const namePreview = document.getElementById("save-char-name-preview");
    if (namePreview) {
      namePreview.textContent = currentCharacter.name || "Untitled Character";
    }
    const filenameInput = document.getElementById("save-filename-input");
    if (filenameInput) {
      filenameInput.value = BESM4EStorage.getCurrentFileName() || BESM4EStorage.formatSafeFilename(currentCharacter, ".besm4e");
    }

    switchSaveLoadTab(initialTab);
    renderCharacterManagerList();
    openModal("modal-saveload");
  }

  function switchSaveLoadTab(targetTabId) {
    document.querySelectorAll(".saveload-tab-btn").forEach(btn => {
      const tab = btn.getAttribute("data-saveload-tab");
      if (tab === targetTabId) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    document.querySelectorAll(".saveload-tab-content").forEach(content => {
      if (content.id === targetTabId) {
        content.style.display = "block";
        content.classList.add("active");
      } else {
        content.style.display = "none";
        content.classList.remove("active");
      }
    });
  }

  document.querySelectorAll(".saveload-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-saveload-tab");
      switchSaveLoadTab(tab);
    });
  });

  // ========================================================================
  // Default Save Folder Management & System Folder Tree Browser
  // ========================================================================
  const FOLDER_TREE_PRESETS = [
    {
      group: "Projects & Workspaces",
      items: [
        { name: "BESM 4E Project Workspace", path: "RPG development\\BESM 4E", icon: "💼" }
      ]
    },
    {
      group: "User Folders",
      items: [
        { name: "Documents\\BESM 4E Characters", path: "Documents\\BESM 4E Characters", icon: "📁" },
        { name: "Desktop\\BESM 4E", path: "Desktop\\BESM 4E", icon: "🖥️" },
        { name: "Downloads\\BESM 4E", path: "Downloads\\BESM 4E", icon: "📥" }
      ]
    },
    {
      group: "System Drives",
      items: [
        { name: "C:\\BESM 4E Characters", path: "C:\\BESM 4E Characters", icon: "💾" },
        { name: "H:\\My Drive\\RPG development\\BESM 4E", path: "H:\\My Drive\\RPG development\\BESM 4E", icon: "☁️" }
      ]
    }
  ];

  let currentTreeSelectedFolder = "";

  function updateTreeSelectionDisplay(folderPath) {
    const display = document.getElementById("tree-selected-folder-display");
    if (display) {
      if (folderPath) {
        display.textContent = `📁 ${folderPath}`;
        display.style.color = "var(--accent-primary)";
      } else {
        display.textContent = "Not set (Browser Default)";
        display.style.color = "var(--text-muted)";
      }
    }
  }

  function renderFolderTree(selectedPath) {
    const treeContainer = document.getElementById("folder-tree-view");
    if (!treeContainer) return;
    treeContainer.innerHTML = "";

    const activePath = (selectedPath || BESM4EStorage.getDefaultFolderName() || "").trim();

    // Check if custom path outside presets
    let isKnown = false;
    FOLDER_TREE_PRESETS.forEach(grp => {
      grp.items.forEach(item => {
        if (item.path.toLowerCase() === activePath.toLowerCase()) isKnown = true;
      });
    });

    let groupsToRender = [...FOLDER_TREE_PRESETS];
    if (activePath && !isKnown) {
      groupsToRender = [
        {
          group: "Current Custom Folder",
          items: [
            { name: activePath, path: activePath, icon: "📁" }
          ]
        },
        ...groupsToRender
      ];
    }

    groupsToRender.forEach(grp => {
      const groupEl = document.createElement("div");
      groupEl.className = "folder-tree-group";

      const headerEl = document.createElement("div");
      headerEl.className = "folder-tree-group-header";
      headerEl.textContent = grp.group;
      groupEl.appendChild(headerEl);

      const branchEl = document.createElement("div");
      branchEl.className = "folder-tree-branch";

      grp.items.forEach(item => {
        const itemEl = document.createElement("div");
        itemEl.className = "folder-tree-item";
        itemEl.setAttribute("data-path", item.path);
        if (activePath && item.path.toLowerCase() === activePath.toLowerCase()) {
          itemEl.classList.add("selected");
        }

        itemEl.innerHTML = `
          <span class="folder-tree-icon">${item.icon}</span>
          <span class="folder-tree-label">${escapeHtml(item.name)}</span>
        `;

        itemEl.addEventListener("click", () => {
          treeContainer.querySelectorAll(".folder-tree-item").forEach(el => el.classList.remove("selected"));
          itemEl.classList.add("selected");
          currentTreeSelectedFolder = item.path;
          updateTreeSelectionDisplay(item.path);
        });

        itemEl.addEventListener("dblclick", () => {
          currentTreeSelectedFolder = item.path;
          confirmFolderTreeSelection();
        });

        branchEl.appendChild(itemEl);
      });

      groupEl.appendChild(branchEl);
      treeContainer.appendChild(groupEl);
    });
  }

  function confirmFolderTreeSelection() {
    const chosen = (currentTreeSelectedFolder || BESM4EStorage.getDefaultFolderName() || "").trim();
    if (chosen) {
      BESM4EStorage.setDefaultFolderName(chosen);
      updateDefaultFolderDisplay();
      showToast(`Default save/load folder set to "${chosen}"`);
      closeModal("modal-folder-settings");
    } else {
      showToast("Please select a folder from the tree or click Browse Computer.", "info");
    }
  }

  function openFolderSettingsModal() {
    const current = BESM4EStorage.getDefaultFolderName();
    currentTreeSelectedFolder = current || "RPG development\\BESM 4E";
    renderFolderTree(currentTreeSelectedFolder);
    updateTreeSelectionDisplay(currentTreeSelectedFolder);
    updateDefaultFolderDisplay();

    const inputPath = document.getElementById("input-folder-path");
    if (inputPath) {
      inputPath.value = current || "";
    }
    const hasNativeDirPicker = typeof window !== "undefined" && window.isSecureContext && typeof window.showDirectoryPicker === "function";
    const tipEl = document.getElementById("folder-picker-mode-tip");
    if (tipEl) {
      if (hasNativeDirPicker) {
        tipEl.textContent = "(Select Folder dialog with direct disk access).";
      } else {
        tipEl.textContent = "(In offline file:/// mode, the dialog shows 'Upload' to select a folder; no files are sent anywhere).";
      }
    }
    openModal("modal-folder-settings");
  }

  async function handleBrowseDefaultFolder() {
    // 1. Try modern File System Access API
    if (typeof window !== "undefined" && window.isSecureContext && window.showDirectoryPicker) {
      try {
        const res = await BESM4EStorage.selectDefaultSaveFolder();
        if (res && res.success) {
          currentTreeSelectedFolder = res.folderName;
          renderFolderTree(res.folderName);
          updateTreeSelectionDisplay(res.folderName);
          updateDefaultFolderDisplay();
          showToast(`Default save/load folder set to "${res.folderName}"`);
          closeModal("modal-folder-settings");
          return;
        } else if (res && res.cancelled) {
          return;
        }
      } catch (err) {
        console.warn("showDirectoryPicker failed, falling back to folder settings:", err);
      }
    }

    // 2. If running offline (file:///) or showDirectoryPicker is unavailable:
    const folderSettingsModal = document.getElementById("modal-folder-settings");
    const isFolderModalOpen = folderSettingsModal && folderSettingsModal.classList.contains("open");
    if (!isFolderModalOpen) {
      openFolderSettingsModal();
      return;
    }

    // 3. Fallback to native folder tree picker input (webkitdirectory / directory / mozdirectory)
    const nativePicker = document.getElementById("native-folder-picker-input");
    if (nativePicker) {
      nativePicker.click();
    }
  }

  // Native Folder Picker Change Handler (webkitdirectory)
  const nativeFolderPicker = document.getElementById("native-folder-picker-input");
  if (nativeFolderPicker) {
    nativeFolderPicker.addEventListener("change", (e) => {
      try {
        const files = e.target.files;
        if (files && files.length > 0) {
          const firstFile = files[0];
          const relPath = firstFile.webkitRelativePath || "";
          const parts = relPath.split(/[\/\\]/);
          const folderName = parts[0] || "Selected Folder";
          currentTreeSelectedFolder = folderName;
          BESM4EStorage.setDefaultFolderName(folderName);
          renderFolderTree(folderName);
          updateTreeSelectionDisplay(folderName);
          updateDefaultFolderDisplay();
          showToast(`Default save folder set to "${folderName}" (${files.length} items detected)`);
          closeModal("modal-folder-settings");
        } else {
          // Empty folder or browser returned 0 files - NEVER FREEZE OR LEAVE UNRESPONSIVE!
          showToast("Selected folder contains 0 files. Enter or confirm folder path below.", "info");
          const pathInput = document.getElementById("input-folder-path");
          if (pathInput) {
            pathInput.focus();
          }
        }
      } finally {
        nativeFolderPicker.value = "";
      }
    });

    nativeFolderPicker.addEventListener("cancel", () => {
      // User cancelled dialog cleanly
      nativeFolderPicker.value = "";
    });
  }

  // Sample file picker in folder fallback
  const btnSampleFile = document.getElementById("btn-browse-folder-sample-file");
  const sampleFileInput = document.getElementById("sample-file-folder-input");
  if (btnSampleFile && sampleFileInput) {
    btnSampleFile.addEventListener("click", () => {
      sampleFileInput.click();
    });

    sampleFileInput.addEventListener("change", (e) => {
      try {
        const file = e.target.files && e.target.files[0];
        if (file) {
          const relPath = file.webkitRelativePath || "";
          const folderName = relPath ? relPath.split(/[\/\\]/)[0] : "";
          if (folderName) {
            currentTreeSelectedFolder = folderName;
            BESM4EStorage.setDefaultFolderName(folderName);
            renderFolderTree(folderName);
            updateTreeSelectionDisplay(folderName);
            updateDefaultFolderDisplay();
            showToast(`Default save folder set to "${folderName}"`);
            closeModal("modal-folder-settings");
          } else {
            const pathInput = document.getElementById("input-folder-path");
            if (pathInput) {
              if (!pathInput.value) pathInput.value = file.name.replace(/\.[^/.]+$/, "");
              pathInput.focus();
            }
            showToast(`Selected "${file.name}". Please confirm or enter folder path below.`, "info");
          }
        }
      } finally {
        sampleFileInput.value = "";
      }
    });

    sampleFileInput.addEventListener("cancel", () => {
      sampleFileInput.value = "";
    });
  }

  // Character Library Browse Folder Tree Button
  const btnBrowseFolderTree = document.getElementById("btn-browse-folder-tree");
  if (btnBrowseFolderTree) {
    btnBrowseFolderTree.addEventListener("click", () => {
      openFolderSettingsModal();
    });
  }

  // Folder Tree Dialog "Select" Button
  const btnFolderTreeSelect = document.getElementById("btn-folder-tree-select");
  if (btnFolderTreeSelect) {
    btnFolderTreeSelect.addEventListener("click", confirmFolderTreeSelection);
  }

  // Folder Tree Dialog "Browse Computer..." Button
  const btnFolderTreeBrowse = document.getElementById("btn-folder-tree-browse-system");
  if (btnFolderTreeBrowse) {
    btnFolderTreeBrowse.addEventListener("click", () => {
      handleBrowseDefaultFolder();
    });
  }

  const btnBrowseFolder = document.getElementById("btn-browse-save-folder");
  if (btnBrowseFolder) {
    btnBrowseFolder.addEventListener("click", () => {
      if (typeof window !== "undefined" && window.isSecureContext && window.showDirectoryPicker) {
        handleBrowseDefaultFolder();
      } else {
        openFolderSettingsModal();
      }
    });
  }

  const btnHeaderFolder = document.getElementById("btn-header-set-folder");
  if (btnHeaderFolder) {
    btnHeaderFolder.addEventListener("click", openFolderSettingsModal);
  }

  const btnSaveFolderManual = document.getElementById("btn-save-folder-path");
  if (btnSaveFolderManual) {
    btnSaveFolderManual.addEventListener("click", () => {
      const pathInput = document.getElementById("input-folder-path");
      const val = pathInput ? pathInput.value.trim() : "";
      if (val) {
        BESM4EStorage.setDefaultFolderName(val);
        currentTreeSelectedFolder = val;
        renderFolderTree(val);
        updateTreeSelectionDisplay(val);
        updateDefaultFolderDisplay();
        showToast(`Default save folder set to "${val}"`);
        closeModal("modal-folder-settings");
      } else {
        BESM4EStorage.clearDefaultFolder();
        currentTreeSelectedFolder = "";
        renderFolderTree("");
        updateTreeSelectionDisplay("");
        updateDefaultFolderDisplay();
        showToast("Default folder reset to browser default");
      }
    });
  }

  const inputFolderPath = document.getElementById("input-folder-path");
  if (inputFolderPath && btnSaveFolderManual) {
    inputFolderPath.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        btnSaveFolderManual.click();
      }
    });
  }

  document.querySelectorAll(".btn-folder-preset").forEach(btn => {
    btn.addEventListener("click", () => {
      const p = btn.getAttribute("data-path");
      if (p) {
        currentTreeSelectedFolder = p;
        BESM4EStorage.setDefaultFolderName(p);
        renderFolderTree(p);
        updateTreeSelectionDisplay(p);
        updateDefaultFolderDisplay();
        showToast(`Default save folder set to "${p}"`);
        closeModal("modal-folder-settings");
      }
    });
  });

  const btnClearFolder = document.getElementById("btn-clear-save-folder");
  if (btnClearFolder) {
    btnClearFolder.addEventListener("click", () => {
      BESM4EStorage.clearDefaultFolder();
      currentTreeSelectedFolder = "";
      renderFolderTree("");
      updateTreeSelectionDisplay("");
      updateDefaultFolderDisplay();
      showToast("Default folder reset to browser default");
    });
  }

  const btnSettingsClearFolder = document.getElementById("btn-settings-clear-folder");
  if (btnSettingsClearFolder) {
    btnSettingsClearFolder.addEventListener("click", () => {
      BESM4EStorage.clearDefaultFolder();
      currentTreeSelectedFolder = "";
      renderFolderTree("");
      updateTreeSelectionDisplay("");
      updateDefaultFolderDisplay();
      showToast("Default folder reset to browser default");
      closeModal("modal-folder-settings");
    });
  }

  // Open Save/Load Dialog from Header
  const btnOpenLoad = document.getElementById("btn-open-load-dialog");
  if (btnOpenLoad) {
    btnOpenLoad.addEventListener("click", () => {
      openSaveLoadDialog("tab-load-char");
    });
  }

  const btnOpenCharMgr = document.getElementById("btn-open-char-mgr");
  if (btnOpenCharMgr) {
    btnOpenCharMgr.addEventListener("click", () => {
      openSaveLoadDialog("tab-library");
    });
  }

  // Save Character to File (Quick Save / File Menu Save / Ctrl+S)
  async function executeSaveFile() {
    if (!currentCharacter) return;
    readFormValues();
    saveCurrentCharacter(true);

    if (BESM4EStorage.hasCurrentFileHandle()) {
      const res = await BESM4EStorage.saveCurrentFile(currentCharacter);
      if (res && res.success) {
        showToast(`💾 Character saved to "${res.filename}"!`);
        return res;
      }
      if (res && res.cancelled) return res;
    }

    // No active file handle yet: trigger Save As picker / download
    return await executeSaveAsFile();
  }

  // Save As File from Header or Dialog
  async function executeSaveAsFile(customFilename) {
    readFormValues();
    saveCurrentCharacter(true);
    const fname = customFilename || document.getElementById("save-filename-input")?.value.trim() || BESM4EStorage.getCurrentFileName() || BESM4EStorage.formatSafeFilename(currentCharacter, ".besm4e");
    const res = await BESM4EStorage.saveBESM4EWithPicker(currentCharacter, fname);
    if (res && res.success) {
      showToast(`💾 Character saved as "${res.filename || fname}"!`);
      closeModal("modal-saveload");
      closeModal("modal-confirm-save-on-load");
    }
    return res;
  }

  const btnSaveAs = document.getElementById("btn-save-as-file");
  if (btnSaveAs) {
    btnSaveAs.addEventListener("click", () => {
      executeSaveAsFile();
    });
  }

  const btnDialogSaveFile = document.getElementById("btn-dialog-save-file");
  if (btnDialogSaveFile) {
    btnDialogSaveFile.addEventListener("click", () => {
      const fname = document.getElementById("save-filename-input")?.value.trim();
      executeSaveAsFile(fname);
    });
  }

  const btnDialogSaveLibrary = document.getElementById("btn-dialog-save-library");
  if (btnDialogSaveLibrary) {
    btnDialogSaveLibrary.addEventListener("click", () => {
      saveCurrentCharacter(false);
      renderCharacterManagerList();
      showToast(`Saved "${currentCharacter.name || "Untitled"}" to library`);
    });
  }

  // ========================================================================
  // Desktop Application Menu Bar (File Menu & Settings Menu)
  // ========================================================================
  const APP_VERSION_INFO = {
    version: "1.9.67",
    commit: "HEAD",
    releaseDate: "2026-12-07",
    repo: "captainload/besm-4e-character-editor",
    repoUrl: "https://github.com/captainload/besm-4e-character-editor"
  };

  const menuFileTrigger = document.getElementById("menu-file-trigger");
  const menuFileDropdown = document.getElementById("menu-file-dropdown");
  const menuSettingsTrigger = document.getElementById("menu-settings-trigger");
  const menuSettingsDropdown = document.getElementById("menu-settings-dropdown");

  function closeFileMenu() {
    if (menuFileDropdown && menuFileDropdown.classList.contains("show")) {
      menuFileDropdown.classList.remove("show");
      if (menuFileTrigger) menuFileTrigger.setAttribute("aria-expanded", "false");
    }
    closeSettingsMenu();
  }

  function closeSettingsMenu() {
    if (menuSettingsDropdown && menuSettingsDropdown.classList.contains("show")) {
      menuSettingsDropdown.classList.remove("show");
      if (menuSettingsTrigger) menuSettingsTrigger.setAttribute("aria-expanded", "false");
    }
  }

  function toggleFileMenu(e) {
    if (e) e.stopPropagation();
    if (!menuFileDropdown) return;
    const isExpanded = menuFileDropdown.classList.contains("show");
    if (isExpanded) {
      closeFileMenu();
    } else {
      menuFileDropdown.classList.add("show");
      if (menuFileTrigger) menuFileTrigger.setAttribute("aria-expanded", "true");
    }
  }

  function toggleSettingsMenu(e) {
    if (e) e.stopPropagation();
    if (!menuSettingsDropdown) return;
    const isExpanded = menuSettingsDropdown.classList.contains("show");
    if (isExpanded) {
      closeSettingsMenu();
    } else {
      menuSettingsDropdown.classList.add("show");
      if (menuSettingsTrigger) menuSettingsTrigger.setAttribute("aria-expanded", "true");
    }
  }

  if (menuFileTrigger) {
    menuFileTrigger.addEventListener("click", toggleFileMenu);
  }

  if (menuSettingsTrigger) {
    menuSettingsTrigger.addEventListener("click", toggleSettingsMenu);
  }

  if (menuFileDropdown) {
    menuFileDropdown.addEventListener("click", (e) => {
      // Don't close Main menu when clicking the Settings submenu trigger
      if (e.target.closest(".menu-submenu-trigger")) {
        return;
      }
      // Don't close Main menu when clicking auto-update checkbox or label
      if (e.target.closest(".menu-item-checkbox")) {
        return;
      }
      // Action buttons close the entire menu hierarchy
      if (e.target.closest(".menu-item-btn")) {
        closeFileMenu();
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".menu-dropdown-wrap")) {
      closeFileMenu();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeFileMenu();
    }
    if (e.key === "F1") {
      e.preventDefault();
      closeFileMenu();
      openModal("modal-help-app");
    }
    if (e.altKey && (e.key === "m" || e.key === "M" || e.key === "f" || e.key === "F")) {
      e.preventDefault();
      toggleFileMenu();
    }
  });

  // ========================================================================
  // Version Comparison & GitHub Update System
  // ========================================================================
  let updateCheckTimer = null;
  const AUTO_UPDATE_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes = 900,000 ms
  const GITHUB_RAW_VERSION_URL = "https://raw.githubusercontent.com/captainload/besm-4e-character-editor/main/version.json";
  const GITHUB_API_COMMITS_URL = "https://api.github.com/repos/captainload/besm-4e-character-editor/commits/main";

  function compareSemver(v1, v2) {
    if (!v1 || !v2) return 0;
    const clean1 = (v1.startsWith("v") ? v1.slice(1) : v1).trim();
    const clean2 = (v2.startsWith("v") ? v2.slice(1) : v2).trim();
    const parts1 = clean1.split(".").map(n => parseInt(n, 10) || 0);
    const parts2 = clean2.split(".").map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
      const p1 = parts1[i] || 0;
      const p2 = parts2[i] || 0;
      if (p1 > p2) return 1;
      if (p1 < p2) return -1;
    }
    return 0;
  }

  function setUpdateAvailableState(remote) {
    const brandLogo = document.getElementById("brand-logo");
    const btnBrandUpdate = document.getElementById("btn-brand-update");
    if (brandLogo) brandLogo.style.display = "none";
    if (btnBrandUpdate) {
      btnBrandUpdate.style.display = "inline-flex";
      btnBrandUpdate.classList.add("glowing-update");
      const verText = remote.version ? `v${remote.version}` : (remote.commit ? `(${remote.commit})` : "");
      btnBrandUpdate.title = `⚡ BESM 4E Update Available ${verText}! Click to view release notes and update instructions.`;
    }

    const curVerEl = document.getElementById("update-current-version");
    const latVerEl = document.getElementById("update-latest-version");
    const notesEl = document.getElementById("update-release-notes");
    const titleEl = document.getElementById("update-modal-title");
    const iconEl = document.getElementById("update-modal-icon");
    const headerEl = document.getElementById("update-modal-header");
    const instrBox = document.getElementById("update-instructions-box");
    const reloadBtn = document.getElementById("btn-update-reload-page");

    if (titleEl) titleEl.textContent = "New Version Available!";
    if (iconEl) iconEl.textContent = "🚀";
    if (headerEl) headerEl.style.background = "linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(239, 68, 68, 0.15))";
    if (instrBox) instrBox.style.display = "block";
    if (reloadBtn) reloadBtn.style.display = "inline-flex";

    const curCommitText = APP_VERSION_INFO.commit ? ` (${APP_VERSION_INFO.commit.slice(0, 7)})` : "";
    if (curVerEl) curVerEl.textContent = `v${APP_VERSION_INFO.version}${curCommitText}`;
    const latCommitText = remote.commit ? ` (${remote.commit.slice(0, 7)})` : "";
    const displayLatest = remote.version ? `v${remote.version}${latCommitText}` : (remote.commit ? `Commit ${remote.commit.slice(0, 7)}` : "Newer Version");
    if (latVerEl) latVerEl.textContent = displayLatest;
    if (notesEl) notesEl.textContent = remote.notes || remote.latestCommitMessage || "A new release or update is available on GitHub.";
  }

  function setUpToDateState(remote) {
    const curVerEl = document.getElementById("update-current-version");
    const latVerEl = document.getElementById("update-latest-version");
    const notesEl = document.getElementById("update-release-notes");
    const titleEl = document.getElementById("update-modal-title");
    const iconEl = document.getElementById("update-modal-icon");
    const headerEl = document.getElementById("update-modal-header");
    const instrBox = document.getElementById("update-instructions-box");
    const reloadBtn = document.getElementById("btn-update-reload-page");

    if (titleEl) titleEl.textContent = "You're Up to Date!";
    if (iconEl) iconEl.textContent = "✅";
    if (headerEl) headerEl.style.background = "linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(6, 182, 212, 0.15))";
    if (instrBox) instrBox.style.display = "none";
    if (reloadBtn) reloadBtn.style.display = "none";

    const curCommitText = APP_VERSION_INFO.commit ? ` (${APP_VERSION_INFO.commit.slice(0, 7)})` : "";
    if (curVerEl) curVerEl.textContent = `v${APP_VERSION_INFO.version}${curCommitText}`;
    if (latVerEl) latVerEl.textContent = `v${APP_VERSION_INFO.version}${curCommitText} (Latest)`;
    if (notesEl) notesEl.textContent = `You are running the latest version of BESM 4E: Character Architect (v${APP_VERSION_INFO.version}${curCommitText}). No updates are currently needed.`;
  }

  function setUpdateErrorState(errMsg) {
    const curVerEl = document.getElementById("update-current-version");
    const latVerEl = document.getElementById("update-latest-version");
    const notesEl = document.getElementById("update-release-notes");
    const titleEl = document.getElementById("update-modal-title");
    const iconEl = document.getElementById("update-modal-icon");
    const headerEl = document.getElementById("update-modal-header");
    const instrBox = document.getElementById("update-instructions-box");
    const reloadBtn = document.getElementById("btn-update-reload-page");

    if (titleEl) titleEl.textContent = "Update Check Status";
    if (iconEl) iconEl.textContent = "ℹ️";
    if (headerEl) headerEl.style.background = "linear-gradient(135deg, rgba(239, 68, 68, 0.15), rgba(245, 158, 11, 0.15))";
    if (instrBox) instrBox.style.display = "none";
    if (reloadBtn) reloadBtn.style.display = "none";

    if (curVerEl) curVerEl.textContent = `v${APP_VERSION_INFO.version}`;
    if (latVerEl) latVerEl.textContent = "Unavailable";
    if (notesEl) notesEl.textContent = `Could not connect to GitHub repository (${errMsg || 'Network / offline'}).\n\nIf you are offline or behind a firewall, you can view the repository directly at:\nhttps://github.com/captainload/besm-4e-character-editor`;
  }

  function resetUpdateState() {
    const brandLogo = document.getElementById("brand-logo");
    const btnBrandUpdate = document.getElementById("btn-brand-update");
    if (brandLogo) brandLogo.style.display = "";
    if (btnBrandUpdate) {
      btnBrandUpdate.style.display = "none";
      btnBrandUpdate.classList.remove("glowing-update");
    }
  }

  async function fetchRemoteVersionInfo(isManual = false) {
    const fetchFromContentsApi = async () => {
      try {
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 6000) : null;
        const resContents = await fetch("https://api.github.com/repos/captainload/besm-4e-character-editor/contents/version.json", {
          cache: "no-store",
          headers: { "Accept": "application/vnd.github.v3+json" },
          signal: controller ? controller.signal : undefined
        });
        if (timeoutId) clearTimeout(timeoutId);
        if (resContents.ok) {
          const fileData = await resContents.json();
          if (fileData && fileData.content) {
            let decoded = "";
            if (typeof atob === "function") {
              decoded = atob(fileData.content.replace(/\s/g, ""));
            } else if (typeof Buffer !== "undefined") {
              decoded = Buffer.from(fileData.content, "base64").toString("utf-8");
            }
            const data = JSON.parse(decoded);
            if (data && data.version) {
              return data;
            }
          }
        }
      } catch (e) {
        console.warn("Contents API warning:", e);
      }
      return null;
    };

    const fetchFromRawGithub = async () => {
      try {
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 6000) : null;
        const res = await fetch(`${GITHUB_RAW_VERSION_URL}?_t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Accept": "application/json" },
          signal: controller ? controller.signal : undefined
        });
        if (timeoutId) clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (data && data.version) {
            return data;
          }
        }
      } catch (e) {
        console.warn("Raw GitHub warning:", e);
      }
      return null;
    };

    // On manual check, prioritize Contents API for instantaneous zero-cache results;
    // On automated 15-min background check, prioritize raw GitHub for unmetered requests.
    const primaryFetch = isManual ? fetchFromContentsApi : fetchFromRawGithub;
    const fallbackFetch = isManual ? fetchFromRawGithub : fetchFromContentsApi;

    let result = await primaryFetch();
    if (result && result.version) return result;

    result = await fallbackFetch();
    if (result && result.version) return result;

    // 3. Try GitHub Releases API as last resort
    try {
      const controller3 = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timeoutId3 = controller3 ? setTimeout(() => controller3.abort(), 6000) : null;
      const resReleases = await fetch("https://api.github.com/repos/captainload/besm-4e-character-editor/releases/latest", {
        cache: "no-store",
        headers: { "Accept": "application/vnd.github.v3+json" },
        signal: controller3 ? controller3.signal : undefined
      });
      if (timeoutId3) clearTimeout(timeoutId3);
      if (resReleases.ok) {
        const relData = await resReleases.json();
        if (relData && relData.tag_name) {
          return {
            version: relData.tag_name.replace(/^v/, ""),
            releaseDate: relData.published_at ? relData.published_at.split("T")[0] : "",
            notes: relData.body || relData.name || "Latest release from GitHub."
          };
        }
      }
    } catch (e) {
      console.warn("Releases API fallback warning:", e);
    }

    throw new Error("Unable to connect to GitHub repository.");
  }

  async function checkAppUpdates(isManual = false) {
    const btnCheck = document.getElementById("btn-check-updates");
    const originalText = btnCheck ? btnCheck.querySelector(".menu-item-text")?.textContent : "";

    if (isManual) {
      showToast("Checking GitHub for updates...");
      if (btnCheck) {
        btnCheck.disabled = true;
        const textSpan = btnCheck.querySelector(".menu-item-text");
        if (textSpan) textSpan.textContent = "Checking GitHub...";
      }
    }

    try {
      const remote = await fetchRemoteVersionInfo(isManual);
      const semverCmp = compareSemver(remote.version, APP_VERSION_INFO.version);
      const remoteCommitShort = remote.commit ? String(remote.commit).trim().slice(0, 7).toLowerCase() : "";
      const currentCommitShort = APP_VERSION_INFO.commit ? String(APP_VERSION_INFO.commit).trim().slice(0, 7).toLowerCase() : "";

      const updateFound = semverCmp > 0;

      if (updateFound) {
        setUpdateAvailableState(remote);
        if (isManual) {
          openModal("modal-app-update");
        } else {
          showToast(`⚡ Update available: v${remote.version}! Logo updated to 'Update!' button.`);
        }
      } else {
        // If current version is equal to or newer than remote, ensure normal logo state
        resetUpdateState();
        if (isManual) {
          setUpToDateState(remote);
          openModal("modal-app-update");
          showToast(`You are running the latest version of BESM 4E (v${APP_VERSION_INFO.version}).`);
        }
      }
      return { success: true, updateFound, remote };
    } catch (err) {
      if (isManual) {
        setUpdateErrorState(err.message);
        openModal("modal-app-update");
        showToast(`Could not check for updates: ${err.message || 'Network error'}`);
      }
      return { success: false, error: err.message };
    } finally {
      if (isManual && btnCheck) {
        btnCheck.disabled = false;
        const textSpan = btnCheck.querySelector(".menu-item-text");
        if (textSpan && originalText) textSpan.textContent = originalText;
      }
    }
  }

  function startAutoUpdateInterval() {
    stopAutoUpdateInterval();
    updateCheckTimer = setInterval(() => {
      checkAppUpdates(false);
    }, AUTO_UPDATE_INTERVAL_MS);
  }

  function stopAutoUpdateInterval() {
    if (updateCheckTimer) {
      clearInterval(updateCheckTimer);
      updateCheckTimer = null;
    }
  }

  function updateAboutModalStatus() {
    const isEnabled = localStorage.getItem("besm4e_auto_update_check") !== "false";
    const statusEl = document.getElementById("about-autocheck-status");
    if (statusEl) {
      statusEl.textContent = isEnabled ? "Enabled (Every 15 min)" : "Disabled";
      statusEl.style.color = isEnabled ? "#10b981" : "var(--text-muted)";
    }
    const verEl = document.getElementById("about-version-display");
    if (verEl) verEl.textContent = `v${APP_VERSION_INFO.version}`;
    const dateEl = document.getElementById("about-date-display");
    if (dateEl) dateEl.textContent = APP_VERSION_INFO.releaseDate;
    const commitEl = document.getElementById("about-commit-display");
    if (commitEl) commitEl.textContent = APP_VERSION_INFO.commit ? APP_VERSION_INFO.commit.slice(0, 7) : "";
    const curVerEl = document.getElementById("update-current-version");
    if (curVerEl) curVerEl.textContent = `v${APP_VERSION_INFO.version}`;
  }

  // Hook Settings Menu Buttons & Controls
  const btnCheckUpdates = document.getElementById("btn-check-updates");
  if (btnCheckUpdates) {
    btnCheckUpdates.addEventListener("click", () => {
      checkAppUpdates(true);
    });
  }

  const chkAutoUpdate = document.getElementById("chk-auto-update");
  const isAutoCheckEnabled = localStorage.getItem("besm4e_auto_update_check") !== "false";
  if (chkAutoUpdate) {
    chkAutoUpdate.checked = isAutoCheckEnabled;
    chkAutoUpdate.addEventListener("change", (e) => {
      const enabled = e.target.checked;
      localStorage.setItem("besm4e_auto_update_check", enabled ? "true" : "false");
      if (enabled) {
        startAutoUpdateInterval();
        showToast("Auto-check for updates enabled (every 15 min).");
      } else {
        stopAutoUpdateInterval();
        showToast("Auto-check for updates disabled.");
      }
      updateAboutModalStatus();
    });
  }

  const btnHelpApp = document.getElementById("btn-help-app");
  let currentHelpCategory = "all";
  function filterHelpGuide() {
    const searchEl = document.getElementById("help-search-input");
    const query = (searchEl ? searchEl.value : "").trim().toLowerCase();
    const cards = document.querySelectorAll("#help-guide-grid .help-guide-card");
    cards.forEach(card => {
      const cat = card.getAttribute("data-help-section") || "all";
      const matchesCat = currentHelpCategory === "all" || cat === currentHelpCategory;
      const matchesQuery = !query || card.textContent.toLowerCase().includes(query);
      card.style.display = (matchesCat && matchesQuery) ? "" : "none";
    });
  }

  if (btnHelpApp) {
    btnHelpApp.addEventListener("click", () => {
      const searchEl = document.getElementById("help-search-input");
      if (searchEl) searchEl.value = "";
      currentHelpCategory = "all";
      document.querySelectorAll(".help-nav-pill").forEach(p => {
        p.classList.toggle("active", p.getAttribute("data-help-cat") === "all");
      });
      filterHelpGuide();
      openModal("modal-help-app");
    });
  }

  const helpSearchInput = document.getElementById("help-search-input");
  if (helpSearchInput) {
    helpSearchInput.addEventListener("input", filterHelpGuide);
  }

  document.querySelectorAll(".help-nav-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      currentHelpCategory = pill.getAttribute("data-help-cat") || "all";
      document.querySelectorAll(".help-nav-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      filterHelpGuide();
    });
  });

  const btnAboutApp = document.getElementById("btn-about-app");
  if (btnAboutApp) {
    btnAboutApp.addEventListener("click", () => {
      updateAboutModalStatus();
      openModal("modal-about-app");
    });
  }

  const btnBrandUpdate = document.getElementById("btn-brand-update");
  if (btnBrandUpdate) {
    btnBrandUpdate.addEventListener("click", () => {
      openModal("modal-app-update");
    });
  }

  const btnCopyGitPull = document.getElementById("btn-copy-git-pull");
  if (btnCopyGitPull) {
    btnCopyGitPull.addEventListener("click", () => {
      const cmd = "git pull origin main";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(cmd).then(() => {
          showToast("Copied to clipboard: git pull origin main");
        }).catch(() => {
          showToast("Command: git pull origin main");
        });
      } else {
        showToast("Command: git pull origin main");
      }
    });
  }

  const btnUpdateReload = document.getElementById("btn-update-reload-page");
  if (btnUpdateReload) {
    btnUpdateReload.addEventListener("click", () => {
      window.location.reload();
    });
  }

  // Start background auto-check timer if enabled
  if (isAutoCheckEnabled) {
    startAutoUpdateInterval();
    // Non-intrusive initial check after short initial load delay
    setTimeout(() => {
      checkAppUpdates(false);
    }, 4500);
  }

  // Export testing and diagnostics hooks to window
  window.APP_VERSION_INFO = APP_VERSION_INFO;
  window.checkAppUpdates = checkAppUpdates;
  window.compareSemver = compareSemver;
  window.setUpdateAvailableState = setUpdateAvailableState;
  window.resetBESMUpdate = resetUpdateState;
  window.AUTO_UPDATE_INTERVAL_MS = AUTO_UPDATE_INTERVAL_MS;
  window.simulateBESMUpdate = function(mockVersion = "1.8.1", mockNotes = "Test update simulation") {
    setUpdateAvailableState({
      version: mockVersion,
      commit: "abc1234",
      notes: mockNotes
    });
    showToast(`Simulation: Update to v${mockVersion} detected! Logo changed to glowing 'Update!' button.`);
  };

  const btnOpenLibraryMenu = document.getElementById("btn-open-library-menu");
  if (btnOpenLibraryMenu) {
    btnOpenLibraryMenu.addEventListener("click", () => {
      openSaveLoadDialog("tab-library");
    });
  }

  // ========================================================================
  // PDF Export Engine (App Export Dialog Supplanting Native Browser Save)
  // ========================================================================
  const PDF_EXPORT_FOLDER_KEY = "besm4e_pdf_export_folder";
  let cachedLocalServerExportInfo = null;

  async function detectLocalServerExportInfo() {
    if (cachedLocalServerExportInfo !== null) return cachedLocalServerExportInfo;
    if (typeof window !== "undefined" && (window.location.protocol === "file:" || window.location.hostname.endsWith("github.io"))) {
      cachedLocalServerExportInfo = false;
      return false;
    }
    try {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 600) : null;
      const resp = await fetch("/api/export-info", {
        method: "GET",
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok) {
          cachedLocalServerExportInfo = data;
          return data;
        }
      }
    } catch (e) {
      // Running on static host / file:// without local Node server
    }
    cachedLocalServerExportInfo = false;
    return false;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const commaIdx = result.indexOf(",");
        resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function savePdfBlobDirectly(pdfBlob, filename, folderPath) {
    // 1. Direct write via local Node server (completely supplants native browser Save As dialog)
    const serverInfo = await detectLocalServerExportInfo();
    if (serverInfo && serverInfo.ok) {
      try {
        const pdfBase64 = await blobToBase64(pdfBlob);
        const resp = await fetch("/api/export-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename, folderPath, pdfBase64 })
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.ok) {
            const resolvedDir = data.savedPath
              ? data.savedPath.replace(/[\\/][^\\/]+$/, "")
              : (folderPath || "");
            if (resolvedDir) {
              try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, resolvedDir); } catch (e) {}
            }
            return { ok: true, method: "server", filename: data.filename || filename, savedPath: data.savedPath };
          }
        }
      } catch (err) {
        console.warn("Local server PDF save failed, trying directory handle:", err);
      }
    }

    // 2. Direct write via File System Access API Handle (walked subfolder or last exported PDF folder)
    try {
      let targetHandle = exportPdfSelectedDirHandle || null;
      let displayPath = "";

      if (targetHandle) {
        displayPath = exportPdfTreeSelectedPath || targetHandle.name || "";
      } else {
        const rootHandle = await BESM4EStorage.getPdfExportFolderHandle();
        if (rootHandle && typeof rootHandle.getDirectoryHandle === "function") {
          targetHandle = rootHandle;
          const subpath = getLastPdfExportSubpath();
          const parts = [rootHandle.name];
          for (const seg of subpath) {
            try {
              targetHandle = await targetHandle.getDirectoryHandle(seg);
              parts.push(seg);
            } catch (e) {
              break;
            }
          }
          displayPath = parts.join("/");
        }
      }

      if (targetHandle && typeof targetHandle.getFileHandle === "function") {
        let perm = "granted";
        if (typeof targetHandle.queryPermission === "function") {
          perm = await targetHandle.queryPermission({ mode: "readwrite" });
          if (perm !== "granted" && typeof targetHandle.requestPermission === "function") {
            perm = await targetHandle.requestPermission({ mode: "readwrite" });
          }
        }
        if (perm === "granted") {
          const fileHandle = await targetHandle.getFileHandle(filename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(pdfBlob);
          await writable.close();
          if (displayPath) {
            try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, displayPath); } catch (e) {}
          }
          if (exportPdfSelectedSubpath && Array.isArray(exportPdfSelectedSubpath)) {
            saveLastPdfExportSubpath(exportPdfSelectedSubpath);
          }
          return { ok: true, method: "directoryHandle", filename, savedPath: `${displayPath || targetHandle.name}/${filename}` };
        }
      }
    } catch (err) {
      console.warn("Directory handle PDF save failed, using fallback download:", err);
    }

    // 3. Clean Blob download fallback (only after all app dialogs/overlays are dismissed)
    const url = URL.createObjectURL(pdfBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, method: "download", filename };
  }

  async function openExportPdfModal() {
    if (!currentCharacter) return;
    readFormValues();
    closeModal("modal-print-preview");

    const fnameInput = document.getElementById("export-pdf-filename");
    const folderInput = document.getElementById("export-pdf-folder-path");
    const hintEl = document.getElementById("export-pdf-destination-hint");
    const statusEl = document.getElementById("export-pdf-status");
    const confirmBtn = document.getElementById("btn-confirm-export-pdf");

    closeExportPdfFileTree();

    const suggestedName = BESM4EStorage.formatSafeFilename(currentCharacter, ".pdf");
    if (fnameInput) fnameInput.value = suggestedName;
    if (statusEl) {
      statusEl.style.display = "none";
      statusEl.textContent = "";
    }
    if (confirmBtn) confirmBtn.disabled = false;

    const savedFolder = (() => {
      try { return (localStorage.getItem(PDF_EXPORT_FOLDER_KEY) || "").trim(); } catch (e) { return ""; }
    })();
    const defaultFolderName = BESM4EStorage.getDefaultFolderName() || "";

    const serverInfo = await detectLocalServerExportInfo();
    const dirHandle = await BESM4EStorage.getPdfExportFolderHandle();
    cachedPdfExportRootHandle = dirHandle || null;
    const savedSubpath = getLastPdfExportSubpath();

    if (folderInput) {
      if (serverInfo && serverInfo.ok) {
        folderInput.value = savedFolder || serverInfo.defaultExportDir || "Documents";
      } else if (dirHandle) {
        folderInput.value = savedSubpath.length > 0 ? `${dirHandle.name}/${savedSubpath.join("/")}` : (savedFolder || dirHandle.name);
      } else {
        folderInput.value = savedFolder || "Documents";
      }
    }

    if (hintEl) {
      if (serverInfo && serverInfo.ok) {
        hintEl.textContent = "Click 'Export PDF to' to save directly to the folder shown, or 'Browse Folder' to walk the full local file tree.";
      } else if (dirHandle) {
        hintEl.textContent = `Click 'Export PDF to' to save directly into "${dirHandle.name}", or 'Browse Folder' to choose any folder on your computer.`;
      } else {
        hintEl.textContent = "Default first export location: Documents. Click 'Export PDF to' to export, or 'Browse Folder' to pick any folder on your computer.";
      }
    }

    openModal("modal-export-pdf");
    if (fnameInput) {
      setTimeout(() => {
        fnameInput.focus();
        fnameInput.select();
      }, 50);
    }
  }

  window.openExportPdfModal = openExportPdfModal;

  async function exportCharacterPDF() {
    if (!currentCharacter) return;
    try {
      readFormValues();
      renderPrintSheet();
    } catch (prepErr) {
      console.error("PDF export preparation failed:", prepErr);
      showToast("Direct PDF preparation failed. Opening Print / Save as PDF dialog...");
      openPrintPreview();
      setTimeout(() => { window.print(); }, 250);
      return;
    }

    const fnameInput = document.getElementById("export-pdf-filename");
    const folderInput = document.getElementById("export-pdf-folder-path");
    const rawFname = fnameInput && fnameInput.value.trim() ? fnameInput.value.trim() : BESM4EStorage.formatSafeFilename(currentCharacter, ".pdf");
    const fname = rawFname.toLowerCase().endsWith(".pdf") ? rawFname : `${rawFname}.pdf`;
    const folderPath = folderInput ? folderInput.value.trim() : "";

    if (typeof html2pdf === "undefined") {
      closeModal("modal-export-pdf");
      showToast("Opening Print / Save as PDF dialog...");
      openPrintPreview();
      setTimeout(() => { window.print(); }, 250);
      return;
    }

    // Close the export modal before generating so no app dialog can ever obscure a save flow
    closeModal("modal-export-pdf");

    // 1. Preserve scroll position and scroll to (0, 0)
    // html2canvas calculates coordinates relative to document scroll; scrolling to (0, 0)
    // prevents viewport scroll clipping and offset issues.
    const prevScrollX = window.scrollX || window.pageXOffset || 0;
    const prevScrollY = window.scrollY || window.pageYOffset || 0;
    window.scrollTo(0, 0);

    // 2. Create a full-screen loading overlay to prevent screen flicker
    const loadingOverlay = document.createElement("div");
    loadingOverlay.id = "pdf-loading-overlay";
    loadingOverlay.style.cssText = "position: fixed; inset: 0; z-index: 100000; background: rgba(11, 15, 25, 0.95); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1rem; color: #ffffff; font-family: var(--font-family); font-size: 14pt; font-weight: 700;";
    loadingOverlay.innerHTML = `
      <div style="font-size: 32pt; animation: spin 1s linear infinite;">⏳</div>
      <div>Generating PDF Character Sheet...</div>
      <div style="font-size: 12pt; font-weight: 500; color: #94a3b8;">Formatting high-resolution printable sheet</div>
    `;
    document.body.appendChild(loadingOverlay);

    // 3. Create the printable sandbox element in normal document flow
    // Sized to exactly match Letter page printable width (195.9mm = 740px at 10mm margins)
    const sandbox = document.createElement("div");
    sandbox.className = "print-sheet pdf-export-mode";
    sandbox.setAttribute("data-theme", "light");
    sandbox.style.cssText = "position: relative; width: 740px; max-width: 100%; margin: 0 auto; padding: 0 6px !important; background: #ffffff !important; color: #111827 !important; box-sizing: border-box; overflow-x: hidden; overflow-y: visible;";

    const src = document.getElementById("print-sheet-content");
    sandbox.innerHTML = src ? src.innerHTML : "";
    document.body.appendChild(sandbox);

    // Give browser time to complete layout, parse fonts, and compute styles
    await new Promise(resolve => setTimeout(resolve, 200));

    const opt = {
      margin: [10, 10, 10, 10], // mm: 10mm margins all around
      filename: fname,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        letterRendering: true,
        backgroundColor: "#ffffff",
        logging: false,
        scrollX: 0,
        scrollY: 0
      },
      jsPDF: { unit: "mm", format: "letter", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"] }
    };

    let pdfBlob = null;
    try {
      pdfBlob = await html2pdf().set(opt).from(sandbox).outputPdf("blob");
    } catch (err) {
      console.error("PDF export error:", err);
    } finally {
      if (sandbox.parentNode) sandbox.parentNode.removeChild(sandbox);
      if (loadingOverlay.parentNode) loadingOverlay.parentNode.removeChild(loadingOverlay);
      window.scrollTo(prevScrollX, prevScrollY);
    }

    if (pdfBlob) {
      try {
        const saveResult = await savePdfBlobDirectly(pdfBlob, fname, folderPath);
        if (saveResult && saveResult.savedPath) {
          showToast(`Exported "${saveResult.filename}" to ${saveResult.savedPath}`, 4000);
        } else {
          showToast(`Exported "${fname}" as PDF!`);
        }
      } catch (saveErr) {
        console.error("PDF save error:", saveErr);
        showToast("Direct save failed. Opening Print / Save as PDF dialog...");
        openPrintPreview();
        setTimeout(() => { window.print(); }, 250);
      }
    } else {
      showToast("Direct download failed. Opening Print / Save as PDF dialog...");
      openPrintPreview();
      setTimeout(() => { window.print(); }, 250);
    }
  }

  window.exportCharacterPDF = exportCharacterPDF;

  // Export PDF Modal Controls
  const btnConfirmExportPdf = document.getElementById("btn-confirm-export-pdf");
  if (btnConfirmExportPdf) {
    btnConfirmExportPdf.addEventListener("click", async () => {
      // If running browser-only (no local Node server), ensure folder handle permission inside the click gesture
      if (!(cachedLocalServerExportInfo && cachedLocalServerExportInfo.ok)) {
        const activeHandle = exportPdfSelectedDirHandle || cachedPdfExportRootHandle;
        if (activeHandle && typeof activeHandle.queryPermission === "function") {
          try {
            let perm = await activeHandle.queryPermission({ mode: "readwrite" });
            if (perm !== "granted" && typeof activeHandle.requestPermission === "function") {
              await activeHandle.requestPermission({ mode: "readwrite" });
            }
          } catch (e) {}
        } else if (!activeHandle && typeof window !== "undefined" && window.showDirectoryPicker && (window.isSecureContext !== false)) {
          // First export in browser-only mode: confirm Documents (or chosen folder) synchronously in user gesture
          const res = await BESM4EStorage.selectPdfExportRootFolder();
          if (res && res.cancelled) return;
          if (res && res.success && res.handle) {
            cachedPdfExportRootHandle = res.handle;
            exportPdfSelectedDirHandle = res.handle;
            exportPdfSelectedSubpath = [];
            exportPdfTreeSelectedPath = res.handle.name;
            saveLastPdfExportSubpath([]);
            try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, res.handle.name); } catch (e) {}
            const folderInput = document.getElementById("export-pdf-folder-path");
            if (folderInput) folderInput.value = res.handle.name;
          }
        }
      }
      exportCharacterPDF();
    });
  }

  const exportPdfFilenameInput = document.getElementById("export-pdf-filename");
  if (exportPdfFilenameInput) {
    exportPdfFilenameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (btnConfirmExportPdf) btnConfirmExportPdf.click();
        else exportCharacterPDF();
      }
    });
  }

  // In-App PDF File Tree Browser (Defaults to Last PDF Export Location)
  const PDF_EXPORT_SUBPATH_KEY = "besm4e_pdf_export_subpath";
  var cachedPdfExportRootHandle = null;
  var exportPdfTreeMode = "server"; // "server" | "handle"
  var exportPdfTreeCurrentPath = "";
  var exportPdfTreeParentPath = null;
  var exportPdfTreeSelectedPath = "";
  var exportPdfHandleStack = []; // [{ name, handle }]
  var exportPdfSelectedDirHandle = null;
  var exportPdfSelectedSubpath = null;

  function getLastPdfExportFolder() {
    try {
      return (localStorage.getItem(PDF_EXPORT_FOLDER_KEY) || "").trim();
    } catch (e) {
      return "";
    }
  }

  function getLastPdfExportSubpath() {
    try {
      const raw = localStorage.getItem(PDF_EXPORT_SUBPATH_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(s => typeof s === "string" && s.length > 0) : [];
    } catch (e) {
      return [];
    }
  }

  function saveLastPdfExportSubpath(subpath) {
    try {
      localStorage.setItem(PDF_EXPORT_SUBPATH_KEY, JSON.stringify(Array.isArray(subpath) ? subpath : []));
    } catch (e) {}
  }

  function closeExportPdfFileTree() {
    const panel = document.getElementById("export-pdf-file-tree-panel");
    const btnBrowse = document.getElementById("btn-export-pdf-browse-folder");
    if (panel) panel.style.display = "none";
    if (btnBrowse) btnBrowse.setAttribute("aria-expanded", "false");
  }

  function getHandleStackDisplayPath(stack) {
    return (stack || []).map(item => item.name).join("/");
  }

  function getHandleStackSubpath(stack) {
    return (stack || []).slice(1).map(item => item.name);
  }

  async function renderExportPdfHandleTree() {
    const treeEl = document.getElementById("export-pdf-file-tree");
    const pathEl = document.getElementById("export-pdf-tree-current-path");
    const drivesEl = document.getElementById("export-pdf-tree-drives");
    const btnUp = document.getElementById("btn-export-pdf-tree-up");
    const folderInput = document.getElementById("export-pdf-folder-path");
    if (!treeEl) return;

    exportPdfTreeMode = "handle";

    // Render "Change Root Folder" button in the drives bar
    if (drivesEl) {
      drivesEl.innerHTML = "";
      const rootBtn = document.createElement("button");
      rootBtn.type = "button";
      rootBtn.className = "btn btn-secondary btn-sm";
      rootBtn.style.cssText = "font-size: 12pt; padding: 0.2rem 0.55rem;";
      rootBtn.textContent = "💻 Choose Root Folder...";
      rootBtn.addEventListener("click", async () => {
        const res = await BESM4EStorage.selectPdfExportRootFolder();
        if (res && res.success && res.handle) {
          exportPdfHandleStack = [{ name: res.handle.name, handle: res.handle }];
          exportPdfSelectedDirHandle = res.handle;
          exportPdfSelectedSubpath = [];
          saveLastPdfExportSubpath([]);
          try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, res.handle.name); } catch (e) {}
          await renderExportPdfHandleTree();
          showToast(`Browsing "${res.handle.name}"`);
        }
      });
      drivesEl.appendChild(rootBtn);
    }

    if (!exportPdfHandleStack || exportPdfHandleStack.length === 0) {
      if (pathEl) pathEl.textContent = "No local folder linked yet";
      if (btnUp) btnUp.disabled = true;
      treeEl.innerHTML = "";

      const promptBox = document.createElement("div");
      promptBox.style.cssText = "padding: 0.9rem; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.6rem; font-size: 12pt; color: var(--text-muted);";
      promptBox.innerHTML = `
        <div>Select a local folder on your computer to walk its full directory tree right inside this dialog.</div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-export-pdf-link-root" style="font-size: 12pt; font-weight: 700;">📂 Select Local Folder to Browse...</button>
      `;
      promptBox.querySelector("#btn-export-pdf-link-root").addEventListener("click", async () => {
        const res = await BESM4EStorage.selectPdfExportRootFolder();
        if (res && res.success && res.handle) {
          exportPdfHandleStack = [{ name: res.handle.name, handle: res.handle }];
          exportPdfSelectedDirHandle = res.handle;
          exportPdfSelectedSubpath = [];
          saveLastPdfExportSubpath([]);
          try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, res.handle.name); } catch (e) {}
          await renderExportPdfHandleTree();
        }
      });
      treeEl.appendChild(promptBox);
      return;
    }

    const currentEntry = exportPdfHandleStack[exportPdfHandleStack.length - 1];
    const currentHandle = currentEntry.handle;
    const currentDisplay = getHandleStackDisplayPath(exportPdfHandleStack);
    const currentSubpath = getHandleStackSubpath(exportPdfHandleStack);

    exportPdfTreeCurrentPath = currentDisplay;
    exportPdfTreeSelectedPath = currentDisplay;
    exportPdfSelectedDirHandle = currentHandle;
    exportPdfSelectedSubpath = currentSubpath;

    if (pathEl) pathEl.textContent = currentDisplay;
    if (folderInput) folderInput.value = currentDisplay;
    if (btnUp) btnUp.disabled = exportPdfHandleStack.length <= 1;

    // Verify / request permission if needed
    try {
      if (typeof currentHandle.queryPermission === "function") {
        let perm = await currentHandle.queryPermission({ mode: "readwrite" });
        if (perm !== "granted" && typeof currentHandle.requestPermission === "function") {
          perm = await currentHandle.requestPermission({ mode: "readwrite" });
        }
        if (perm !== "granted") {
          treeEl.innerHTML = "";
          const permBox = document.createElement("div");
          permBox.style.cssText = "padding: 0.9rem; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.6rem; font-size: 12pt; color: var(--text-muted);";
          permBox.innerHTML = `
            <div>Browser permission is needed to browse <strong>${escapeHtml(currentDisplay)}</strong>.</div>
            <button type="button" class="btn btn-primary btn-sm" style="font-size: 12pt; font-weight: 700;">🔓 Grant Folder Access</button>
          `;
          permBox.querySelector("button").addEventListener("click", async () => {
            await renderExportPdfHandleTree();
          });
          treeEl.appendChild(permBox);
          return;
        }
      }

      const folders = [];
      const pdfFiles = [];
      for await (const [name, entry] of currentHandle.entries()) {
        if (entry.kind === "directory") {
          folders.push({ name, handle: entry });
        } else if (entry.kind === "file" && name.toLowerCase().endsWith(".pdf")) {
          pdfFiles.push({ name, handle: entry });
        }
      }

      folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      pdfFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

      treeEl.innerHTML = "";
      if (folders.length === 0 && pdfFiles.length === 0) {
        treeEl.innerHTML = '<div style="padding: 0.75rem; color: var(--text-muted); font-style: italic; font-size: 12pt;">(Empty folder — ready for PDF export)</div>';
        return;
      }

      folders.forEach(folder => {
        const subPathDisplay = `${currentDisplay}/${folder.name}`;
        const subPathArr = [...currentSubpath, folder.name];
        const row = document.createElement("div");
        row.className = "export-pdf-tree-item";
        row.setAttribute("role", "treeitem");
        row.innerHTML = `
          <div style="display: flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden;">
            <span>📁</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(folder.name)}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm btn-open-subdir" style="font-size: 12pt; padding: 0.1rem 0.45rem; flex-shrink: 0;">Open ▸</button>
        `;
        row.addEventListener("click", () => {
          treeEl.querySelectorAll(".export-pdf-tree-item").forEach(el => el.classList.remove("selected"));
          row.classList.add("selected");
          exportPdfTreeSelectedPath = subPathDisplay;
          exportPdfSelectedDirHandle = folder.handle;
          exportPdfSelectedSubpath = subPathArr;
          if (folderInput) folderInput.value = subPathDisplay;
        });
        row.addEventListener("dblclick", () => {
          exportPdfHandleStack.push({ name: folder.name, handle: folder.handle });
          renderExportPdfHandleTree();
        });
        const openBtn = row.querySelector(".btn-open-subdir");
        if (openBtn) {
          openBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            exportPdfHandleStack.push({ name: folder.name, handle: folder.handle });
            renderExportPdfHandleTree();
          });
        }
        treeEl.appendChild(row);
      });

      pdfFiles.forEach(file => {
        const row = document.createElement("div");
        row.className = "export-pdf-tree-item pdf-file";
        row.setAttribute("role", "treeitem");
        row.title = "Click to use this PDF filename";
        row.innerHTML = `
          <div style="display: flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden;">
            <span>📄</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(file.name)}</span>
          </div>
          <span style="font-size: 12pt; color: var(--text-muted); flex-shrink: 0;">PDF</span>
        `;
        row.addEventListener("click", () => {
          const fnameInput = document.getElementById("export-pdf-filename");
          if (fnameInput) fnameInput.value = file.name;
          showToast(`Filename set to "${file.name}"`);
        });
        treeEl.appendChild(row);
      });
    } catch (err) {
      treeEl.innerHTML = `<div style="padding: 0.75rem; color: var(--color-danger); font-size: 12pt;">Unable to read folder: ${escapeHtml(err.message || "Permission denied")}</div>`;
    }
  }

  async function openExportPdfHandleTreeAtLastExport() {
    let rootHandle = await BESM4EStorage.getPdfExportFolderHandle();
    if (!rootHandle && typeof window !== "undefined" && window.showDirectoryPicker && (window.isSecureContext !== false)) {
      const res = await BESM4EStorage.selectPdfExportRootFolder();
      if (res && res.success && res.handle) {
        rootHandle = res.handle;
        saveLastPdfExportSubpath([]);
        try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, rootHandle.name); } catch (e) {}
      }
    }

    if (!rootHandle) {
      exportPdfHandleStack = [];
      await renderExportPdfHandleTree();
      return;
    }

    // Walk down to the last exported PDF subfolder if it still exists
    const stack = [{ name: rootHandle.name, handle: rootHandle }];
    let cursor = rootHandle;
    const lastSubpath = getLastPdfExportSubpath();
    for (const seg of lastSubpath) {
      try {
        cursor = await cursor.getDirectoryHandle(seg);
        stack.push({ name: seg, handle: cursor });
      } catch (e) {
        break;
      }
    }
    exportPdfHandleStack = stack;
    await renderExportPdfHandleTree();
  }

  async function loadExportPdfTreeDirectory(requestedPath) {
    const treeEl = document.getElementById("export-pdf-file-tree");
    const pathEl = document.getElementById("export-pdf-tree-current-path");
    const drivesEl = document.getElementById("export-pdf-tree-drives");
    const btnUp = document.getElementById("btn-export-pdf-tree-up");
    const folderInput = document.getElementById("export-pdf-folder-path");
    if (!treeEl) return;

    treeEl.innerHTML = '<div style="padding: 0.75rem; color: var(--text-muted); font-size: 12pt;">⏳ Loading folders...</div>';

    try {
      const url = `/api/list-dir?path=${encodeURIComponent(requestedPath || "")}`;
      const resp = await fetch(url, { method: "GET", cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.ok) throw new Error((data && data.error) || "Failed to list directory");

      exportPdfTreeMode = "server";
      exportPdfTreeCurrentPath = data.currentPath || "";
      exportPdfTreeParentPath = data.parentPath || null;
      exportPdfTreeSelectedPath = exportPdfTreeCurrentPath;
      exportPdfSelectedDirHandle = null;

      if (pathEl) pathEl.textContent = exportPdfTreeCurrentPath;
      if (folderInput) folderInput.value = exportPdfTreeCurrentPath;
      if (btnUp) btnUp.disabled = !exportPdfTreeParentPath;

      if (drivesEl && Array.isArray(data.drives)) {
        drivesEl.innerHTML = "";
        data.drives.forEach(drv => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-secondary btn-sm";
          btn.style.cssText = "font-size: 12pt; padding: 0.2rem 0.5rem;";
          if (exportPdfTreeCurrentPath.toUpperCase().startsWith(drv.toUpperCase())) {
            btn.style.borderColor = "var(--accent-primary)";
            btn.style.color = "var(--accent-primary)";
          }
          btn.textContent = `💽 ${drv}`;
          btn.addEventListener("click", () => loadExportPdfTreeDirectory(drv));
          drivesEl.appendChild(btn);
        });
      }

      treeEl.innerHTML = "";

      const folders = Array.isArray(data.folders) ? data.folders : [];
      const pdfFiles = Array.isArray(data.pdfFiles) ? data.pdfFiles : [];

      if (folders.length === 0 && pdfFiles.length === 0) {
        treeEl.innerHTML = '<div style="padding: 0.75rem; color: var(--text-muted); font-style: italic; font-size: 12pt;">(Empty folder — ready for PDF export)</div>';
        return;
      }

      folders.forEach(folder => {
        const row = document.createElement("div");
        row.className = "export-pdf-tree-item";
        row.setAttribute("role", "treeitem");
        row.innerHTML = `
          <div style="display: flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden;">
            <span>📁</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(folder.name)}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm btn-open-subdir" style="font-size: 12pt; padding: 0.1rem 0.45rem; flex-shrink: 0;">Open ▸</button>
        `;
        row.addEventListener("click", () => {
          treeEl.querySelectorAll(".export-pdf-tree-item").forEach(el => el.classList.remove("selected"));
          row.classList.add("selected");
          exportPdfTreeSelectedPath = folder.path;
          if (folderInput) folderInput.value = folder.path;
        });
        row.addEventListener("dblclick", () => {
          loadExportPdfTreeDirectory(folder.path);
        });
        const openBtn = row.querySelector(".btn-open-subdir");
        if (openBtn) {
          openBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            loadExportPdfTreeDirectory(folder.path);
          });
        }
        treeEl.appendChild(row);
      });

      pdfFiles.forEach(file => {
        const row = document.createElement("div");
        row.className = "export-pdf-tree-item pdf-file";
        row.setAttribute("role", "treeitem");
        row.title = "Click to use this PDF filename";
        row.innerHTML = `
          <div style="display: flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden;">
            <span>📄</span>
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(file.name)}</span>
          </div>
          <span style="font-size: 12pt; color: var(--text-muted); flex-shrink: 0;">PDF</span>
        `;
        row.addEventListener("click", () => {
          const fnameInput = document.getElementById("export-pdf-filename");
          if (fnameInput) fnameInput.value = file.name;
          showToast(`Filename set to "${file.name}"`);
        });
        treeEl.appendChild(row);
      });
    } catch (err) {
      // Client-side File System Access API real local file tree walker
      await openExportPdfHandleTreeAtLastExport();
    }
  }

  async function openExportPdfFileTree() {
    const panel = document.getElementById("export-pdf-file-tree-panel");
    const btnBrowse = document.getElementById("btn-export-pdf-browse-folder");
    const folderInput = document.getElementById("export-pdf-folder-path");
    if (!panel) return;

    const isHidden = panel.style.display === "none" || panel.style.display === "";
    if (!isHidden) {
      closeExportPdfFileTree();
      return;
    }

    panel.style.display = "block";
    if (btnBrowse) btnBrowse.setAttribute("aria-expanded", "true");

    // Default to the last location a PDF was exported to (or current input / default export folder)
    const startPath = getLastPdfExportFolder() || (folderInput && folderInput.value.trim()) || "";
    await loadExportPdfTreeDirectory(startPath);
  }

  window.openExportPdfFileTree = openExportPdfFileTree;

  let isBrowsingPdfFolder = false;

  async function handleBrowsePdfExportFolder() {
    if (isBrowsingPdfFolder) return;
    isBrowsingPdfFolder = true;
    try {
      // When local Node server is active, open the in-app full OS file tree browser (all drives & folders)
      if (cachedLocalServerExportInfo && cachedLocalServerExportInfo.ok) {
        await openExportPdfFileTree();
        return;
      }

      // When running in browser-only / static hosting, invoke the local OS folder tree browser
      // ONCE synchronously inside the click gesture, starting at the last exported folder (or Documents on first export)
      if (typeof window !== "undefined" && window.showDirectoryPicker && (window.isSecureContext !== false)) {
        const startHandle = exportPdfSelectedDirHandle || cachedPdfExportRootHandle || null;
        const res = await BESM4EStorage.selectPdfExportRootFolder(startHandle);
        if (res && res.cancelled) {
          return;
        }
        if (res && res.success && res.handle) {
          cachedPdfExportRootHandle = res.handle;
          exportPdfSelectedDirHandle = res.handle;
          exportPdfSelectedSubpath = [];
          exportPdfTreeSelectedPath = res.handle.name;
          saveLastPdfExportSubpath([]);
          try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, res.handle.name); } catch (e) {}
          const folderInput = document.getElementById("export-pdf-folder-path");
          if (folderInput) folderInput.value = res.handle.name;
          const hintEl = document.getElementById("export-pdf-destination-hint");
          if (hintEl) {
            hintEl.textContent = `Click 'Export PDF to' to save directly into "${res.handle.name}", or 'Browse Folder' to choose another folder.`;
          }
          showToast(`PDF export folder set to "${res.handle.name}"`);
        } else if (res && res.unsupported) {
          showToast("Folder browser requires Chrome/Edge over http://localhost or https:// (or start start.bat).", 4000);
        }
        return;
      }

      showToast("Folder browser requires Chrome/Edge over http://localhost or https:// (or start start.bat).", 4000);
    } finally {
      isBrowsingPdfFolder = false;
    }
  }

  const btnExportPdfBrowseFolder = document.getElementById("btn-export-pdf-browse-folder");
  if (btnExportPdfBrowseFolder) {
    btnExportPdfBrowseFolder.addEventListener("click", () => {
      handleBrowsePdfExportFolder();
    });
  }

  const btnExportPdfTreeUp = document.getElementById("btn-export-pdf-tree-up");
  if (btnExportPdfTreeUp) {
    btnExportPdfTreeUp.addEventListener("click", () => {
      if (exportPdfTreeMode === "handle") {
        if (exportPdfHandleStack.length > 1) {
          exportPdfHandleStack.pop();
          renderExportPdfHandleTree();
        }
      } else if (exportPdfTreeParentPath) {
        loadExportPdfTreeDirectory(exportPdfTreeParentPath);
      }
    });
  }

  const btnExportPdfTreeLast = document.getElementById("btn-export-pdf-tree-last");
  if (btnExportPdfTreeLast) {
    btnExportPdfTreeLast.addEventListener("click", () => {
      if (exportPdfTreeMode === "handle") {
        openExportPdfHandleTreeAtLastExport();
        return;
      }
      const lastDir = getLastPdfExportFolder();
      if (lastDir) {
        loadExportPdfTreeDirectory(lastDir);
      } else {
        loadExportPdfTreeDirectory("");
        showToast("No previous PDF export location saved yet — showing default folder.");
      }
    });
  }

  const btnExportPdfTreeSelect = document.getElementById("btn-export-pdf-tree-select");
  if (btnExportPdfTreeSelect) {
    btnExportPdfTreeSelect.addEventListener("click", () => {
      const folderInput = document.getElementById("export-pdf-folder-path");
      const chosen = exportPdfTreeSelectedPath || exportPdfTreeCurrentPath || (folderInput ? folderInput.value.trim() : "");
      if (chosen) {
        if (folderInput) folderInput.value = chosen;
        try { localStorage.setItem(PDF_EXPORT_FOLDER_KEY, chosen); } catch (e) {}
      }
      if (exportPdfTreeMode === "handle" && Array.isArray(exportPdfSelectedSubpath)) {
        saveLastPdfExportSubpath(exportPdfSelectedSubpath);
      }
      closeExportPdfFileTree();
    });
  }

  // File Menu: Export Character as PDF
  const btnMenuExportPdf = document.getElementById("btn-menu-export-pdf") || document.getElementById("btn-menu-export-md");
  if (btnMenuExportPdf) {
    btnMenuExportPdf.addEventListener("click", () => {
      openExportPdfModal();
    });
  }

  // ========================================================================
  // Character Sheet Print Preview (File Menu & Ctrl+P)
  // ========================================================================
  function openPrintPreview() {
    if (!currentCharacter) return;
    readFormValues();
    renderPrintSheet();
    openModal("modal-print-preview");
  }

  const btnMenuPrintPreview = document.getElementById("btn-menu-print-preview");
  if (btnMenuPrintPreview) {
    btnMenuPrintPreview.addEventListener("click", openPrintPreview);
  }

  const btnModalPrintSheet = document.getElementById("btn-modal-print-sheet");
  if (btnModalPrintSheet) {
    btnModalPrintSheet.addEventListener("click", () => {
      renderPrintSheet();
      window.print();
    });
  }

  const btnModalExportPdf = document.getElementById("btn-modal-export-pdf") || document.getElementById("btn-modal-copy-markdown");
  if (btnModalExportPdf) {
    btnModalExportPdf.addEventListener("click", () => {
      openExportPdfModal();
    });
  }

  window.addEventListener("beforeprint", () => {
    if (currentCharacter) {
      readFormValues();
      renderPrintSheet();
    }
  });

  // Open File Handling (Picker + Drag & Drop)
  function importCharacterFromJSON(rawText, sourceFilename = "", fileHandle = null) {
    try {
      const imported = BESM4EStorage.parseCharacter(rawText);
      confirmSaveBeforeLoad(
        () => {
          BESM4EStorage.saveCharacter(imported);
          if (fileHandle) {
            BESM4EStorage.setCurrentFileHandle(fileHandle, sourceFilename || fileHandle.name);
          } else {
            BESM4EStorage.clearCurrentFileHandle();
            if (sourceFilename && !sourceFilename.includes("pasted")) {
              BESM4EStorage._currentFileName = sourceFilename;
            }
          }
          currentCharacter = imported;
          populateCharacterDropdown();
          refreshAll();
          closeModal("modal-saveload");
          closeModal("modal-backup");
          showToast(`Loaded "${imported.name || "character"}" from ${sourceFilename || ".besm4e file"}!`);
        },
        () => {
          // Cancelled
        }
      );
    } catch (err) {
      showAppAlert("Failed to load character file. Please verify it is a valid .besm4e or JSON file.\nError: " + err.message, "File Load Error");
    }
  }

  const btnBrowseOpenFile = document.getElementById("btn-browse-open-file");
  const fileInputBesm4e = document.getElementById("file-input-besm4e");
  if (btnBrowseOpenFile && fileInputBesm4e) {
    btnBrowseOpenFile.addEventListener("click", async () => {
      if (window.showOpenFilePicker) {
        try {
          const res = await BESM4EStorage.openBESM4EWithPicker();
          if (res && res.success) {
            importCharacterFromJSON(res.text, res.filename, res.handle);
            return;
          }
        } catch (e) {
          console.warn("Picker error:", e);
        }
      }
      fileInputBesm4e.click();
    });

    fileInputBesm4e.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        importCharacterFromJSON(evt.target.result, file.name);
      };
      reader.readAsText(file);
      fileInputBesm4e.value = "";
    });
  }

  // Drag and drop zone
  const dropZone = document.getElementById("drop-zone-besm4e");
  if (dropZone) {
    ["dragenter", "dragover"].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove("drag-over");
      });
    });
    dropZone.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove("drag-over");
      let fileHandle = null;
      if (e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0]) {
        const item = e.dataTransfer.items[0];
        if (typeof item.getAsFileSystemHandle === "function") {
          try {
            const h = await item.getAsFileSystemHandle();
            if (h && h.kind === "file") {
              fileHandle = h;
            }
          } catch (err) {}
        }
      }
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
          importCharacterFromJSON(evt.target.result, file.name, fileHandle);
        };
        reader.readAsText(file);
      }
    });
  }

  // Text code import
  const btnImportText = document.getElementById("btn-import-json-text");
  if (btnImportText) {
    btnImportText.addEventListener("click", () => {
      const text = document.getElementById("import-json-text")?.value.trim();
      if (!text) {
        showAppAlert("Please paste character code / JSON first.", "Missing Character Data");
        return;
      }
      importCharacterFromJSON(text, "pasted data");
    });
  }

  // New Blank Character function
  function createBlankCharacter() {
    confirmSaveBeforeLoad(
      () => {
        BESM4EStorage.clearCurrentFileHandle();
        const newChar = new BESM4ECharacter({
          name: "",
          player: "",
          campaign: "",
          concept: "",
          tier: "heroic",
          customPointBudget: 75,
          stats: { body: 0, mind: 0, soul: 0 },
          attributes: [],
          skillGroups: [],
          defects: [],
          weapons: []
        });
        BESM4EStorage.saveCharacter(newChar);
        currentCharacter = newChar;
        populateCharacterDropdown();
        refreshAll();
        closeModal("modal-saveload");
        closeModal("modal-character-mgr");
        showToast("Created new blank character");
      },
      () => {
        // Cancelled
      }
    );
  }

  const btnNewChar = document.getElementById("btn-new-char");
  if (btnNewChar) {
    btnNewChar.addEventListener("click", createBlankCharacter);
  }

  const btnMgrNewChar = document.getElementById("btn-mgr-new-char");
  if (btnMgrNewChar) {
    btnMgrNewChar.addEventListener("click", createBlankCharacter);
  }

  function renderCharacterManagerList() {
    const listEl = document.getElementById("mgr-character-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    const list = BESM4EStorage.getCharacterSummaries();
    const countEl = document.getElementById("library-count");
    if (countEl) countEl.textContent = list.length;

    list.forEach(c => {
      const row = document.createElement("div");
      row.className = "item-row";
      row.innerHTML = `
        <div class="item-info">
          <div class="item-name">${escapeHtml(c.name || "Untitled Character")} <span class="tag-pill">${c.tier.toUpperCase()}</span></div>
          <div class="item-sub">${escapeHtml(c.concept || "No concept specified")} • Updated: ${new Date(c.updatedAt).toLocaleDateString()}</div>
        </div>
        <div class="item-controls" style="display: flex; gap: 0.35rem; align-items: center; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary btn-sm btn-select-char" data-id="${c.id}">📂 Open</button>
          <button type="button" class="btn btn-secondary btn-sm btn-export-row-char" data-id="${c.id}" title="Save as .besm4e file">💾 Save As</button>
          <button type="button" class="btn btn-secondary btn-sm btn-clone-char" data-id="${c.id}" title="Duplicate character">Copy</button>
          <button type="button" class="btn btn-danger btn-sm btn-delete-char" data-id="${c.id}" title="Delete character">✕</button>
        </div>
      `;
      listEl.appendChild(row);
    });

    listEl.querySelectorAll(".btn-select-char").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        if (id === currentCharacter?.id) {
          closeModal("modal-saveload");
          closeModal("modal-character-mgr");
          return;
        }
        confirmSaveBeforeLoad(
          () => {
            BESM4EStorage.clearCurrentFileHandle();
            currentCharacter = BESM4EStorage.loadCharacter(id);
            BESM4EStorage.setActiveId(id);
            populateCharacterDropdown();
            refreshAll();
            closeModal("modal-saveload");
            closeModal("modal-character-mgr");
            showToast(`Selected "${currentCharacter.name || "Untitled"}"`);
          },
          () => {
            // Cancelled
          }
        );
      });
    });

    listEl.querySelectorAll(".btn-export-row-char").forEach(b => {
      b.addEventListener("click", async () => {
        const id = b.getAttribute("data-id");
        const char = BESM4EStorage.loadCharacter(id);
        if (char) {
          const fname = BESM4EStorage.formatSafeFilename(char, ".besm4e");
          await BESM4EStorage.saveBESM4EWithPicker(char, fname);
          showToast(`Exported "${char.name || "Character"}"`);
        }
      });
    });

    listEl.querySelectorAll(".btn-clone-char").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const orig = BESM4EStorage.loadCharacter(id);
        if (orig) {
          BESM4EStorage.clearCurrentFileHandle();
          const cloned = orig.clone();
          BESM4EStorage.saveCharacter(cloned);
          currentCharacter = cloned;
          populateCharacterDropdown();
          refreshAll();
          renderCharacterManagerList();
          showToast(`Cloned into "${cloned.name}"`);
        }
      });
    });

    listEl.querySelectorAll(".btn-delete-char").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const list = BESM4EStorage.getCharacterSummaries();
        if (list.length <= 1) {
          showAppAlert("Cannot delete the only character. Create another first.", "Cannot Delete");
          return;
        }
        showAppConfirm(
          "Are you sure you want to delete this character?",
          () => {
            BESM4EStorage.clearCurrentFileHandle();
            BESM4EStorage.deleteCharacter(id);
            currentCharacter = BESM4EStorage.getActiveCharacter();
            populateCharacterDropdown();
            refreshAll();
            renderCharacterManagerList();
            showToast("Character deleted");
          },
          null,
          { title: "🗑️ Delete Character", confirmText: "Delete", confirmClass: "btn-danger" }
        );
      });
    });
  }

  // ========================================================================
  // Quick Save & Sync
  // ========================================================================
  function saveCurrentCharacter(silent = false) {
    if (!currentCharacter) return;
    readFormValues();
    BESM4EStorage.saveCharacter(currentCharacter);
    populateCharacterDropdown();
    if (!silent) {
      showToast("💾 Character saved to library!");
    }
  }

  const btnQuickSave = document.getElementById("btn-quick-save");
  if (btnQuickSave) {
    btnQuickSave.addEventListener("click", () => {
      executeSaveFile();
    });
  }

  // Global Keyboard Shortcuts
  window.addEventListener("keydown", (e) => {
    // Ctrl+S / Cmd+S: Save Character File (.besm4e) & Sync Library
    if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
      e.preventDefault();
      executeSaveFile();
    }
    // Ctrl+O / Cmd+O: Open / Load Character
    if ((e.ctrlKey || e.metaKey) && (e.key === "o" || e.key === "O")) {
      e.preventDefault();
      openSaveLoadDialog("tab-load-char");
    }
    // Ctrl+N / Cmd+N: New Character
    if ((e.ctrlKey || e.metaKey) && (e.key === "n" || e.key === "N")) {
      e.preventDefault();
      createBlankCharacter();
    }
    // Ctrl+P / Cmd+P: Print Preview / Print Sheet
    if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
      e.preventDefault();
      openPrintPreview();
    }
    // Alt+F: Toggle File Menu
    if (e.altKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault();
      toggleFileMenu();
    }
    // Escape: Close File Menu and any open modal
    if (e.key === "Escape") {
      closeFileMenu();
      const openModals = document.querySelectorAll(".modal-backdrop.open");
      if (openModals.length > 0) {
        const topModal = openModals[openModals.length - 1];
        topModal.classList.remove("open");
        clearActiveContainerTarget();
      }
    }
  });

  // ========================================================================
  // Builder Form Synchronization
  // ========================================================================
  function readFormValues() {
    if (!currentCharacter) return;
    currentCharacter.name = document.getElementById("char-name").value.trim();
    currentCharacter.concept = document.getElementById("char-concept").value.trim();
    const raceEl = document.getElementById("char-race");
    if (raceEl) currentCharacter.race = raceEl.value.trim();
    const classEl = document.getElementById("char-class");
    if (classEl) currentCharacter.characterClass = classEl.value.trim();
    currentCharacter.player = document.getElementById("char-player").value || "";
    currentCharacter.campaign = document.getElementById("char-campaign").value || "";
    currentCharacter.tier = document.getElementById("char-tier").value || "heroic";
    currentCharacter.customPointBudget = parseInt(document.getElementById("char-custom-budget").value, 10) || 75;
    currentCharacter.gear = document.getElementById("char-gear").value || "";
    currentCharacter.appearance = document.getElementById("char-appearance").value || "";
    currentCharacter.backstory = document.getElementById("char-backstory").value || "";
    currentCharacter.alliesEnemies = document.getElementById("char-allies").value || "";
  }

  function populateBuilderForm() {
    if (!currentCharacter) return;
    document.getElementById("char-name").value = currentCharacter.name || "";
    document.getElementById("char-concept").value = currentCharacter.concept || "";
    const raceEl = document.getElementById("char-race");
    if (raceEl) raceEl.value = currentCharacter.race || "";
    const classEl = document.getElementById("char-class");
    if (classEl) classEl.value = currentCharacter.characterClass || "";
    document.getElementById("char-player").value = currentCharacter.player || "";
    document.getElementById("char-campaign").value = currentCharacter.campaign || "";
    document.getElementById("char-tier").value = currentCharacter.tier || "heroic";
    document.getElementById("char-custom-budget").value = currentCharacter.customPointBudget || 75;
    document.getElementById("char-gear").value = currentCharacter.gear || "";
    document.getElementById("char-appearance").value = currentCharacter.appearance || "";
    document.getElementById("char-backstory").value = currentCharacter.backstory || "";
    document.getElementById("char-allies").value = currentCharacter.alliesEnemies || "";

    // Show/hide custom budget
    document.getElementById("custom-budget-group").style.display =
      currentCharacter.tier === "custom" ? "block" : "none";

    renderCoreStats();
    renderDerivedStats();
    renderPointBreakdown();
    renderBuilderAttributes();
    renderBuilderSkillGroups();
    renderBuilderDefects();
    renderBuilderWeapons();
  }

  // Reactive text inputs
  ["char-name", "char-concept", "char-race", "char-class", "char-player", "char-campaign", "char-custom-budget", "char-gear", "char-appearance", "char-backstory", "char-allies"].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", () => {
        readFormValues();
        renderPointBreakdown();
      });
    }
  });

  const charRaceInput = document.getElementById("char-race");
  if (charRaceInput) {
    charRaceInput.addEventListener("change", () => {
      if (!currentCharacter) return;
      const newVal = charRaceInput.value.trim();
      const matchedRace = currentCharacter._resolveRaceTemplate ? currentCharacter._resolveRaceTemplate(newVal) : null;
      if (matchedRace) {
        if (currentCharacter.appliedRaceTemplateId !== matchedRace.id) {
          currentCharacter.applyRaceTemplate(matchedRace.id);
          refreshAll();
          saveCurrentCharacter(true);
          showToast(`Applied Race Template: ${matchedRace.name} (${matchedRace.points === 0 ? '0 CP' : `+${matchedRace.points} CP`})`);
        }
      } else if (currentCharacter.appliedRaceTemplateId) {
        currentCharacter.removeRaceTemplate();
        currentCharacter.race = newVal;
        refreshAll();
        saveCurrentCharacter(true);
        showToast(newVal ? `Set custom race "${newVal}" (cleared previous race traits)` : "Cleared previous race template traits");
      }
    });
  }

  const charClassInput = document.getElementById("char-class");
  if (charClassInput) {
    charClassInput.addEventListener("change", () => {
      if (!currentCharacter) return;
      const newVal = charClassInput.value.trim();
      const matchedClass = currentCharacter._resolveClassTemplate ? currentCharacter._resolveClassTemplate(newVal) : null;
      if (matchedClass) {
        if (currentCharacter.appliedClassTemplateId !== matchedClass.id) {
          currentCharacter.applyClassTemplate(matchedClass.id);
          refreshAll();
          saveCurrentCharacter(true);
          showToast(`Applied Class Template: ${matchedClass.name} (+${matchedClass.points} CP)`);
        }
      } else if (currentCharacter.appliedClassTemplateId) {
        currentCharacter.removeClassTemplate();
        currentCharacter.characterClass = newVal;
        refreshAll();
        saveCurrentCharacter(true);
        showToast(newVal ? `Set custom class "${newVal}" (cleared previous class traits)` : "Cleared previous class template traits");
      }
    });
  }

  document.getElementById("char-tier").addEventListener("change", (e) => {
    readFormValues();
    document.getElementById("custom-budget-group").style.display =
      currentCharacter.tier === "custom" ? "block" : "none";
    renderPointBreakdown();
    saveCurrentCharacter(true);
  });

  // ========================================================================
  // ========================================================================
  // Core Stats Rendering & Steppers (BESM 4E: 2 CP ≤12, 4 CP >12)
  // ========================================================================
  function renderCoreStats() {
    ["body", "mind", "soul"].forEach(stat => {
      const val = currentCharacter.stats[stat] || 0;
      const valEl = document.getElementById(`val-${stat}`);
      const costEl = document.getElementById(`cost-${stat}`);
      if (valEl) {
        if (valEl.tagName === "INPUT") {
          valEl.value = val;
        } else {
          valEl.textContent = val;
        }
      }
      const cost = currentCharacter.calculateStatCost(val);
      if (costEl) costEl.textContent = `${cost} CP`;
    });
  }

  function adjustStat(stat, delta) {
    const current = currentCharacter.stats[stat] || 0;
    const target = Math.max(0, Math.min(30, current + delta));
    currentCharacter.setStat(stat, target);
    renderCoreStats();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);
  }

  document.getElementById("btn-body-minus").addEventListener("click", () => adjustStat("body", -1));
  document.getElementById("btn-body-plus").addEventListener("click", () => adjustStat("body", 1));
  document.getElementById("btn-mind-minus").addEventListener("click", () => adjustStat("mind", -1));
  document.getElementById("btn-mind-plus").addEventListener("click", () => adjustStat("mind", 1));
  document.getElementById("btn-soul-minus").addEventListener("click", () => adjustStat("soul", -1));
  document.getElementById("btn-soul-plus").addEventListener("click", () => adjustStat("soul", 1));

  // Direct typing in Core Stats combo stepper inputs
  ["body", "mind", "soul"].forEach(stat => {
    const el = document.getElementById(`val-${stat}`);
    if (el) {
      el.addEventListener("change", (e) => {
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 0) val = 0;
        val = Math.max(0, Math.min(30, val));
        currentCharacter.setStat(stat, val);
        renderCoreStats();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    }
  });

  // "Human Baseline (4/4/4)" button
  document.getElementById("btn-set-human-avg").addEventListener("click", () => {
    currentCharacter.setHumanAverageStats();
    renderCoreStats();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);
    showToast("Stats set to standard human baseline (4/4/4)");
  });

  // Builder Tab Core Stat Roll Buttons
  const btnBldBody = document.getElementById("btn-roll-builder-body");
  if (btnBldBody) {
    btnBldBody.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("stat", "body"));
    });
  }
  const btnBldMind = document.getElementById("btn-roll-builder-mind");
  if (btnBldMind) {
    btnBldMind.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("stat", "mind"));
    });
  }
  const btnBldSoul = document.getElementById("btn-roll-builder-soul");
  if (btnBldSoul) {
    btnBldSoul.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("stat", "soul"));
    });
  }

  // Builder Tab Derived Action Pills (ACV, DCV, Initiative)
  const pillAcv = document.getElementById("pill-acv");
  if (pillAcv) {
    pillAcv.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "acv"));
    });
  }
  const pillDcv = document.getElementById("pill-dcv");
  if (pillDcv) {
    pillDcv.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "dcv"));
    });
  }
  const pillInit = document.getElementById("pill-init");
  if (pillInit) {
    pillInit.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "initiative"));
    });
  }

  // ========================================================================
  // Derived Stats Rendering (BESM 4E Chapter 8, p. 168-171)
  // ========================================================================
  function renderDerivedStats() {
    const derived = currentCharacter.getDerived();
    document.getElementById("derived-cv").textContent = derived.baseCV;
    document.getElementById("derived-acv").textContent = derived.acv;
    document.getElementById("derived-dcv").textContent = derived.dcv;
    const initEl = document.getElementById("derived-init");
    if (initEl) {
      const initInfo = currentCharacter.getTraitRollInfo ? currentCharacter.getTraitRollInfo("cv", "initiative") : null;
      initEl.textContent = initInfo ? initInfo.totalModifier : (currentCharacter.getInitiative ? currentCharacter.getInitiative() : derived.acv);
      const pillInitEl = document.getElementById("pill-init");
      if (pillInitEl && initInfo && initInfo.breakdown) {
        pillInitEl.title = `Initiative Check (No TN): ${initInfo.breakdown}`;
      }
    }
    document.getElementById("derived-hp").textContent = derived.maxHealth;
    document.getElementById("derived-ep").textContent = derived.maxEnergy;
    document.getElementById("derived-dm").textContent = derived.damageMultiplier;
    document.getElementById("derived-melee-dm").textContent = derived.meleeDamageMultiplier;
    document.getElementById("derived-ar").textContent = derived.armorRating;
    document.getElementById("derived-shock").textContent = derived.shockThreshold;
  }

  // ========================================================================
  // Point Accounting Breakdown
  // ========================================================================
  function renderPointBreakdown() {
    const pt = currentCharacter.getPointBreakdown();

    // Header chip
    const chip = document.getElementById("points-chip");
    document.getElementById("points-spent-text").textContent = pt.netSpent;
    document.getElementById("points-budget-text").textContent = pt.totalBudget;

    const remainingTag = document.getElementById("points-remaining-tag");
    if (pt.isOverBudget) {
      chip.className = "points-chip over-budget";
      remainingTag.textContent = `(${Math.abs(pt.remaining)} OVER!)`;
    } else {
      chip.className = "points-chip in-budget";
      remainingTag.textContent = `(${pt.remaining} left)`;
    }

    // Card breakdown
    const statsEl = document.getElementById("breakdown-stats-cp");
    if (statsEl) statsEl.textContent = `${pt.stats.total} CP`;

    const attribsEl = document.getElementById("breakdown-attribs-cp");
    if (attribsEl) attribsEl.textContent = `${pt.attributesTotal} CP`;

    const totalSkillsCP = pt.skillGroupsTotal + (pt.skillsTotal || 0);
    const skillsEl = document.getElementById("breakdown-skills-cp");
    if (skillsEl) skillsEl.textContent = `${totalSkillsCP} CP`;

    const defectsEl = document.getElementById("breakdown-defects-cp");
    if (defectsEl) defectsEl.textContent = `-${pt.defectsRefund} CP`;

    const netEl = document.getElementById("breakdown-net-cp");
    if (netEl) netEl.textContent = `${pt.netSpent} CP`;

    const budgetEl = document.getElementById("breakdown-budget-cp");
    if (budgetEl) budgetEl.textContent = `${pt.totalBudget} CP (${pt.baseBudget} base + ${pt.earnedXP} XP)`;
    
    const remEl = document.getElementById("breakdown-remaining-cp");
    if (remEl) {
      remEl.textContent = `${pt.remaining} CP`;
      remEl.style.color = pt.isOverBudget ? "var(--color-danger)" : "var(--color-success)";
    }

    const remItem = document.getElementById("accounting-rem-item");
    if (remItem) {
      remItem.classList.toggle("over-budget", pt.isOverBudget);
    }

    const statusBadge = document.getElementById("point-accounting-status-badge");
    if (statusBadge) {
      if (pt.isOverBudget) {
        statusBadge.className = "tag-pill tag-serious";
        statusBadge.textContent = "OVER BUDGET";
      } else {
        statusBadge.className = "tag-pill tag-heroic";
        statusBadge.textContent = "IN BUDGET";
      }
    }
  }

  // ========================================================================
  // Attributes List Rendering & Interactions (Table 07 + Container Attributes)
  // ========================================================================
  function sortTraitsList(list) {
    if (!Array.isArray(list)) return [];
    const cmp = (typeof compareTraitsAlphabetically === "function")
      ? compareTraitsAlphabetically
      : (typeof BESM4ECharacter !== "undefined" && BESM4ECharacter.compareTraitsAlphabetically)
        ? BESM4ECharacter.compareTraitsAlphabetically
        : (a, b) => ((a.name || a.id || "").localeCompare(b.name || b.id || ""));
    return [...list].sort(cmp);
  }

  function renderBuilderAttributes() {
    const container = document.getElementById("builder-attributes-list");
    container.innerHTML = "";

    if (currentCharacter.attributes.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          No attributes added yet. Click "+ Add Attribute" to choose powers, combat arts, defenses, or container items/companions.
        </div>
      `;
      return;
    }

    const sortedAttrs = currentCharacter.getSortedAttributes ? currentCharacter.getSortedAttributes() : sortTraitsList(currentCharacter.attributes);
    sortedAttrs.forEach(attr => {
      if (attr.isContainer) {
        // Container Attribute Card (Item, Companion, Minions, Alternate Form, Chassis)
        let cType = attr.containerType || "item";
        if (cType === "alternate" || attr.id === "alternate_form" || (typeof attr.id === "string" && attr.id.startsWith("alternate_form_")) || attr.attributeId === "alternate_form") {
          cType = "alternate_form";
          attr.containerType = "alternate_form";
        }
        const cpInfo = currentCharacter.getContainerPoints(attr);
        const card = document.createElement("div");
        card.className = "container-attribute-card";

        let rankBadgeText = `Level ${attr.level}`;
        if (cType === "item" || cType === "chassis") {
          rankBadgeText = `${cType.toUpperCase()} Level ${attr.level} (${cpInfo.effectiveCharacterCost} CP Cost)`;
        } else {
          rankBadgeText = `Level ${attr.level} (${cpInfo.effectiveCharacterCost} CP Cost)`;
        }

        let containerInfoText = "";
        let containerIcon = "📦";
        if (cType === "chassis") {
          containerIcon = "🤖";
          containerInfoText = "Chassis Container (BESM Extras): Represents a mecha frame, android body, vehicle hull, or cybernetic frame. Contained attributes, defects, and weapons cost half value (⌊Net Contained / 2⌋ CP).";
        } else if (cType === "item") {
          containerIcon = "📦";
          containerInfoText = "Item Container (BESM 4E p. 101): Represents an external tool, magical device, weapon, or vehicle. Contained traits cost half value (⌊Net Contained / 2⌋ CP).";
        } else if (cType === "companion") {
          containerIcon = "🐾";
          containerInfoText = "Companion Container (BESM 4E p. 84): Represents an allied partner, combat familiar, pet monster, or robot partner with independent Body/Mind/Soul stats and 10 CP budget per Level.";
        } else if (cType === "alternate_form") {
          containerIcon = "✨";
          containerInfoText = "Alternate Form Container (BESM 4E p. 78): Represents a transformed state (magical girl, battle beast, super mode) with independent stats and 10 CP budget per Level.";
        } else if (cType === "minions") {
          containerIcon = "👥";
          containerInfoText = "Minions Container (BESM 4E p. 106): Represents squads of loyal subordinates, corporate security, or summoned minions.";
        }

        let summaryHtml = "";
        if (cType === "item" || cType === "chassis") {
          summaryHtml = `
            <div class="container-summary-bar">
              <span>Contained Value: <strong>${cpInfo.netContainedPoints} CP</strong></span>
              <span>•</span>
              <span style="color: var(--accent-primary); font-weight: bold;">Character Cost (1/2 Net): <strong>${cpInfo.effectiveCharacterCost} CP</strong></span>
              <span style="color: var(--text-muted); font-size: 12pt;">(BESM 4E & Extras: ⌊${cpInfo.netContainedPoints} / 2⌋)</span>
            </div>
          `;
        } else if (cType === "companion" || cType === "alternate_form") {
          const isOver = cpInfo.remainingBudget < 0;
          summaryHtml = `
            <div class="container-summary-bar">
              <span>Character Cost: <strong>${cpInfo.effectiveCharacterCost} CP</strong> (${attr.level} × 4 CP)</span>
              <span>•</span>
              <span>Budget Allowance: <strong>${cpInfo.budgetAllowance} CP</strong> (${attr.level} × 10 CP)</span>
              <span>•</span>
              <span>Spent: <strong>${cpInfo.netContainedPoints} CP</strong></span>
              <span>•</span>
              <span style="color: ${isOver ? 'var(--color-danger)' : 'var(--color-success)'}; font-weight: bold;">
                ${isOver ? `OVER BUDGET by ${Math.abs(cpInfo.remainingBudget)} CP!` : `${cpInfo.remainingBudget} CP left`}
              </span>
            </div>
          `;
        } else {
          summaryHtml = `
            <div class="container-summary-bar">
              <span>Character Cost: <strong>${cpInfo.effectiveCharacterCost} CP</strong></span>
              <span>•</span>
              <span>Contained Value: <strong>${cpInfo.netContainedPoints} CP</strong></span>
            </div>
          `;
        }

        // Container Stats Box (Chassis, Item/Vehicle, Companion, Alternate Form)
        let statsBoxHtml = "";
        if (cType === "companion" || cType === "alternate_form" || cType === "chassis" || cType === "item" || attr.isContainer) {
          const stats = attr.containerStats || { body: 0, mind: 0, soul: 0 };
          const cDerived = currentCharacter.getContainerDerived(attr.id);
          const typeLabel = (cType === "chassis") ? "Chassis" : ((cType === "item") ? "Item / Vehicle" : ((cType === "companion") ? "Companion" : "Alternate Form"));
          statsBoxHtml = `
            <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted); margin-top: 0.25rem; margin-bottom: 0.15rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;">
              <span>📊 ${typeLabel} Stats:</span>
              <span style="font-size: 12pt; font-weight: normal; color: var(--text-dim);">(Base Health = Body &times; 5; +10 HP per Tough level)</span>
            </div>
            <div class="companion-stats-box">
              <div class="companion-core-stats-group">
                <div class="companion-stat-item">
                  <span class="companion-stat-label" style="color: var(--color-body);">Body</span>
                  <div class="combo-stepper combo-stepper-sm">
                    <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${attr.id}" data-stat="body" title="Decrease Body" aria-label="Decrease Body">−</button>
                    <input type="number" class="combo-stepper-input input-cont-stat" data-id="${attr.id}" data-stat="body" value="${stats.body || 0}" min="0" max="30" style="color: var(--color-body);">
                    <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${attr.id}" data-stat="body" title="Increase Body" aria-label="Increase Body">+</button>
                  </div>
                </div>
                <div class="companion-stat-item">
                  <span class="companion-stat-label" style="color: var(--color-mind);">Mind</span>
                  <div class="combo-stepper combo-stepper-sm">
                    <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${attr.id}" data-stat="mind" title="Decrease Mind" aria-label="Decrease Mind">−</button>
                    <input type="number" class="combo-stepper-input input-cont-stat" data-id="${attr.id}" data-stat="mind" value="${stats.mind || 0}" min="0" max="30" style="color: var(--color-mind);">
                    <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${attr.id}" data-stat="mind" title="Increase Mind" aria-label="Increase Mind">+</button>
                  </div>
                </div>
                <div class="companion-stat-item">
                  <span class="companion-stat-label" style="color: var(--color-soul);">Soul</span>
                  <div class="combo-stepper combo-stepper-sm">
                    <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${attr.id}" data-stat="soul" title="Decrease Soul" aria-label="Decrease Soul">−</button>
                    <input type="number" class="combo-stepper-input input-cont-stat" data-id="${attr.id}" data-stat="soul" value="${stats.soul || 0}" min="0" max="30" style="color: var(--color-soul);">
                    <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${attr.id}" data-stat="soul" title="Increase Soul" aria-label="Increase Soul">+</button>
                  </div>
                </div>
              </div>
              ${cDerived ? `
                <div class="companion-derived-row">
                  <span>CV: <strong>${cDerived.baseCV}</strong></span>
                  <span>•</span>
                  <span>ACV: <strong>${cDerived.acv}</strong></span>
                  <span>•</span>
                  <span>DCV: <strong>${cDerived.dcv}</strong></span>
                  <span>•</span>
                  <span style="background: rgba(239, 68, 68, 0.15); border: 1px solid var(--color-health); border-radius: 4px; padding: 0.1rem 0.4rem;">
                    Total Health: <strong style="color: var(--color-health); font-weight: 800;">${cDerived.maxHealth} HP</strong>
                  </span>
                  <span>•</span>
                  <span>Energy: <strong style="color: var(--color-energy);">${cDerived.maxEnergy} EP</strong></span>
                  <span>•</span>
                  <span>DM: <strong>${cDerived.damageMultiplier}</strong></span>
                  <span>•</span>
                  <span style="background: rgba(59, 130, 246, 0.15); border: 1px solid var(--color-armour); border-radius: 4px; padding: 0.1rem 0.4rem;">
                    Armour: <strong style="color: var(--accent-primary); font-weight: 800;">${cDerived.armorRating} AR</strong>
                  </span>
                </div>
              ` : ""}
            </div>
          `;
        }

        function renderContainerSubTraitsHtml(targetContainer, isNested = false, parentContainerId = null) {
          const traits = targetContainer.containerTraits || { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
          const cpInfo = currentCharacter.getContainerPoints(targetContainer);
          const totalTraitsCount = (traits.attributes?.length || 0) + 
                                   (traits.skillGroups?.length || 0) + 
                                   (traits.skills?.length || 0) + 
                                   (traits.defects?.length || 0) + 
                                   (traits.weapons?.length || 0);

          let html = "";
          if (totalTraitsCount === 0) {
            const targetLabel = isNested ? "transformed state" : (targetContainer.containerType || "container");
            return `
              <div style="font-size: 12pt; color: var(--text-dim); margin-top: 0.35rem; font-style: italic;">
                No traits added yet. Click the buttons above to build powers, skills, defects, or weapons into this ${targetLabel}.
              </div>
            `;
          }

          // Attributes
          if (traits.attributes && traits.attributes.length > 0) {
            html += `<div class="container-traits-category-title">✨ Attributes (${cpInfo.attributesCost} CP)</div>`;
            sortTraitsList(traits.attributes).forEach(ca => {
              const isCaCont = !isNested && (ca.isContainer || ['alternate_form', 'item', 'companion', 'minions', 'chassis'].some(c => 
                ca.id === c || 
                (typeof ca.id === 'string' && ca.id.startsWith(c + '_')) || 
                ca.attributeId === c || 
                ca.containerType === c || 
                (c === 'alternate_form' && ca.containerType === 'alternate')
              ));

              if (isCaCont) {
                ca.isContainer = true;
                if (!ca.containerType || ca.containerType === "alternate") {
                  ca.containerType = (ca.id === "alternate_form" || (typeof ca.id === "string" && ca.id.startsWith("alternate_form_")) || ca.attributeId === "alternate_form")
                    ? "alternate_form"
                    : (ca.attributeId || (typeof ca.id === "string" ? ca.id.split('_')[0] : "container"));
                }
                if (!ca.containerStats) ca.containerStats = { body: 0, mind: 0, soul: 0 };
                if (!ca.containerTraits) ca.containerTraits = { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
                if (!Array.isArray(ca.containerTraits.attributes)) ca.containerTraits.attributes = [];
                if (!Array.isArray(ca.containerTraits.skillGroups)) ca.containerTraits.skillGroups = [];
                if (!Array.isArray(ca.containerTraits.skills)) ca.containerTraits.skills = [];
                if (!Array.isArray(ca.containerTraits.defects)) ca.containerTraits.defects = [];
                if (!Array.isArray(ca.containerTraits.weapons)) ca.containerTraits.weapons = [];

                const caCpInfo = currentCharacter.getContainerPoints(ca);
                const caType = ca.containerType;
                let caIcon = "✨";
                let caInfoText = "Alternate Form Container (BESM 4E p. 78): Transformed state (robot mode, battle beast, super mode) built on 10 CP budget per Level with independent stats.";
                if (caType === "chassis") {
                  caIcon = "🤖";
                  caInfoText = "Chassis Container: Contained traits cost half value.";
                } else if (caType === "companion") {
                  caIcon = "🐾";
                  caInfoText = "Companion Container: Independent stats and 10 CP budget per Level.";
                } else if (caType === "item") {
                  caIcon = "📦";
                  caInfoText = "Item Container: Contained traits cost half value.";
                }

                const isCaOver = caCpInfo.remainingBudget < 0;
                let caSummaryHtml = "";
                if (caType === "companion" || caType === "alternate_form") {
                  caSummaryHtml = `
                    <div class="container-summary-bar">
                      <span>Contained Item Cost: <strong>${caCpInfo.effectiveCharacterCost} CP</strong> (${ca.level} × ${ca.costPerLevel || 4} CP)</span>
                      <span>•</span>
                      <span>Budget Allowance: <strong>${caCpInfo.budgetAllowance} CP</strong> (${ca.level} × 10 CP)</span>
                      <span>•</span>
                      <span>Spent: <strong>${caCpInfo.netContainedPoints} CP</strong></span>
                      <span>•</span>
                      <span style="color: ${isCaOver ? 'var(--color-danger)' : 'var(--color-success)'}; font-weight: bold;">
                        ${isCaOver ? `OVER BUDGET by ${Math.abs(caCpInfo.remainingBudget)} CP!` : `${caCpInfo.remainingBudget} CP left`}
                      </span>
                    </div>
                  `;
                } else {
                  caSummaryHtml = `
                    <div class="container-summary-bar">
                      <span>Contained Cost: <strong>${caCpInfo.effectiveCharacterCost} CP</strong></span>
                      <span>•</span>
                      <span>Spent: <strong>${caCpInfo.netContainedPoints} CP</strong></span>
                    </div>
                  `;
                }

                let caStatsBoxHtml = "";
                if (caType === "companion" || caType === "alternate_form" || caType === "chassis" || caType === "item" || ca.isContainer) {
                  const caStats = ca.containerStats || { body: 0, mind: 0, soul: 0 };
                  const caDerived = currentCharacter.getContainerDerived(ca.id);
                  const caTypeLabel = (caType === "chassis") ? "Chassis" : ((caType === "item") ? "Item / Vehicle" : ((caType === "companion") ? "Companion" : "Alternate Form"));
                  caStatsBoxHtml = `
                    <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted); margin-top: 0.25rem; margin-bottom: 0.15rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;">
                      <span>📊 ${caTypeLabel} Stats:</span>
                      <span style="font-size: 12pt; font-weight: normal; color: var(--text-dim);">(Base Health = Body &times; 5; +10 HP per Tough level)</span>
                    </div>
                    <div class="companion-stats-box">
                      <div class="companion-core-stats-group">
                        <div class="companion-stat-item">
                          <span class="companion-stat-label" style="color: var(--color-body);">Body</span>
                          <div class="combo-stepper combo-stepper-sm">
                            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${ca.id}" data-stat="body" title="Decrease Body" aria-label="Decrease Body">−</button>
                            <input type="number" class="combo-stepper-input input-cont-stat" data-id="${ca.id}" data-stat="body" value="${caStats.body || 0}" min="0" max="30" style="color: var(--color-body);">
                            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${ca.id}" data-stat="body" title="Increase Body" aria-label="Increase Body">+</button>
                          </div>
                        </div>
                        <div class="companion-stat-item">
                          <span class="companion-stat-label" style="color: var(--color-mind);">Mind</span>
                          <div class="combo-stepper combo-stepper-sm">
                            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${ca.id}" data-stat="mind" title="Decrease Mind" aria-label="Decrease Mind">−</button>
                            <input type="number" class="combo-stepper-input input-cont-stat" data-id="${ca.id}" data-stat="mind" value="${caStats.mind || 0}" min="0" max="30" style="color: var(--color-mind);">
                            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${ca.id}" data-stat="mind" title="Increase Mind" aria-label="Increase Mind">+</button>
                          </div>
                        </div>
                        <div class="companion-stat-item">
                          <span class="companion-stat-label" style="color: var(--color-soul);">Soul</span>
                          <div class="combo-stepper combo-stepper-sm">
                            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-stat-minus" data-id="${ca.id}" data-stat="soul" title="Decrease Soul" aria-label="Decrease Soul">−</button>
                            <input type="number" class="combo-stepper-input input-cont-stat" data-id="${ca.id}" data-stat="soul" value="${caStats.soul || 0}" min="0" max="30" style="color: var(--color-soul);">
                            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-stat-plus" data-id="${ca.id}" data-stat="soul" title="Increase Soul" aria-label="Increase Soul">+</button>
                          </div>
                        </div>
                      </div>
                      ${caDerived ? `
                        <div class="companion-derived-row">
                          <span>CV: <strong>${caDerived.baseCV}</strong></span>
                          <span>•</span>
                          <span>ACV: <strong>${caDerived.acv}</strong></span>
                          <span>•</span>
                          <span>DCV: <strong>${caDerived.dcv}</strong></span>
                          <span>•</span>
                          <span style="background: rgba(239, 68, 68, 0.15); border: 1px solid var(--color-health); border-radius: 4px; padding: 0.1rem 0.4rem;">
                            Total Health: <strong style="color: var(--color-health); font-weight: 800;">${caDerived.maxHealth} HP</strong>
                          </span>
                          <span>•</span>
                          <span>Energy: <strong style="color: var(--color-energy);">${caDerived.maxEnergy} EP</strong></span>
                          <span>•</span>
                          <span>DM: <strong>${caDerived.damageMultiplier}</strong></span>
                          <span>•</span>
                          <span style="background: rgba(59, 130, 246, 0.15); border: 1px solid var(--color-armour); border-radius: 4px; padding: 0.1rem 0.4rem;">
                            Armour: <strong style="color: var(--accent-primary); font-weight: 800;">${caDerived.armorRating} AR</strong>
                          </span>
                        </div>
                      ` : ""}
                    </div>
                  `;
                }

                const caNestedTraitsHtml = renderContainerSubTraitsHtml(ca, true, targetContainer.id);

                html += `
                  <div class="nested-container-card">
                    <div class="container-header">
                      <div class="container-name-wrap">
                        <span style="font-size: 1.1rem;">${caIcon}</span>
                        <input type="text" class="container-name-input" data-id="${ca.id}" value="${escapeHtml(ca.name)}" title="Click to rename transformed state">
                        <button type="button" class="btn-trait-help-popover" data-trait-type="attribute" data-trait-id="${ca.attributeId || ca.id}" title="View rules description for ${escapeHtml(ca.name)}">?</button>
                        <span class="tag-pill" style="color: var(--accent-primary); font-weight: 700;">${caType.toUpperCase()}</span>
                        <span class="rank-badge">Level ${ca.level} (${ca.level * (ca.costPerLevel || 4)} CP Cost)</span>
                      </div>
                      <div class="item-controls">
                        <div class="combo-stepper combo-stepper-sm" title="Adjust Level">
                          <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-trait-minus" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" aria-label="Decrease level">−</button>
                          <input type="number" class="combo-stepper-input input-cont-trait-level" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" value="${ca.level || 1}" min="1" max="10" style="width: 2.5rem;" title="Level">
                          <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-trait-plus" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" aria-label="Increase level">+</button>
                        </div>
                        <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;" title="Remove ${escapeHtml(ca.name)}">✕</button>
                      </div>
                    </div>
                    <div class="container-banner-info">${caIcon} ${caInfoText}</div>
                    <div class="trait-desc-wrap" style="margin-bottom: 0.4rem;">
                      <span class="trait-desc-icon" title="Description">📝</span>
                      <input type="text" class="trait-desc-input cont-attr-desc-input" data-container="${targetContainer.id}" data-id="${ca.id}" placeholder="Enter description of transformed mode (e.g. Robot / Battle mode)..." value="${escapeHtml(ca.customDesc || '')}" title="Click to edit description">
                    </div>
                    ${caSummaryHtml}
                    ${caStatsBoxHtml}
                    <div class="container-quick-buttons">
                      <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${ca.id}" data-type="attribute">+ Attribute</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${ca.id}" data-type="skill">+ Skill / Group</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${ca.id}" data-type="defect">+ Defect</button>
                      <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${ca.id}" data-type="weapon">+ Weapon</button>
                    </div>
                    <div class="container-traits-panel">
                      ${caNestedTraitsHtml}
                    </div>
                  </div>
                `;
                return;
              }

              const def = BESM4E_RULES.getAttributeDef(ca.attributeId || ca.id);
              const desc = ca.customDesc || (def ? def.description : "");
              const cat = ca.category || (def ? def.category : "supernatural");
              const hasSubTraits = def && Array.isArray(def.subTraits) && def.subTraits.length > 0;
              const hasDetail = def && !!def.detailLabel;
              if (hasDetail && def.id !== "weapon" && !ca.detail && ca.name && ca.name.includes("(") && ca.name.includes(")")) {
                const parenMatch = ca.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
                if (parenMatch && def && parenMatch[1].trim().toLowerCase() === def.name.toLowerCase()) {
                  ca.name = def.name;
                  ca.detail = parenMatch[2].trim();
                }
              }
              if (hasSubTraits && !ca.subTrait) {
                ca.subTrait = def.subTraits[0];
              }
              const isContCustomAttr = ca.isCustom || (typeof ca.id === 'string' && ca.id.startsWith("custom_")) || (typeof ca.attributeId === 'string' && ca.attributeId.startsWith("custom_"));
              let cleanContName = stripRedundantTraitDesc(ca.name, ca.detail, ca.customDesc, ca.subTrait, (def && def.id !== "weapon" && def.detailLabel) ? def.name : "");
              const subTraitTitle = ca.subTrait ? `: <span style="color: var(--accent-primary); font-weight: 700;">${escapeHtml(ca.subTrait)}</span>` : "";
              const detailTitle = "";
              const detailPill = "";

              const defaultContCatalogDesc = def ? (def.description || "") : "";
              const hasContCustomDesc = ca.customDesc && ca.customDesc !== defaultContCatalogDesc;
              const unifiedContDescValue = ca.detail || (hasContCustomDesc ? ca.customDesc : "");
              const unifiedContPlaceholder = (hasDetail && def.detailPlaceholder)
                ? def.detailPlaceholder
                : (defaultContCatalogDesc || "Enter custom attribute description...");
              const unifiedContLabelHtml = hasDetail
                ? `<span class="trait-config-label" style="white-space: nowrap;">📝 ${escapeHtml(def.detailLabel)}:</span>`
                : `<span class="trait-desc-icon" title="Attribute description">📝</span>`;

              let configBarHtml = "";
              if (hasSubTraits) {
                configBarHtml = `
                  <div class="trait-config-bar">
                    <span class="trait-config-label">${escapeHtml(def.subTraitLabel || "Sub-Trait")}:</span>
                    <select class="trait-subtrait-select cont-attr-subtrait-select" data-container="${targetContainer.id}" data-id="${ca.id}">
                      ${def.subTraits.map(st => `<option value="${escapeHtml(st)}" ${st === ca.subTrait ? "selected" : ""}>${escapeHtml(st)}</option>`).join("")}
                    </select>
                  </div>
                `;
              }

              const costInfo = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
                ? BESM4E_RULES.calculateAttributeCost(ca)
                : { level: ca.level || 1, baseCost: (ca.level || 1) * (ca.costPerLevel || 1), enhCost: 0, limRefund: 0, totalCost: (ca.level || 1) * (ca.costPerLevel || 1), enhancements: [], limiters: [] };

              const rankBadgeText = (costInfo.enhCost > 0 || costInfo.limRefund > 0)
                ? `Level ${ca.level} (${costInfo.totalCost} CP [Base ${costInfo.baseCost}${costInfo.enhCost ? ` +${costInfo.enhCost}` : ""}${costInfo.limRefund ? ` -${costInfo.limRefund}` : ""}])`
                : `Level ${ca.level} (${costInfo.totalCost} CP)`;

              const acceptsModifiers = BESM4E_RULES.attributeAcceptsModifiers(ca.attributeId || ca.id);
              let contModifiersPanelHtml = "";
              if (acceptsModifiers) {
                const baseContAttrId = (ca.attributeId || ca.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
                const legalEnh = BESM4E_RULES.getLegalEnhancementsForAttribute(ca.attributeId || ca.id);
                const legalLim = BESM4E_RULES.getLegalLimitersForAttribute(ca.attributeId || ca.id);
                const enhOptions = legalEnh.map(e => `<option value="${escapeHtml(e.id)}" data-max-rank="${e.maxRank || 5}">${escapeHtml(e.name)} (+${e.costPerRank || 1} CP/rk${e.maxRank === 1 ? ', 1 rk max' : `, max rk ${e.maxRank || 5}`})</option>`).join("");
                const limOptions = legalLim.map(l => `<option value="${escapeHtml(l.id)}" data-max-rank="${l.maxRank || 5}">${escapeHtml(l.name)} (-${l.refundPerRank || 1} CP/rk${l.maxRank === 1 ? ', 1 rk max' : `, max rk ${l.maxRank || 5}`})</option>`).join("");

                const enhPills = (costInfo.enhancements || []).map(e => {
                  const isUnique = (e.id === "unique_enhancement" || (e.name && e.name.toLowerCase().includes("unique enhancement")));
                  const modDef = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseContAttrId, "enhancement", e.id || e.name) : null;
                  const maxRank = e.maxRank || (modDef && modDef.maxRank) || 5;
                  const descInput = isUnique ? `
                    <input type="text" class="trait-desc-inline input-cont-attr-enh-desc" data-container="${targetContainer.id}" data-id="${ca.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" value="${escapeHtml(e.description || '')}" placeholder="Description (e.g. Silver Touch)..." title="Describe unique enhancement" style="flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; font-size: 12pt; padding: 0.15rem 0.45rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
                  ` : (e.description ? ` <span style="opacity: 0.9;">[${escapeHtml(e.description)}]</span>` : "");
                  return `
                  <span class="modifier-pill modifier-pill-enhancement${isUnique ? ' modifier-pill-unique' : ''}">
                    <span class="btn-cont-trait-pill-info" data-container="${targetContainer.id}" data-attr-id="${ca.id}" data-mod-id="${escapeHtml(e.instanceId || e.id || e.name)}" data-type="Enhancement" title="Click to view trait details" style="cursor: pointer; white-space: nowrap; flex-shrink: 0;">
                      ✨ ${escapeHtml(e.name)}
                    </span>
                    ${descInput}
                    <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem; flex-shrink: 0;">
                      <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-attr-enh-pill-minus" data-container="${targetContainer.id}" data-id="${ca.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                      <input type="number" class="combo-stepper-input input-cont-attr-enh-pill-rank" data-container="${targetContainer.id}" data-id="${ca.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" value="${e.rank}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
                      <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-attr-enh-pill-plus" data-container="${targetContainer.id}" data-id="${ca.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${e.rank >= maxRank ? 'disabled' : ''}>+</button>
                    </div>
                    <span style="font-weight: 700; white-space: nowrap; flex-shrink: 0;">(+${e.rank * (e.costPerRank || 1)} CP)</span>
                    <button type="button" class="modifier-pill-del btn-cont-attr-del-enh" data-container="${targetContainer.id}" data-id="${ca.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Remove Enhancement" style="flex-shrink: 0;">✕</button>
                  </span>
                `}).join("");

                const limPills = (costInfo.limiters || []).map(l => {
                  const isUnique = (l.id === "unique_limiter" || (l.name && l.name.toLowerCase().includes("unique limiter")));
                  const modDef = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseContAttrId, "limiter", l.id || l.name) : null;
                  const maxRank = l.maxRank || (modDef && modDef.maxRank) || 5;
                  const descInput = isUnique ? `
                    <input type="text" class="trait-desc-inline input-cont-attr-lim-desc" data-container="${targetContainer.id}" data-id="${ca.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" value="${escapeHtml(l.description || '')}" placeholder="Description (e.g. Night only)..." title="Describe unique limiter" style="flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; font-size: 12pt; padding: 0.15rem 0.45rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
                  ` : (l.description ? ` <span style="opacity: 0.9;">[${escapeHtml(l.description)}]</span>` : "");
                  return `
                  <span class="modifier-pill modifier-pill-limiter${isUnique ? ' modifier-pill-unique' : ''}">
                    <span class="btn-cont-trait-pill-info" data-container="${targetContainer.id}" data-attr-id="${ca.id}" data-mod-id="${escapeHtml(l.instanceId || l.id || l.name)}" data-type="Limiter" title="Click to view trait details" style="cursor: pointer; white-space: nowrap; flex-shrink: 0;">
                      ⚠️ ${escapeHtml(l.name)}
                    </span>
                    ${descInput}
                    <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem; flex-shrink: 0;">
                      <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-attr-lim-pill-minus" data-container="${targetContainer.id}" data-id="${ca.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                      <input type="number" class="combo-stepper-input input-cont-attr-lim-pill-rank" data-container="${targetContainer.id}" data-id="${ca.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" value="${l.rank}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
                      <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-attr-lim-pill-plus" data-container="${targetContainer.id}" data-id="${ca.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${l.rank >= maxRank ? 'disabled' : ''}>+</button>
                    </div>
                    <span style="font-weight: 700; white-space: nowrap; flex-shrink: 0;">(-${l.rank * (l.refundPerRank || 1)} CP)</span>
                    <button type="button" class="modifier-pill-del btn-cont-attr-del-lim" data-container="${targetContainer.id}" data-id="${ca.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Remove Limiter" style="flex-shrink: 0;">✕</button>
                  </span>
                `}).join("");

                const hasPills = enhPills || limPills;

                contModifiersPanelHtml = `
                  <div class="attribute-modifiers-panel" style="margin-top: 0.35rem; padding: 0.4rem; background: var(--bg-tertiary); border-radius: var(--radius-sm); border: 1px solid var(--border-color);">
                    <div class="modifier-panel-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.3rem; font-size: 12pt;">
                      <span>✨ Legal Enhancements & ⚠️ Limiters</span>
                      <span class="modifier-summary-badge" style="font-size: 12pt; opacity: 0.85;">Base: ${costInfo.baseCost} CP | Enh: +${costInfo.enhCost} CP | Lim: -${costInfo.limRefund} CP</span>
                    </div>
                    <div class="modifier-dropdown-row" style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center;">
                      <div class="modifier-select-group" style="display: flex; flex-direction: column; gap: 0.25rem;">
                        <div style="display: flex; gap: 0.25rem; align-items: center;">
                          <label style="font-size: 12pt;">Enh:</label>
                          <select class="modifier-select cont-attr-enh-select" data-container="${targetContainer.id}" data-id="${ca.id}" style="font-size: 12pt;">
                            <option value="">-- Choose Legal Enhancement --</option>
                            ${enhOptions}
                          </select>
                          <button type="button" class="btn btn-secondary btn-sm btn-trait-info btn-cont-attr-enh-info" data-container="${targetContainer.id}" data-id="${ca.id}" title="View selected enhancement description">❓</button>
                          <div class="combo-stepper combo-stepper-sm" style="width: auto;">
                            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-attr-enh-rank-minus" data-container="${targetContainer.id}" data-id="${ca.id}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                            <input type="number" class="combo-stepper-input cont-attr-enh-rank" data-container="${targetContainer.id}" data-id="${ca.id}" min="1" max="5" value="1" style="width: 2.2rem; font-size: 12pt;" title="Rank">
                            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-attr-enh-rank-plus" data-container="${targetContainer.id}" data-id="${ca.id}" title="Increase Rank" aria-label="Increase Rank">+</button>
                          </div>
                          <button type="button" class="btn btn-secondary btn-sm btn-cont-attr-add-enh" data-container="${targetContainer.id}" data-id="${ca.id}" style="font-size: 12pt;">+ Add</button>
                        </div>
                      </div>
                      <div class="modifier-select-group" style="display: flex; flex-direction: column; gap: 0.25rem;">
                        <div style="display: flex; gap: 0.25rem; align-items: center;">
                          <label style="font-size: 12pt;">Lim:</label>
                          <select class="modifier-select cont-attr-lim-select" data-container="${targetContainer.id}" data-id="${ca.id}" style="font-size: 12pt;">
                            <option value="">-- Choose Legal Limiter --</option>
                            ${limOptions}
                          </select>
                          <button type="button" class="btn btn-secondary btn-sm btn-trait-info btn-cont-attr-lim-info" data-container="${targetContainer.id}" data-id="${ca.id}" title="View selected limiter description">❓</button>
                          <div class="combo-stepper combo-stepper-sm" style="width: auto;">
                            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-attr-lim-rank-minus" data-container="${targetContainer.id}" data-id="${ca.id}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                            <input type="number" class="combo-stepper-input cont-attr-lim-rank" data-container="${targetContainer.id}" data-id="${ca.id}" min="1" max="5" value="1" style="width: 2.2rem; font-size: 12pt;" title="Rank">
                            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-attr-lim-rank-plus" data-container="${targetContainer.id}" data-id="${ca.id}" title="Increase Rank" aria-label="Increase Rank">+</button>
                          </div>
                          <button type="button" class="btn btn-secondary btn-sm btn-cont-attr-add-lim" data-container="${targetContainer.id}" data-id="${ca.id}" style="font-size: 12pt;">+ Add</button>
                        </div>
                      </div>
                    </div>
                    <div class="attr-modifier-desc-box" id="cont-attr-desc-${targetContainer.id}-${ca.id}"></div>
                    <div class="modifier-pills-list" style="margin-top: 0.25rem; display: flex; flex-wrap: wrap; gap: 0.3rem;">
                      ${hasPills ? (enhPills + limPills) : `<span style="color: var(--text-dim); font-size: 12pt; font-style: italic;">No modifiers assigned. Select legal options above.</span>`}
                    </div>
                  </div>
                `;
              }

              html += `
                <div class="container-trait-item-wrap">
                  <div class="container-trait-header">
                    <div>
                      <strong>${escapeHtml(cleanContName)}${subTraitTitle}${detailTitle}</strong>
                      <button type="button" class="btn-trait-help-popover" data-trait-type="attribute" data-trait-id="${ca.attributeId || ca.id}" title="View rules description for ${escapeHtml(cleanContName)}">?</button>
                      <span class="tag-pill">${escapeHtml(cat)}</span>
                      <span class="rank-badge">${rankBadgeText}</span>
                    </div>
                    <div style="display: flex; gap: 0.35rem; align-items: center;">
                      ${(ca.attributeId === 'weapon' || ca.id === 'weapon' || (typeof ca.id === 'string' && ca.id.startsWith('weapon_'))) ? `
                        <button type="button" class="btn btn-secondary btn-sm btn-weapon-roll btn-cont-attr-weapon-roll" data-container="${targetContainer.id}" data-id="${ca.id}" title="Roll Attack for ${escapeHtml(ca.name)}">⚔️ Roll</button>
                      ` : (BESM4ECharacter.isRollableAttribute(ca) ? `
                        <button type="button" class="btn btn-secondary btn-sm btn-attr-roll btn-cont-attr-roll" data-container="${targetContainer.id}" data-id="${ca.id}" title="Roll ${escapeHtml(ca.name)} Power Check">🎲 Roll</button>
                      ` : "")}
                      <div class="combo-stepper combo-stepper-sm" title="Adjust Level">
                        <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-trait-minus" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" aria-label="Decrease level">−</button>
                        <input type="number" class="combo-stepper-input input-cont-trait-level" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" value="${ca.level || 1}" min="1" max="100">
                        <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-trait-plus" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" aria-label="Increase level">+</button>
                      </div>
                      <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="attributes" data-trait="${ca.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;">✕</button>
                    </div>
                  </div>
                  ${configBarHtml}
                  ${contModifiersPanelHtml}
                  <div class="trait-desc-wrap" style="margin-top: 0.25rem;">
                    ${unifiedContLabelHtml}
                    <input type="text" class="trait-desc-input trait-detail-input cont-attr-desc-input cont-attr-detail-input" data-container="${targetContainer.id}" data-id="${ca.id}" data-has-detail="${hasDetail ? '1' : '0'}" placeholder="${escapeHtml(unifiedContPlaceholder)}" value="${escapeHtml(unifiedContDescValue)}" title="Click to edit ${escapeHtml(hasDetail ? def.detailLabel : 'attribute description')}">
                  </div>
                </div>
              `;
            });
          }

          // Skill Groups
          if (traits.skillGroups && traits.skillGroups.length > 0) {
            html += `<div class="container-traits-category-title">🎯 Skill Groups (${cpInfo.skillGroupsCost} CP)</div>`;
            sortTraitsList(traits.skillGroups).forEach(cs => {
              const def = BESM4E_RULES.getSkillGroupDef(cs.id);
              const desc = cs.customDesc || (def ? def.description : "");
              const constituentSkills = BESM4E_RULES.getConstituentSkills(cs.id);
              const skillsBadges = constituentSkills.map(s => 
                `<span class="skill-tag-pill"><strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span><button type="button" class="btn-trait-help-popover btn-trait-popover-pill" data-trait-type="skill" data-trait-id="${s.id}" title="View rules for ${escapeHtml(s.name)}">?</button></span>`
              ).join("");

              html += `
                <div class="container-trait-item-wrap">
                  <div class="container-trait-header">
                    <div>
                      <strong>${escapeHtml(cs.name)} Group</strong>
                      <button type="button" class="btn-trait-help-popover" data-trait-type="skill_group" data-trait-id="${cs.id}" title="View rules description for ${escapeHtml(cs.name)} Group">?</button>
                      <span class="tag-pill">${(cs.tier || "field").toUpperCase()} (${cs.costPerLevel} CP/lvl)</span>
                      <span class="rank-badge">Level ${cs.level} (+${cs.level}) [${cs.level * cs.costPerLevel} CP]</span>
                    </div>
                    <div style="display: flex; gap: 0.35rem; align-items: center;">
                      <button type="button" class="btn btn-secondary btn-sm btn-sg-roll btn-cont-sg-roll" data-container="${targetContainer.id}" data-id="${cs.id}" title="Roll ${escapeHtml(cs.name)} Skill Group Check">🎲 Roll</button>
                      <div class="combo-stepper combo-stepper-sm" title="Adjust Level">
                        <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-trait-minus" data-container="${targetContainer.id}" data-type="skillGroups" data-trait="${cs.id}" aria-label="Decrease level">−</button>
                        <input type="number" class="combo-stepper-input input-cont-trait-level" data-container="${targetContainer.id}" data-type="skillGroups" data-trait="${cs.id}" value="${cs.level || 1}" min="1" max="6">
                        <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-trait-plus" data-container="${targetContainer.id}" data-type="skillGroups" data-trait="${cs.id}" aria-label="Increase level">+</button>
                      </div>
                      <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="skillGroups" data-trait="${cs.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;">✕</button>
                    </div>
                  </div>
                  ${desc ? `<div class="container-trait-desc">${escapeHtml(desc)}</div>` : ""}
                  ${skillsBadges ? `<div class="skill-constituents-wrapper">${skillsBadges}</div>` : ""}
                </div>
              `;
            });
          }

          // Individual Skills
          if (traits.skills && traits.skills.length > 0) {
            html += `<div class="container-traits-category-title">🎯 Individual Skills (${cpInfo.skillsCost || 0} CP)</div>`;
            sortTraitsList(traits.skills).forEach(csk => {
              const def = BESM4E_RULES.getSkillDef(csk.id);
              const desc = csk.customDesc || (def ? def.description : "");
              const spec = csk.specialization ? ` (${csk.specialization})` : "";
              const hasSpecs = def && Array.isArray(def.specializations) && def.specializations.length > 0;
              let specBarHtml = "";
              if (hasSpecs) {
                specBarHtml = `
                  <div class="trait-config-bar">
                    <span class="trait-config-label">Specialization:</span>
                    <select class="trait-subtrait-select cont-skill-spec-select" data-container="${targetContainer.id}" data-id="${csk.id}">
                      <option value="">None / General</option>
                      ${def.specializations.map(sp => `<option value="${escapeHtml(sp)}" ${sp === csk.specialization ? "selected" : ""}>${escapeHtml(sp)}</option>`).join("")}
                    </select>
                    <input type="text" class="trait-detail-input cont-skill-spec-input" data-container="${targetContainer.id}" data-id="${csk.id}" placeholder="Or custom specialization..." value="${escapeHtml(def.specializations.includes(csk.specialization) ? '' : (csk.specialization || ''))}">
                  </div>
                `;
              }
              html += `
                <div class="container-trait-item-wrap">
                  <div class="container-trait-header">
                    <div>
                      <strong>${escapeHtml(csk.name)}${escapeHtml(spec)}</strong>
                      <button type="button" class="btn-trait-help-popover" data-trait-type="skill" data-trait-id="${csk.skillId || csk.id}" title="View rules description for ${escapeHtml(csk.name)}">?</button>
                      <span class="tag-pill">${escapeHtml(csk.stat || "Mind")}</span>
                      ${csk.groupName ? `<span class="tag-pill" style="opacity: 0.7;">${escapeHtml(csk.groupName)} Group</span>` : ""}
                      <span class="rank-badge">Level ${csk.level} (+${csk.level}) [${csk.level * (csk.costPerLevel || 1)} CP]</span>
                    </div>
                    <div style="display: flex; gap: 0.35rem; align-items: center;">
                      <button type="button" class="btn btn-secondary btn-sm btn-sk-roll btn-cont-sk-roll" data-container="${targetContainer.id}" data-id="${csk.id}" title="Roll ${escapeHtml(csk.name)} Skill Check">🎲 Roll</button>
                      <div class="combo-stepper combo-stepper-sm" title="Adjust Level">
                        <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-trait-minus" data-container="${targetContainer.id}" data-type="skills" data-trait="${csk.id}" aria-label="Decrease level">−</button>
                        <input type="number" class="combo-stepper-input input-cont-trait-level" data-container="${targetContainer.id}" data-type="skills" data-trait="${csk.id}" value="${csk.level || 1}" min="1" max="6">
                        <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-trait-plus" data-container="${targetContainer.id}" data-type="skills" data-trait="${csk.id}" aria-label="Increase level">+</button>
                      </div>
                      <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="skills" data-trait="${csk.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;">✕</button>
                    </div>
                  </div>
                  ${specBarHtml}
                  ${desc ? `<div class="container-trait-desc">${escapeHtml(desc)}</div>` : ""}
                </div>
              `;
            });
          }

          // Defects
          if (traits.defects && traits.defects.length > 0) {
            html += `<div class="container-traits-category-title">⚠️ Defects (-${cpInfo.defectsRefund} CP Refund)</div>`;
            sortTraitsList(traits.defects).forEach(cd => {
              const def = BESM4E_RULES.getDefectDef(cd.defectId || cd.id);
              if (def && !cd.detail && cd.name && cd.name.includes("(") && cd.name.includes(")")) {
                const parenMatch = cd.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
                if (parenMatch) {
                  const prefix = parenMatch[1].trim();
                  const inner = parenMatch[2].trim();
                  if (prefix.toLowerCase() === def.name.toLowerCase() && cd.name.toLowerCase() !== def.name.toLowerCase()) {
                    cd.name = def.name;
                    cd.detail = inner;
                  } else if (def.id === "ism" && prefix.toLowerCase() === "ism" && cd.name.toLowerCase() !== def.name.toLowerCase()) {
                    cd.name = def.name;
                    cd.detail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
                  }
                }
              }
              const cleanCdName = stripRedundantTraitDesc(cd.name, cd.detail, cd.customDesc, "", def ? def.name : "");
              const desc = cd.customDesc || (def ? def.description : "");
              const hasDetail = def && !!def.detailLabel;
              const detailPill = "";

              const defaultContDefDesc = def ? (def.description || "") : "";
              const hasContCustomDefDesc = cd.customDesc && cd.customDesc !== defaultContDefDesc;
              const unifiedContDefDescVal = cd.detail || (hasContCustomDefDesc ? cd.customDesc : "");
              const unifiedContDefPlaceholder = (hasDetail && def.detailPlaceholder)
                ? def.detailPlaceholder
                : (defaultContDefDesc || "Enter custom defect description...");
              const unifiedContDefLabelHtml = hasDetail
                ? `<span class="trait-config-label" style="white-space: nowrap;">📝 ${escapeHtml(def.detailLabel)}:</span>`
                : `<span class="trait-desc-icon" title="Defect description">📝</span>`;

              const showStaticRulesDesc = hasDetail && desc && (!cd.detail || desc.trim().toLowerCase() !== cd.detail.trim().toLowerCase());

              html += `
                <div class="container-trait-item-wrap">
                  <div class="container-trait-header">
                    <div>
                      <strong>${escapeHtml(cleanCdName)}</strong>
                      <button type="button" class="btn-trait-help-popover" data-trait-type="defect" data-trait-id="${cd.defectId || cd.id}" title="View rules description for ${escapeHtml(cleanCdName)}">?</button>
                      ${detailPill}
                      <span class="tag-pill">${(cd.category || "lesser").toUpperCase()}</span>
                      <span class="refund-badge">Rank ${cd.rank} (-${cd.rank * cd.refundPerRank} CP refund)</span>
                    </div>
                    <div style="display: flex; gap: 0.35rem; align-items: center;">
                      <div class="combo-stepper combo-stepper-sm" title="Adjust Rank">
                        <button type="button" class="combo-stepper-btn combo-stepper-minus btn-cont-trait-minus" data-container="${targetContainer.id}" data-type="defects" data-trait="${cd.id}" aria-label="Decrease rank">−</button>
                        <input type="number" class="combo-stepper-input input-cont-trait-level" data-container="${targetContainer.id}" data-type="defects" data-trait="${cd.id}" value="${cd.rank || 1}" min="1" max="6">
                        <button type="button" class="combo-stepper-btn combo-stepper-plus btn-cont-trait-plus" data-container="${targetContainer.id}" data-type="defects" data-trait="${cd.id}" aria-label="Increase rank">+</button>
                      </div>
                      <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="defects" data-trait="${cd.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;">✕</button>
                    </div>
                  </div>
                  ${showStaticRulesDesc ? `<div class="container-trait-desc" style="border-left-color: var(--color-warning);">⚠️ ${escapeHtml(desc)}</div>` : ""}
                  <div class="trait-desc-wrap" style="margin-top: 0.25rem;">
                    ${unifiedContDefLabelHtml}
                    <input type="text" class="trait-desc-input trait-detail-input cont-defect-desc-input cont-defect-detail-input" data-container="${targetContainer.id}" data-id="${cd.id}" data-has-detail="${hasDetail ? '1' : '0'}" placeholder="${escapeHtml(unifiedContDefPlaceholder)}" value="${escapeHtml(unifiedContDefDescVal)}" title="Click to edit ${escapeHtml(hasDetail ? def.detailLabel : 'defect description')}">
                  </div>
                </div>
              `;
            });
          }

          // Weapons
          if (traits.weapons && traits.weapons.length > 0) {
            const derived = currentCharacter.getContainerDerived(targetContainer.id) || currentCharacter.getDerived();
            html += `<div class="container-traits-category-title">⚔️ Weapons & Attacks (${cpInfo.weaponsCost} CP Value)</div>`;
            sortTraitsList(traits.weapons).forEach(cw => {
              const isMelee = (cw.range || "").toLowerCase().includes("melee");
              const dm = isMelee ? (derived.meleeDamageMultiplier || derived.meleeDm || derived.dm || 5) : (derived.damageMultiplier || derived.dm || 5);
              const dmg = cw.level * dm;
              html += `
                <div class="container-trait-item-wrap">
                  <div class="container-trait-header">
                    <div>
                      <strong>${escapeHtml(cw.name)}</strong>
                      <span class="tag-pill">Level ${cw.level}</span>
                      <span class="tag-pill" style="color: var(--color-warning);">Base Dmg: ${dmg}</span>
                      <span class="tag-pill">${escapeHtml(cw.range)}</span>
                      <span style="color: var(--text-muted); font-size: 12pt;">(${cw.level * 2} CP value)</span>
                    </div>
                    <div style="display: flex; gap: 0.25rem; align-items: center;">
                      <button type="button" class="btn btn-secondary btn-sm btn-weapon-roll btn-cont-weapon-roll" data-container="${targetContainer.id}" data-id="${cw.id}" title="Roll Attack for ${escapeHtml(cw.name)}">⚔️ Roll</button>
                      <button type="button" class="btn btn-danger btn-sm btn-cont-trait-delete" data-container="${targetContainer.id}" data-type="weapons" data-trait="${cw.id}" style="padding: 0.1rem 0.35rem; font-size: 12pt;">✕</button>
                    </div>
                  </div>
                  ${(cw.enhancements && cw.enhancements !== "None") || (cw.limiters && cw.limiters !== "None") ? `
                    <div style="font-size: 12pt; margin-top: 0.25rem; display: flex; gap: 0.4rem; flex-wrap: wrap;">
                      ${cw.enhancements && cw.enhancements !== "None" ? `<span style="color: #34d399;">✨ ${escapeHtml(cw.enhancements)}</span>` : ""}
                      ${cw.limiters && cw.limiters !== "None" ? `<span style="color: #f87171;">⚠️ ${escapeHtml(cw.limiters)}</span>` : ""}
                    </div>
                  ` : ""}
                  ${cw.notes ? `<div class="container-trait-desc">${escapeHtml(cw.notes)}</div>` : ""}
                </div>
              `;
            });
          }

          return html;
        }

        const traitsListHtml = renderContainerSubTraitsHtml(attr, false);

        card.innerHTML = `
          <div class="container-header">
            <div class="container-name-wrap">
              <span style="font-size: 1.1rem;">${containerIcon}</span>
              <input type="text" class="container-name-input" data-id="${attr.id}" value="${escapeHtml(attr.name)}" title="Click to rename container">
              <button type="button" class="btn-trait-help-popover" data-trait-type="attribute" data-trait-id="${attr.attributeId || attr.id}" title="View rules description for ${escapeHtml(attr.name)}">?</button>
              <span class="tag-pill" style="color: var(--accent-primary); font-weight: 700;">${cType.toUpperCase()}</span>
              <span class="rank-badge">${rankBadgeText}</span>
            </div>
            <div class="item-controls">
              <div class="combo-stepper combo-stepper-sm" title="Adjust container level">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-minus" data-id="${attr.id}" title="Decrease container level" aria-label="Decrease container level">−</button>
                <input type="number" class="combo-stepper-input input-attr-level" data-id="${attr.id}" value="${attr.level}" min="1" max="50" style="width: 2.5rem;" title="Container Level">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-plus" data-id="${attr.id}" title="Increase container level" aria-label="Increase container level">+</button>
              </div>
              <button class="btn btn-danger btn-sm btn-attr-delete" data-id="${attr.id}" title="Remove container">✕</button>
            </div>
          </div>
          <div class="container-banner-info">${containerIcon} ${containerInfoText}</div>
          <div class="trait-desc-wrap" style="margin-bottom: 0.4rem;">
            <span class="trait-desc-icon" title="Container description">📝</span>
            <input type="text" class="trait-desc-input container-desc-input" data-id="${attr.id}" placeholder="Enter container description..." value="${escapeHtml(attr.customDesc || '')}" title="Click to edit container description">
          </div>
          ${summaryHtml}
          ${statsBoxHtml}
          <div class="container-quick-buttons">
            <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${attr.id}" data-type="attribute">+ Attribute</button>
            <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${attr.id}" data-type="skill">+ Skill / Group</button>
            <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${attr.id}" data-type="defect">+ Defect</button>
            <button type="button" class="btn btn-secondary btn-sm btn-open-cont-add" data-id="${attr.id}" data-type="weapon">+ Weapon</button>
          </div>
          <div class="container-traits-panel">
            ${traitsListHtml}
          </div>
        `;
        container.appendChild(card);
      } else {
        // Standard Attribute Row
        const def = BESM4E_RULES.getAttributeDef(attr.attributeId || attr.id);
        const hasSubTraits = def && Array.isArray(def.subTraits) && def.subTraits.length > 0;
        const hasDetail = def && !!def.detailLabel;
        if (hasDetail && def.id !== "weapon" && !attr.detail && attr.name && attr.name.includes("(") && attr.name.includes(")")) {
          const parenMatch = attr.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
          if (parenMatch && def && parenMatch[1].trim().toLowerCase() === def.name.toLowerCase()) {
            attr.name = def.name;
            attr.detail = parenMatch[2].trim();
          }
        }
        if (hasSubTraits && !attr.subTrait) {
          attr.subTrait = def.subTraits[0];
        }
        const isCustomAttr = attr.isCustom || (typeof attr.id === 'string' && attr.id.startsWith("custom_")) || (typeof attr.attributeId === 'string' && attr.attributeId.startsWith("custom_"));
        let cleanName = stripRedundantTraitDesc(attr.name, attr.detail, attr.customDesc, attr.subTrait, (def && def.id !== "weapon" && def.detailLabel) ? def.name : "");
        const subTraitTitle = attr.subTrait ? `: <span style="color: var(--accent-primary); font-weight: 700;">${escapeHtml(attr.subTrait)}</span>` : "";
        const detailTitle = "";
        const subTraitPill = attr.subTrait ? `<span class="tag-pill" style="color: var(--accent-primary); font-weight: 600;">${escapeHtml(attr.subTrait)}</span>` : "";
        const detailPill = "";
        const baseAttrId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const acceptsModifiers = BESM4E_RULES.attributeAcceptsModifiers(baseAttrId);
        const costInfo = BESM4E_RULES.calculateAttributeCost(attr);
        const totalCost = costInfo.totalCost;

        const allowsMulti = def && (def.allowMultiple || (hasSubTraits && def.subTraits.length > 1) || hasDetail);
        const addAnotherBtn = allowsMulti ? `
          <button type="button" class="btn btn-secondary btn-sm btn-attr-add-another" data-id="${attr.id}" title="Add another instance of ${escapeHtml(def ? def.name : attr.name)}">+ Another</button>
        ` : "";

        const defaultCatalogDesc = def ? (def.description || "") : "";
        const hasCustomDesc = attr.customDesc && attr.customDesc !== defaultCatalogDesc;
        const unifiedDescValue = attr.detail || (hasCustomDesc ? attr.customDesc : "");
        const unifiedPlaceholder = (hasDetail && def.detailPlaceholder)
          ? def.detailPlaceholder
          : (defaultCatalogDesc || "Enter custom attribute description...");
        const unifiedLabelHtml = hasDetail
          ? `<span class="trait-config-label" style="white-space: nowrap;">📝 ${escapeHtml(def.detailLabel)}:</span>`
          : `<span class="trait-desc-icon" title="Attribute description">📝</span>`;

        let configBarHtml = "";
        if (hasSubTraits) {
          configBarHtml = `
            <div class="trait-config-bar">
              <span class="trait-config-label">${escapeHtml(def.subTraitLabel || "Sub-Trait")}:</span>
              <select class="trait-subtrait-select attr-subtrait-select" data-id="${attr.id}">
                ${def.subTraits.map(st => `<option value="${escapeHtml(st)}" ${st === attr.subTrait ? "selected" : ""}>${escapeHtml(st)}</option>`).join("")}
              </select>
            </div>
          `;
        }

        let modifiersPanelHtml = "";
        if (acceptsModifiers) {
          const legalEnhancements = BESM4E_RULES.getLegalEnhancementsForAttribute(baseAttrId);
          const legalLimiters = BESM4E_RULES.getLegalLimitersForAttribute(baseAttrId);

          const enhOptions = legalEnhancements.map(e => `<option value="${escapeHtml(e.id)}" data-max-rank="${e.maxRank || 5}" title="${escapeHtml(e.description || '')}">${escapeHtml(e.name)} (+${e.costPerRank || 1} CP/rk${e.maxRank === 1 ? ', 1 rk max' : `, max rk ${e.maxRank || 5}`})</option>`).join("");
          const limOptions = legalLimiters.map(l => `<option value="${escapeHtml(l.id)}" data-max-rank="${l.maxRank || 5}" title="${escapeHtml(l.description || '')}">${escapeHtml(l.name)} (-${l.refundPerRank || 1} CP/rk${l.maxRank === 1 ? ', 1 rk max' : `, max rk ${l.maxRank || 5}`})</option>`).join("");

          const enhPills = (costInfo.enhancements || []).map(e => {
            const isUnique = (e.id === "unique_enhancement" || (e.name && e.name.toLowerCase().includes("unique enhancement")));
            const modDef = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "enhancement", e.id || e.name) : null;
            const maxRank = e.maxRank || (modDef && modDef.maxRank) || 5;
            const descInput = isUnique ? `
              <input type="text" class="trait-desc-inline input-attr-enh-desc" data-id="${attr.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" value="${escapeHtml(e.description || '')}" placeholder="Description (e.g. Silver Touch)..." title="Describe unique enhancement" style="flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; font-size: 12pt; padding: 0.15rem 0.45rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
            ` : (e.description ? ` <span style="opacity: 0.9;">[${escapeHtml(e.description)}]</span>` : "");
            return `
            <span class="modifier-pill modifier-pill-enhancement${isUnique ? ' modifier-pill-unique' : ''}">
              <span class="btn-trait-pill-info" data-attr-id="${attr.id}" data-mod-id="${escapeHtml(e.instanceId || e.id || e.name)}" data-type="Enhancement" title="Click to view trait details" style="cursor: pointer; white-space: nowrap; flex-shrink: 0;">
                ✨ ${escapeHtml(e.name)}
              </span>
              ${descInput}
              <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem; flex-shrink: 0;">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-enh-pill-minus" data-id="${attr.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                <input type="number" class="combo-stepper-input input-attr-enh-pill-rank" data-id="${attr.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" value="${e.rank}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-enh-pill-plus" data-id="${attr.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${e.rank >= maxRank ? 'disabled' : ''}>+</button>
              </div>
              <span style="font-weight: 700; white-space: nowrap; flex-shrink: 0;">(+${e.rank * (e.costPerRank || 1)} CP)</span>
              <button type="button" class="modifier-pill-del btn-attr-del-enh" data-id="${attr.id}" data-enh="${escapeHtml(e.instanceId || e.id || e.name)}" title="Remove Enhancement" style="flex-shrink: 0;">✕</button>
            </span>
          `}).join("");

          const limPills = (costInfo.limiters || []).map(l => {
            const isUnique = (l.id === "unique_limiter" || (l.name && l.name.toLowerCase().includes("unique limiter")));
            const modDef = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "limiter", l.id || l.name) : null;
            const maxRank = l.maxRank || (modDef && modDef.maxRank) || 5;
            const descInput = isUnique ? `
              <input type="text" class="trait-desc-inline input-attr-lim-desc" data-id="${attr.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" value="${escapeHtml(l.description || '')}" placeholder="Description (e.g. Night only)..." title="Describe unique limiter" style="flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; font-size: 12pt; padding: 0.15rem 0.45rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
            ` : (l.description ? ` <span style="opacity: 0.9;">[${escapeHtml(l.description)}]</span>` : "");
            return `
            <span class="modifier-pill modifier-pill-limiter${isUnique ? ' modifier-pill-unique' : ''}">
              <span class="btn-trait-pill-info" data-attr-id="${attr.id}" data-mod-id="${escapeHtml(l.instanceId || l.id || l.name)}" data-type="Limiter" title="Click to view trait details" style="cursor: pointer; white-space: nowrap; flex-shrink: 0;">
                ⚠️ ${escapeHtml(l.name)}
              </span>
              ${descInput}
              <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem; flex-shrink: 0;">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-lim-pill-minus" data-id="${attr.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                <input type="number" class="combo-stepper-input input-attr-lim-pill-rank" data-id="${attr.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" value="${l.rank}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-lim-pill-plus" data-id="${attr.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${l.rank >= maxRank ? 'disabled' : ''}>+</button>
              </div>
              <span style="font-weight: 700; white-space: nowrap; flex-shrink: 0;">(-${l.rank * (l.refundPerRank || 1)} CP)</span>
              <button type="button" class="modifier-pill-del btn-attr-del-lim" data-id="${attr.id}" data-lim="${escapeHtml(l.instanceId || l.id || l.name)}" title="Remove Limiter" style="flex-shrink: 0;">✕</button>
            </span>
          `}).join("");

          const hasPills = enhPills || limPills;

          modifiersPanelHtml = `
            <div class="attribute-modifiers-panel">
              <div class="modifier-panel-header">
                <span>✨ Legal Enhancements & ⚠️ Limiters</span>
                <span class="modifier-summary-badge">Base: ${costInfo.baseCost} CP | Enh: +${costInfo.enhCost} CP | Lim: -${costInfo.limRefund} CP</span>
              </div>
              <div class="modifier-dropdown-row">
                <div class="modifier-select-group" style="display: flex; flex-direction: column; gap: 0.25rem;">
                  <div style="display: flex; gap: 0.25rem; align-items: center; width: 100%;">
                    <label>Enhancement:</label>
                    <select class="modifier-select attr-enh-select" data-id="${attr.id}">
                      <option value="">-- Choose Legal Enhancement --</option>
                      ${enhOptions}
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm btn-trait-info btn-attr-enh-info" data-id="${attr.id}" title="View selected enhancement description">❓</button>
                    <div class="combo-stepper combo-stepper-sm" style="width: auto;">
                      <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-enh-rank-minus" data-id="${attr.id}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                      <input type="number" class="combo-stepper-input attr-enh-rank" data-id="${attr.id}" min="1" max="5" value="1" style="width: 2.5rem; font-size: 12pt;" title="Rank">
                      <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-enh-rank-plus" data-id="${attr.id}" title="Increase Rank" aria-label="Increase Rank">+</button>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm btn-attr-add-enh" data-id="${attr.id}" style="font-size: 12pt;">+ Add</button>
                  </div>
                </div>
                <div class="modifier-select-group" style="display: flex; flex-direction: column; gap: 0.25rem;">
                  <div style="display: flex; gap: 0.25rem; align-items: center; width: 100%;">
                    <label>Limiter:</label>
                    <select class="modifier-select attr-lim-select" data-id="${attr.id}">
                      <option value="">-- Choose Legal Limiter --</option>
                      ${limOptions}
                    </select>
                    <button type="button" class="btn btn-secondary btn-sm btn-trait-info btn-attr-lim-info" data-id="${attr.id}" title="View selected limiter description">❓</button>
                    <div class="combo-stepper combo-stepper-sm" style="width: auto;">
                      <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-lim-rank-minus" data-id="${attr.id}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
                      <input type="number" class="combo-stepper-input attr-lim-rank" data-id="${attr.id}" min="1" max="5" value="1" style="width: 2.5rem; font-size: 12pt;" title="Rank">
                      <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-lim-rank-plus" data-id="${attr.id}" title="Increase Rank" aria-label="Increase Rank">+</button>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm btn-attr-add-lim" data-id="${attr.id}" style="font-size: 12pt;">+ Add</button>
                  </div>
                </div>
              </div>
              <div class="attr-modifier-desc-box" id="attr-desc-${attr.id}"></div>
              <div class="modifier-pills-list">
                ${hasPills ? (enhPills + limPills) : `<span style="color: var(--text-dim); font-size: 12pt; font-style: italic;">No modifiers assigned. Select legal options above.</span>`}
              </div>
            </div>
          `;
        }

        const row = document.createElement("div");
        row.className = "item-row";
        row.style.flexDirection = "column";
        row.style.alignItems = "stretch";
        row.style.gap = "0.35rem";
        row.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <div class="item-name">
              <strong>${escapeHtml(cleanName)}${subTraitTitle}${detailTitle}</strong>
              <button type="button" class="btn-trait-help-popover" data-trait-type="attribute" data-trait-id="${attr.attributeId || attr.id}" title="View rules description for ${escapeHtml(cleanName)}">?</button>
              <span class="tag-pill">${escapeHtml(attr.category)}</span>
              <span class="rank-badge">Level ${attr.level} (${totalCost} CP)</span>
            </div>
            <div class="item-controls">
              ${addAnotherBtn}
              ${(attr.attributeId === 'weapon' || attr.id === 'weapon' || (typeof attr.id === 'string' && attr.id.startsWith('weapon_'))) ? `
                <button type="button" class="btn btn-secondary btn-sm btn-weapon-roll" data-id="${attr.id}" title="Roll Attack for ${escapeHtml(attr.name)}">⚔️ Roll Attack</button>
              ` : (BESM4ECharacter.isRollableAttribute(attr) ? `
                <button type="button" class="btn btn-secondary btn-sm btn-attr-roll" data-id="${attr.id}" title="Roll ${escapeHtml(attr.name)} Power Check">🎲 Roll</button>
              ` : "")}
              <div class="combo-stepper combo-stepper-sm" title="Adjust attribute level">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-attr-minus" data-id="${attr.id}" title="Decrease level" aria-label="Decrease level">−</button>
                <input type="number" class="combo-stepper-input input-attr-level" data-id="${attr.id}" value="${attr.level}" min="1" max="50" style="width: 2.5rem;" title="Attribute Level">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-attr-plus" data-id="${attr.id}" title="Increase level" aria-label="Increase level">+</button>
              </div>
              <button class="btn btn-danger btn-sm btn-attr-delete" data-id="${attr.id}" title="Remove attribute">✕</button>
            </div>
          </div>
          ${configBarHtml}
          ${modifiersPanelHtml}
          <div class="trait-desc-wrap" style="margin-top: 0.25rem;">
            ${unifiedLabelHtml}
            <input type="text" class="trait-desc-input trait-detail-input attr-desc-input attr-detail-input" data-id="${attr.id}" data-has-detail="${hasDetail ? '1' : '0'}" placeholder="${escapeHtml(unifiedPlaceholder)}" value="${escapeHtml(unifiedDescValue)}" title="Click to edit ${escapeHtml(hasDetail ? def.detailLabel : 'attribute description')}">
          </div>
        `;
        container.appendChild(row);
      }
    });

    // Renaming container inputs
    container.querySelectorAll(".container-name-input").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const attr = (currentCharacter.getContainerAttribute && currentCharacter.getContainerAttribute(id)) || currentCharacter.attributes.find(a => a.id === id);
        if (attr) {
          attr.name = e.target.value.trim() || attr.name;
          saveCurrentCharacter(true);
          renderPrintSheet();
          renderPlayMode();
        }
      });
    });

    // Opening container trait catalog modals
    container.querySelectorAll(".btn-open-cont-add").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const type = btn.getAttribute("data-type");
        setActiveContainerTarget(id);
        if (type === "attribute") {
          renderAttributeCatalog();
          openModal("modal-add-attribute");
        } else if (type === "skill") {
          renderSkillCatalog();
          openModal("modal-add-skill");
        } else if (type === "defect") {
          renderDefectCatalog();
          openModal("modal-add-defect");
        } else if (type === "weapon") {
          openWeaponModal();
        }
      });
    });

    // Companion Stats Steppers
    container.querySelectorAll(".btn-cont-stat-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const stat = btn.getAttribute("data-stat");
        const attr = currentCharacter.getContainerAttribute(id);
        if (attr && attr.containerStats) {
          const cur = attr.containerStats[stat] || 0;
          currentCharacter.setContainerStat(id, stat, cur - 1);
          renderBuilderAttributes();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-cont-stat-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const stat = btn.getAttribute("data-stat");
        const attr = currentCharacter.getContainerAttribute(id);
        if (attr && attr.containerStats) {
          const cur = attr.containerStats[stat] || 0;
          currentCharacter.setContainerStat(id, stat, cur + 1);
          renderBuilderAttributes();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    // Contained Sub-Trait Level Steppers
    container.querySelectorAll(".btn-cont-trait-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const type = btn.getAttribute("data-type");
        const tId = btn.getAttribute("data-trait");
        if (type === "attributes") {
          const container = currentCharacter.getContainerAttribute(cId);
          const item = container?.containerTraits?.attributes?.find(a => a.id === tId);
          if (item && (item.level || 1) <= 1) {
            // Contained attribute rank cannot be reduced below 1; user must delete manually via ✕ button
            return;
          }
        }
        currentCharacter.updateContainerTraitLevel(cId, type, tId, -1);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-trait-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const type = btn.getAttribute("data-type");
        const tId = btn.getAttribute("data-trait");
        currentCharacter.updateContainerTraitLevel(cId, type, tId, 1);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Contained Sub-Trait Deletion
    container.querySelectorAll(".btn-cont-trait-delete").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const type = btn.getAttribute("data-type");
        const tId = btn.getAttribute("data-trait");
        currentCharacter.removeContainerTrait(cId, type, tId);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Standard Attribute Level Steppers & Delete
    container.querySelectorAll(".btn-attr-minus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.attributes.find(a => a.id === id);
        if (item) {
          if ((item.level || 1) <= 1) {
            // Attribute rank cannot be reduced below 1; user must delete manually via ✕ button
            return;
          }
          currentCharacter.updateAttributeLevel(id, item.level - 1);
          renderBuilderAttributes();
          renderBuilderWeapons();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-attr-plus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.attributes.find(a => a.id === id);
        if (item) {
          currentCharacter.updateAttributeLevel(id, item.level + 1);
          renderBuilderAttributes();
          renderBuilderWeapons();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-attr-add-another").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.attributes.find(a => a.id === id);
        if (item) {
          const def = BESM4E_RULES.getAttributeDef(item.attributeId || item.id);
          if (def) {
            currentCharacter.addAttribute(def, 1);
            renderBuilderAttributes();
            renderBuilderWeapons();
            renderDerivedStats();
            renderPointBreakdown();
            saveCurrentCharacter(true);
            showToast(`Added another "${def.name}"`);
          }
        }
      });
    });

    container.querySelectorAll(".btn-attr-delete").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.removeAttribute(id);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Attribute Enhancements & Limiters Modifiers Wiring
    container.querySelectorAll(".btn-attr-add-enh").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.attr-enh-select[data-id="${id}"]`) : null;
        const rankInp = panel ? panel.querySelector(`.attr-enh-rank[data-id="${id}"]`) : null;
        const descInp = panel ? panel.querySelector(`.attr-enh-desc-input[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose an enhancement from the dropdown first.");
          return;
        }
        const rank = parseInt(rankInp?.value, 10) || 1;
        const desc = descInp ? descInp.value.trim() : "";
        currentCharacter.addAttributeEnhancement(id, sel.value, rank, desc);
        if (descInp) descInp.value = "";
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-add-lim").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.attr-lim-select[data-id="${id}"]`) : null;
        const rankInp = panel ? panel.querySelector(`.attr-lim-rank[data-id="${id}"]`) : null;
        const descInp = panel ? panel.querySelector(`.attr-lim-desc-input[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose a limiter from the dropdown first.");
          return;
        }
        const rank = parseInt(rankInp?.value, 10) || 1;
        const desc = descInp ? descInp.value.trim() : "";
        currentCharacter.addAttributeLimiter(id, sel.value, rank, desc);
        if (descInp) descInp.value = "";
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-del-enh").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.removeAttributeEnhancement(id, enh);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-del-lim").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.removeAttributeLimiter(id, lim);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Attribute Trait Info Buttons & Dropdown Handlers
    container.querySelectorAll(".btn-attr-enh-info").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.attr-enh-select[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose an enhancement from the dropdown first to view its description.");
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "enhancement", sel.value) : (BESM4E_RULES.getGeneralEnhancementDef(sel.value) || BESM4E_RULES.getWeaponEnhancementDef(sel.value));
        if (def) {
          const isUnique = def.id === "unique_enhancement";
          const editContext = isUnique ? {
            getValue: () => {
              const descInp = panel ? panel.querySelector(`.attr-enh-desc-input[data-id="${id}"]`) : null;
              return descInp ? descInp.value : "";
            },
            onChange: (val) => {
              const descInp = panel ? panel.querySelector(`.attr-enh-desc-input[data-id="${id}"]`) : null;
              if (descInp) descInp.value = val;
            }
          } : null;
          showTraitInfoModal(def, "Enhancement", editContext);
        }
      });
    });

    container.querySelectorAll(".btn-attr-lim-info").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.attr-lim-select[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose a limiter from the dropdown first to view its description.");
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "limiter", sel.value) : (BESM4E_RULES.getGeneralLimiterDef(sel.value) || BESM4E_RULES.getWeaponLimiterDef(sel.value));
        if (def) {
          const isUnique = def.id === "unique_limiter";
          const editContext = isUnique ? {
            getValue: () => {
              const descInp = panel ? panel.querySelector(`.attr-lim-desc-input[data-id="${id}"]`) : null;
              return descInp ? descInp.value : "";
            },
            onChange: (val) => {
              const descInp = panel ? panel.querySelector(`.attr-lim-desc-input[data-id="${id}"]`) : null;
              if (descInp) descInp.value = val;
            }
          } : null;
          showTraitInfoModal(def, "Limiter", editContext);
        }
      });
    });

    // Dropdown change listeners to display inline description & editable field for unique modifiers
    container.querySelectorAll(".attr-enh-select").forEach(sel => {
      sel.addEventListener("change", () => {
        const id = sel.getAttribute("data-id");
        const panel = sel.closest(".attribute-modifiers-panel");
        const rankInp = panel ? panel.querySelector(`.attr-enh-rank[data-id="${id}"]`) : null;
        const descBox = document.getElementById(`attr-desc-${id}`);
        if (!sel.value) {
          if (rankInp) rankInp.max = "5";
          if (descBox) {
            descBox.classList.remove("active");
            descBox.innerHTML = "";
          }
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "enhancement", sel.value) : (BESM4E_RULES.getGeneralEnhancementDef(sel.value) || BESM4E_RULES.getWeaponEnhancementDef(sel.value));
        const maxRank = (def && def.maxRank) || 5;
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (!descBox) return;
        if (sel.value === "unique_enhancement") {
          descBox.classList.add("active");
          descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">✨ ${escapeHtml(def ? def.name : "Unique Enhancement")} (+${(def && def.costPerRank) || 1} CP/rk, Max Rk ${maxRank}):</strong> <input type="text" class="form-control attr-enh-desc-input" data-id="${escapeHtml(id)}" placeholder="Describe unique enhancement (e.g. Silver Touch)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
          const inp = descBox.querySelector(".attr-enh-desc-input");
          if (inp) {
            inp.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const addBtn = panel ? panel.querySelector(`.btn-attr-add-enh[data-id="${id}"]`) : null;
                if (addBtn) addBtn.click();
              }
            });
            inp.focus();
          }
        } else if (def && def.description) {
          descBox.classList.add("active");
          descBox.innerHTML = `<strong>✨ ${escapeHtml(def.name)} (+${def.costPerRank || 1} CP/rk, Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        }
      });
    });

    container.querySelectorAll(".attr-lim-select").forEach(sel => {
      sel.addEventListener("change", () => {
        const id = sel.getAttribute("data-id");
        const panel = sel.closest(".attribute-modifiers-panel");
        const rankInp = panel ? panel.querySelector(`.attr-lim-rank[data-id="${id}"]`) : null;
        const descBox = document.getElementById(`attr-desc-${id}`);
        if (!sel.value) {
          if (rankInp) rankInp.max = "5";
          if (descBox) {
            descBox.classList.remove("active");
            descBox.innerHTML = "";
          }
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "limiter", sel.value) : (BESM4E_RULES.getGeneralLimiterDef(sel.value) || BESM4E_RULES.getWeaponLimiterDef(sel.value));
        const maxRank = (def && def.maxRank) || 5;
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (!descBox) return;
        if (sel.value === "unique_limiter") {
          descBox.classList.add("active");
          descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">⚠️ ${escapeHtml(def ? def.name : "Unique Limiter")} (-${(def && def.refundPerRank) || 1} CP/rk, Max Rk ${maxRank}):</strong> <input type="text" class="form-control attr-lim-desc-input" data-id="${escapeHtml(id)}" placeholder="Describe unique limiter (e.g. Only usable at night)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
          const inp = descBox.querySelector(".attr-lim-desc-input");
          if (inp) {
            inp.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const addBtn = panel ? panel.querySelector(`.btn-attr-add-lim[data-id="${id}"]`) : null;
                if (addBtn) addBtn.click();
              }
            });
            inp.focus();
          }
        } else if (def && def.description) {
          descBox.classList.add("active");
          descBox.innerHTML = `<strong>⚠️ ${escapeHtml(def.name)} (-${def.refundPerRank || 1} CP/rk, Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        }
      });
    });

    // Inline Unique Modifier Description Inputs for Attributes
    container.querySelectorAll(".input-attr-enh-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const enh = inp.getAttribute("data-enh");
        currentCharacter.updateAttributeEnhancementDescription(id, enh, e.target.value.trim());
        saveCurrentCharacter(true);
        renderBuilderWeapons();
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".input-attr-lim-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const lim = inp.getAttribute("data-lim");
        currentCharacter.updateAttributeLimiterDescription(id, lim, e.target.value.trim());
        saveCurrentCharacter(true);
        renderBuilderWeapons();
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Assigned modifier pill clicks for Attributes
    container.querySelectorAll(".btn-trait-pill-info").forEach(pill => {
      pill.addEventListener("click", (e) => {
        if (e.target.closest(".modifier-pill-del")) return;
        const attrId = pill.getAttribute("data-attr-id");
        const modId = pill.getAttribute("data-mod-id");
        const modType = pill.getAttribute("data-type");
        const baseAttrId = (attrId || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, modType?.toLowerCase(), modId) : (BESM4E_RULES.getGeneralEnhancementDef(modId) || BESM4E_RULES.getWeaponEnhancementDef(modId) || BESM4E_RULES.getGeneralLimiterDef(modId) || BESM4E_RULES.getWeaponLimiterDef(modId));
        if (def) {
          const isUniqueLim = def.id === "unique_limiter";
          const isUniqueEnh = def.id === "unique_enhancement";
          if (isUniqueLim || isUniqueEnh) {
            const pillWrap = pill.closest(".modifier-pill");
            const inlineInp = pillWrap ? pillWrap.querySelector(isUniqueLim ? ".input-attr-lim-desc" : ".input-attr-enh-desc") : null;
            const descBox = document.getElementById(`attr-desc-${attrId}`);
            if (descBox) {
              descBox.classList.add("active");
              const curVal = inlineInp ? inlineInp.value : "";
              if (isUniqueLim) {
                descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">⚠️ ${escapeHtml(def.name)} (-${def.refundPerRank || 1} CP/rk):</strong> <input type="text" class="form-control attr-lim-desc-input" data-id="${escapeHtml(attrId)}" value="${escapeHtml(curVal)}" placeholder="Describe unique limiter (e.g. Only usable at night)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
                const boxInp = descBox.querySelector(".attr-lim-desc-input");
                if (boxInp) {
                  boxInp.addEventListener("input", (ev) => {
                    if (inlineInp) inlineInp.value = ev.target.value;
                  });
                  boxInp.addEventListener("change", (ev) => {
                    const val = ev.target.value.trim();
                    if (inlineInp) inlineInp.value = val;
                    currentCharacter.updateAttributeLimiterDescription(attrId, modId, val);
                    saveCurrentCharacter(true);
                    renderBuilderWeapons();
                    renderPrintSheet();
                    renderPlayMode();
                  });
                }
              } else {
                descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">✨ ${escapeHtml(def.name)} (+${def.costPerRank || 1} CP/rk):</strong> <input type="text" class="form-control attr-enh-desc-input" data-id="${escapeHtml(attrId)}" value="${escapeHtml(curVal)}" placeholder="Describe unique enhancement (e.g. Silver Touch)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
                const boxInp = descBox.querySelector(".attr-enh-desc-input");
                if (boxInp) {
                  boxInp.addEventListener("input", (ev) => {
                    if (inlineInp) inlineInp.value = ev.target.value;
                  });
                  boxInp.addEventListener("change", (ev) => {
                    const val = ev.target.value.trim();
                    if (inlineInp) inlineInp.value = val;
                    currentCharacter.updateAttributeEnhancementDescription(attrId, modId, val);
                    saveCurrentCharacter(true);
                    renderBuilderWeapons();
                    renderPrintSheet();
                    renderPlayMode();
                  });
                }
              }
            }
            const editContext = {
              getValue: () => inlineInp ? inlineInp.value : "",
              onChange: (val, shouldCommit) => {
                if (inlineInp) inlineInp.value = val;
                const boxInp = descBox ? descBox.querySelector(isUniqueLim ? ".attr-lim-desc-input" : ".attr-enh-desc-input") : null;
                if (boxInp) boxInp.value = val;
                if (shouldCommit) {
                  if (isUniqueLim) {
                    currentCharacter.updateAttributeLimiterDescription(attrId, modId, val);
                  } else {
                    currentCharacter.updateAttributeEnhancementDescription(attrId, modId, val);
                  }
                  saveCurrentCharacter(true);
                  renderBuilderWeapons();
                  renderPrintSheet();
                  renderPlayMode();
                }
              }
            };
            showTraitInfoModal(def, modType, editContext);
          } else {
            showTraitInfoModal(def, modType);
          }
        }
      });
    });

    // Rank Stepper buttons for Add Enhancement & Limiter Fields
    container.querySelectorAll(".btn-attr-enh-rank-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.attr-enh-rank[data-id="${id}"]`) : null;
        if (inp) {
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.max(1, cur - 1);
        }
      });
    });

    container.querySelectorAll(".btn-attr-enh-rank-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.attr-enh-rank[data-id="${id}"]`) : null;
        if (inp) {
          const maxR = parseInt(inp.max, 10) || 5;
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.min(maxR, cur + 1);
        }
      });
    });

    container.querySelectorAll(".btn-attr-lim-rank-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.attr-lim-rank[data-id="${id}"]`) : null;
        if (inp) {
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.max(1, cur - 1);
        }
      });
    });

    container.querySelectorAll(".btn-attr-lim-rank-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.attr-lim-rank[data-id="${id}"]`) : null;
        if (inp) {
          const maxR = parseInt(inp.max, 10) || 5;
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.min(maxR, cur + 1);
        }
      });
    });

    // Direct typing in Rank Inputs for Add Enhancement & Limiter Fields
    container.querySelectorAll(".attr-enh-rank, .attr-lim-rank, .cont-attr-enh-rank, .cont-attr-lim-rank").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const maxR = parseInt(inp.max, 10) || 5;
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxR) val = maxR;
        e.target.value = val;
      });
    });

    // Assigned Modifier Pills Steppers
    container.querySelectorAll(".btn-attr-enh-pill-minus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.updateAttributeEnhancementRank(id, enh, -1, true);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-enh-pill-plus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.updateAttributeEnhancementRank(id, enh, 1, true);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-attr-enh-pill-rank").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const enh = inp.getAttribute("data-enh");
        const maxR = parseInt(inp.max, 10) || 5;
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxR) val = maxR;
        currentCharacter.updateAttributeEnhancementRank(id, enh, val, false);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-lim-pill-minus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.updateAttributeLimiterRank(id, lim, -1, true);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-attr-lim-pill-plus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.updateAttributeLimiterRank(id, lim, 1, true);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-attr-lim-pill-rank").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const lim = inp.getAttribute("data-lim");
        const maxR = parseInt(inp.max, 10) || 5;
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxR) val = maxR;
        currentCharacter.updateAttributeLimiterRank(id, lim, val, false);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Container Attribute Modifiers Wiring
    container.querySelectorAll(".btn-cont-attr-add-enh").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.cont-attr-enh-select[data-id="${id}"]`) : null;
        const rankInp = panel ? panel.querySelector(`.cont-attr-enh-rank[data-id="${id}"]`) : null;
        const descInp = panel ? panel.querySelector(`.cont-attr-enh-desc-input[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose an enhancement from the dropdown first.");
          return;
        }
        const rank = parseInt(rankInp?.value, 10) || 1;
        const desc = descInp ? descInp.value.trim() : "";
        currentCharacter.addContainerTraitEnhancement(cId, "attributes", id, sel.value, rank, desc);
        if (descInp) descInp.value = "";
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-add-lim").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.cont-attr-lim-select[data-id="${id}"]`) : null;
        const rankInp = panel ? panel.querySelector(`.cont-attr-lim-rank[data-id="${id}"]`) : null;
        const descInp = panel ? panel.querySelector(`.cont-attr-lim-desc-input[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose a limiter from the dropdown first.");
          return;
        }
        const rank = parseInt(rankInp?.value, 10) || 1;
        const desc = descInp ? descInp.value.trim() : "";
        currentCharacter.addContainerTraitLimiter(cId, "attributes", id, sel.value, rank, desc);
        if (descInp) descInp.value = "";
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-del-enh").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.removeContainerTraitEnhancement(cId, "attributes", id, enh);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-del-lim").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.removeContainerTraitLimiter(cId, "attributes", id, lim);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-enh-pill-minus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.updateContainerTraitEnhancementRank(cId, "attributes", id, enh, -1, true);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-enh-pill-plus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const enh = btn.getAttribute("data-enh");
        currentCharacter.updateContainerTraitEnhancementRank(cId, "attributes", id, enh, 1, true);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-cont-attr-enh-pill-rank").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const enh = inp.getAttribute("data-enh");
        const maxR = parseInt(inp.max, 10) || 5;
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxR) val = maxR;
        currentCharacter.updateContainerTraitEnhancementRank(cId, "attributes", id, enh, val, false);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-lim-pill-minus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.updateContainerTraitLimiterRank(cId, "attributes", id, lim, -1, true);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-cont-attr-lim-pill-plus").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        const lim = btn.getAttribute("data-lim");
        currentCharacter.updateContainerTraitLimiterRank(cId, "attributes", id, lim, 1, true);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-cont-attr-lim-pill-rank").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const lim = inp.getAttribute("data-lim");
        const maxR = parseInt(inp.max, 10) || 5;
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxR) val = maxR;
        currentCharacter.updateContainerTraitLimiterRank(cId, "attributes", id, lim, val, false);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Container Attribute Steppers for Add Enhancement & Limiter Fields
    container.querySelectorAll(".btn-cont-attr-enh-rank-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.cont-attr-enh-rank[data-id="${id}"]`) : null;
        if (inp) {
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.max(1, cur - 1);
        }
      });
    });

    container.querySelectorAll(".btn-cont-attr-enh-rank-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.cont-attr-enh-rank[data-id="${id}"]`) : null;
        if (inp) {
          const maxR = parseInt(inp.max, 10) || 5;
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.min(maxR, cur + 1);
        }
      });
    });

    container.querySelectorAll(".btn-cont-attr-lim-rank-minus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.cont-attr-lim-rank[data-id="${id}"]`) : null;
        if (inp) {
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.max(1, cur - 1);
        }
      });
    });

    container.querySelectorAll(".btn-cont-attr-lim-rank-plus").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const inp = panel ? panel.querySelector(`.cont-attr-lim-rank[data-id="${id}"]`) : null;
        if (inp) {
          const maxR = parseInt(inp.max, 10) || 5;
          const cur = parseInt(inp.value, 10) || 1;
          inp.value = Math.min(maxR, cur + 1);
        }
      });
    });

    // Container Attribute Modifiers Info & Change
    container.querySelectorAll(".btn-cont-attr-enh-info").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.cont-attr-enh-select[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose an enhancement from the dropdown first to view its description.");
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "enhancement", sel.value) : (BESM4E_RULES.getGeneralEnhancementDef(sel.value) || BESM4E_RULES.getWeaponEnhancementDef(sel.value));
        if (def) {
          const isUnique = def.id === "unique_enhancement";
          const editContext = isUnique ? {
            getValue: () => {
              const descInp = panel ? panel.querySelector(`.cont-attr-enh-desc-input[data-id="${id}"]`) : null;
              return descInp ? descInp.value : "";
            },
            onChange: (val) => {
              const descInp = panel ? panel.querySelector(`.cont-attr-enh-desc-input[data-id="${id}"]`) : null;
              if (descInp) descInp.value = val;
            }
          } : null;
          showTraitInfoModal(def, "Enhancement", editContext);
        }
      });
    });

    container.querySelectorAll(".btn-cont-attr-lim-info").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const panel = btn.closest(".attribute-modifiers-panel");
        const sel = panel ? panel.querySelector(`.cont-attr-lim-select[data-id="${id}"]`) : null;
        if (!sel || !sel.value) {
          showToast("Please choose a limiter from the dropdown first to view its description.");
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "limiter", sel.value) : (BESM4E_RULES.getGeneralLimiterDef(sel.value) || BESM4E_RULES.getWeaponLimiterDef(sel.value));
        if (def) {
          const isUnique = def.id === "unique_limiter";
          const editContext = isUnique ? {
            getValue: () => {
              const descInp = panel ? panel.querySelector(`.cont-attr-lim-desc-input[data-id="${id}"]`) : null;
              return descInp ? descInp.value : "";
            },
            onChange: (val) => {
              const descInp = panel ? panel.querySelector(`.cont-attr-lim-desc-input[data-id="${id}"]`) : null;
              if (descInp) descInp.value = val;
            }
          } : null;
          showTraitInfoModal(def, "Limiter", editContext);
        }
      });
    });

    container.querySelectorAll(".cont-attr-enh-select").forEach(sel => {
      sel.addEventListener("change", () => {
        const cId = sel.getAttribute("data-container");
        const id = sel.getAttribute("data-id");
        const panel = sel.closest(".attribute-modifiers-panel");
        const rankInp = panel ? panel.querySelector(`.cont-attr-enh-rank[data-id="${id}"]`) : null;
        const descBox = document.getElementById(`cont-attr-desc-${cId}-${id}`);
        if (!sel.value) {
          if (rankInp) rankInp.max = "5";
          if (descBox) {
            descBox.classList.remove("active");
            descBox.innerHTML = "";
          }
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "enhancement", sel.value) : (BESM4E_RULES.getGeneralEnhancementDef(sel.value) || BESM4E_RULES.getWeaponEnhancementDef(sel.value));
        const maxRank = (def && def.maxRank) || 5;
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (!descBox) return;
        if (sel.value === "unique_enhancement") {
          descBox.classList.add("active");
          descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">✨ ${escapeHtml(def ? def.name : "Unique Enhancement")} (+${(def && def.costPerRank) || 1} CP/rk, Max Rk ${maxRank}):</strong> <input type="text" class="form-control cont-attr-enh-desc-input" data-container="${escapeHtml(cId)}" data-id="${escapeHtml(id)}" placeholder="Describe unique enhancement (e.g. Silver Touch)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
          const inp = descBox.querySelector(".cont-attr-enh-desc-input");
          if (inp) {
            inp.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const addBtn = panel ? panel.querySelector(`.btn-cont-attr-add-enh[data-id="${id}"]`) : null;
                if (addBtn) addBtn.click();
              }
            });
            inp.focus();
          }
        } else if (def && def.description) {
          descBox.classList.add("active");
          descBox.innerHTML = `<strong>✨ ${escapeHtml(def.name)} (+${def.costPerRank || 1} CP/rk, Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        }
      });
    });

    container.querySelectorAll(".cont-attr-lim-select").forEach(sel => {
      sel.addEventListener("change", () => {
        const cId = sel.getAttribute("data-container");
        const id = sel.getAttribute("data-id");
        const panel = sel.closest(".attribute-modifiers-panel");
        const rankInp = panel ? panel.querySelector(`.cont-attr-lim-rank[data-id="${id}"]`) : null;
        const descBox = document.getElementById(`cont-attr-desc-${cId}-${id}`);
        if (!sel.value) {
          if (rankInp) rankInp.max = "5";
          if (descBox) {
            descBox.classList.remove("active");
            descBox.innerHTML = "";
          }
          return;
        }
        const baseAttrId = id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, "limiter", sel.value) : (BESM4E_RULES.getGeneralLimiterDef(sel.value) || BESM4E_RULES.getWeaponLimiterDef(sel.value));
        const maxRank = (def && def.maxRank) || 5;
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (!descBox) return;
        if (sel.value === "unique_limiter") {
          descBox.classList.add("active");
          descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">⚠️ ${escapeHtml(def ? def.name : "Unique Limiter")} (-${(def && def.refundPerRank) || 1} CP/rk, Max Rk ${maxRank}):</strong> <input type="text" class="form-control cont-attr-lim-desc-input" data-container="${escapeHtml(cId)}" data-id="${escapeHtml(id)}" placeholder="Describe unique limiter (e.g. Only usable at night)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
          const inp = descBox.querySelector(".cont-attr-lim-desc-input");
          if (inp) {
            inp.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const addBtn = panel ? panel.querySelector(`.btn-cont-attr-add-lim[data-id="${id}"]`) : null;
                if (addBtn) addBtn.click();
              }
            });
            inp.focus();
          }
        } else if (def && def.description) {
          descBox.classList.add("active");
          descBox.innerHTML = `<strong>⚠️ ${escapeHtml(def.name)} (-${def.refundPerRank || 1} CP/rk, Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        }
      });
    });

    // Inline Unique Modifier Description Inputs for Contained Attributes
    container.querySelectorAll(".input-cont-attr-enh-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const enh = inp.getAttribute("data-enh");
        currentCharacter.updateContainerTraitEnhancementDescription(cId, "attributes", id, enh, e.target.value.trim());
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".input-cont-attr-lim-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const lim = inp.getAttribute("data-lim");
        currentCharacter.updateContainerTraitLimiterDescription(cId, "attributes", id, lim, e.target.value.trim());
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".btn-cont-trait-pill-info").forEach(pill => {
      pill.addEventListener("click", (e) => {
        if (e.target.closest(".modifier-pill-del")) return;
        const cId = pill.getAttribute("data-container");
        const attrId = pill.getAttribute("data-attr-id");
        const modId = pill.getAttribute("data-mod-id");
        const modType = pill.getAttribute("data-type");
        const baseAttrId = (attrId || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = BESM4E_RULES.getModifierDef ? BESM4E_RULES.getModifierDef(baseAttrId, modType?.toLowerCase(), modId) : (BESM4E_RULES.getGeneralEnhancementDef(modId) || BESM4E_RULES.getWeaponEnhancementDef(modId) || BESM4E_RULES.getGeneralLimiterDef(modId) || BESM4E_RULES.getWeaponLimiterDef(modId));
        if (def) {
          const isUniqueLim = def.id === "unique_limiter";
          const isUniqueEnh = def.id === "unique_enhancement";
          if (isUniqueLim || isUniqueEnh) {
            const pillWrap = pill.closest(".modifier-pill");
            const inlineInp = pillWrap ? pillWrap.querySelector(isUniqueLim ? ".input-cont-attr-lim-desc" : ".input-cont-attr-enh-desc") : null;
            const descBox = document.getElementById(`cont-attr-desc-${cId}-${attrId}`);
            if (descBox) {
              descBox.classList.add("active");
              const curVal = inlineInp ? inlineInp.value : "";
              if (isUniqueLim) {
                descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">⚠️ ${escapeHtml(def.name)} (-${def.refundPerRank || 1} CP/rk):</strong> <input type="text" class="form-control cont-attr-lim-desc-input" data-container="${escapeHtml(cId)}" data-id="${escapeHtml(attrId)}" value="${escapeHtml(curVal)}" placeholder="Describe unique limiter (e.g. Only usable at night)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
                const boxInp = descBox.querySelector(".cont-attr-lim-desc-input");
                if (boxInp) {
                  boxInp.addEventListener("input", (ev) => {
                    if (inlineInp) inlineInp.value = ev.target.value;
                  });
                  boxInp.addEventListener("change", (ev) => {
                    const val = ev.target.value.trim();
                    if (inlineInp) inlineInp.value = val;
                    currentCharacter.updateContainerTraitLimiterDescription(cId, "attributes", attrId, modId, val);
                    saveCurrentCharacter(true);
                    renderPrintSheet();
                    renderPlayMode();
                  });
                }
              } else {
                descBox.innerHTML = `<div style="display: flex; align-items: center; gap: 0.5rem; width: 100%;"><strong style="white-space: nowrap; flex-shrink: 0;">✨ ${escapeHtml(def.name)} (+${def.costPerRank || 1} CP/rk):</strong> <input type="text" class="form-control cont-attr-enh-desc-input" data-container="${escapeHtml(cId)}" data-id="${escapeHtml(attrId)}" value="${escapeHtml(curVal)}" placeholder="Describe unique enhancement (e.g. Silver Touch)..." style="flex: 1 1 auto; width: 100%; max-width: none; font-size: 12pt; padding: 0.25rem 0.5rem; margin: 0;"></div>`;
                const boxInp = descBox.querySelector(".cont-attr-enh-desc-input");
                if (boxInp) {
                  boxInp.addEventListener("input", (ev) => {
                    if (inlineInp) inlineInp.value = ev.target.value;
                  });
                  boxInp.addEventListener("change", (ev) => {
                    const val = ev.target.value.trim();
                    if (inlineInp) inlineInp.value = val;
                    currentCharacter.updateContainerTraitEnhancementDescription(cId, "attributes", attrId, modId, val);
                    saveCurrentCharacter(true);
                    renderPrintSheet();
                    renderPlayMode();
                  });
                }
              }
            }
            const editContext = {
              getValue: () => inlineInp ? inlineInp.value : "",
              onChange: (val, shouldCommit) => {
                if (inlineInp) inlineInp.value = val;
                const boxInp = descBox ? descBox.querySelector(isUniqueLim ? ".cont-attr-lim-desc-input" : ".cont-attr-enh-desc-input") : null;
                if (boxInp) boxInp.value = val;
                if (shouldCommit) {
                  if (isUniqueLim) {
                    currentCharacter.updateContainerTraitLimiterDescription(cId, "attributes", attrId, modId, val);
                  } else {
                    currentCharacter.updateContainerTraitEnhancementDescription(cId, "attributes", attrId, modId, val);
                  }
                  saveCurrentCharacter(true);
                  renderPrintSheet();
                  renderPlayMode();
                }
              }
            };
            showTraitInfoModal(def, modType, editContext);
          } else {
            showTraitInfoModal(def, modType);
          }
        }
      });
    });

    // Combo stepper direct typing inputs for attributes & containers
    container.querySelectorAll(".input-attr-level").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        currentCharacter.updateAttributeLevel(id, val);
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-cont-stat").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const stat = inp.getAttribute("data-stat");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 0) val = 0;
        currentCharacter.setContainerStat(id, stat, val);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".input-cont-trait-level").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const type = inp.getAttribute("data-type");
        const tId = inp.getAttribute("data-trait");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        currentCharacter.updateContainerTraitLevel(cId, type, tId, val);
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Sub-trait selects for character attributes
    container.querySelectorAll(".attr-subtrait-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const id = sel.getAttribute("data-id");
        currentCharacter.updateAttributeSubTrait(id, e.target.value);
        renderBuilderAttributes();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Sub-trait selects for contained attributes
    container.querySelectorAll(".cont-attr-subtrait-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const cId = sel.getAttribute("data-container");
        const id = sel.getAttribute("data-id");
        currentCharacter.updateContainerTraitSubTrait(cId, id, e.target.value);
        renderBuilderAttributes();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Detail inputs for contained defects
    container.querySelectorAll(".cont-defect-desc-input, .cont-defect-detail-input").forEach(inp => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const val = e.target.value.trim();
        if (inp.getAttribute("data-has-detail") === "1") {
          currentCharacter.updateContainerTraitDetail(cId, "defects", id, val);
        } else {
          currentCharacter.updateContainerTraitDescription(cId, "defects", id, val);
        }
        inp.value = val;
        renderBuilderAttributes();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Specialization for contained skills
    container.querySelectorAll(".cont-skill-spec-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const cId = sel.getAttribute("data-container");
        const id = sel.getAttribute("data-id");
        currentCharacter.updateContainerSkillSpecialization(cId, id, e.target.value);
        renderBuilderAttributes();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".cont-skill-spec-input").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        if (e.target.value.trim()) {
          currentCharacter.updateContainerSkillSpecialization(cId, id, e.target.value.trim());
          renderBuilderAttributes();
          saveCurrentCharacter(true);
          renderPrintSheet();
          renderPlayMode();
        }
      });
    });

    // Consolidated description & detail inputs for character attributes (.attr-desc-input / .attr-detail-input)
    container.querySelectorAll(".attr-desc-input, .attr-detail-input").forEach(inp => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const val = e.target.value.trim();
        if (inp.getAttribute("data-has-detail") === "1") {
          currentCharacter.updateAttributeDetail(id, val);
        }
        currentCharacter.updateAttributeDescription(id, val);
        inp.value = val;
        renderBuilderAttributes();
        renderBuilderWeapons();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Description inputs for container attributes
    container.querySelectorAll(".container-desc-input").forEach(inp => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const val = e.target.value.trim();
        currentCharacter.updateAttributeDescription(id, val);
        inp.value = val;
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Consolidated description & detail inputs for contained attributes (.cont-attr-desc-input / .cont-attr-detail-input)
    container.querySelectorAll(".cont-attr-desc-input, .cont-attr-detail-input").forEach(inp => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const cId = inp.getAttribute("data-container");
        const id = inp.getAttribute("data-id");
        const val = e.target.value.trim();
        if (inp.getAttribute("data-has-detail") === "1") {
          currentCharacter.updateContainerTraitDetail(cId, "attributes", id, val);
        }
        currentCharacter.updateContainerTraitDescription(cId, "attributes", id, val);
        inp.value = val;
        renderBuilderAttributes();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    // Roll Buttons Wiring in Attributes (Top-level & Contained)
    container.querySelectorAll(".btn-attr-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("attribute", id));
      });
    });

    container.querySelectorAll(".btn-weapon-roll:not(.btn-cont-weapon-roll):not(.btn-cont-attr-weapon-roll)").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("weapon", id));
      });
    });

    container.querySelectorAll(".btn-cont-attr-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("attribute", id, { containerId: cId }));
      });
    });

    container.querySelectorAll(".btn-cont-weapon-roll, .btn-cont-attr-weapon-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("weapon", id, { containerId: cId }));
      });
    });

    container.querySelectorAll(".btn-cont-sg-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("skill_group", id, { containerId: cId }));
      });
    });

    container.querySelectorAll(".btn-cont-sk-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const cId = btn.getAttribute("data-container");
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("skill", id, { containerId: cId }));
      });
    });
  }

  // ========================================================================
  // Skill Groups & Individual Skills List Rendering & Interactions (BESM 4E p. 120-122)
  // ========================================================================
  function renderBuilderSkillGroups() {
    const container = document.getElementById("builder-skills-list");
    container.innerHTML = "";

    const hasGroups = currentCharacter.skillGroups && currentCharacter.skillGroups.length > 0;
    const hasIndivSkills = currentCharacter.skills && currentCharacter.skills.length > 0;

    if (!hasGroups && !hasIndivSkills) {
      container.innerHTML = `
        <div class="empty-state">
          No skills trained yet. Click "+ Add Skill / Group" to add Skill Groups (1-3 CP) or individual constituent skills (1 CP/lvl).
        </div>
      `;
      return;
    }

    // Render Skill Groups
    if (hasGroups) {
      const groupHeader = document.createElement("div");
      groupHeader.className = "container-traits-category-title";
      groupHeader.style.margin = "0.5rem 0 0.25rem 0";
      groupHeader.innerHTML = `🎯 Trained Skill Groups (${currentCharacter.getPointBreakdown().skillGroupsTotal} CP)`;
      container.appendChild(groupHeader);

      const sortedSkillGroups = currentCharacter.getSortedSkillGroups ? currentCharacter.getSortedSkillGroups() : sortTraitsList(currentCharacter.skillGroups);
      sortedSkillGroups.forEach(sg => {
        const totalCost = sg.level * sg.costPerLevel;
        const tierBadge = sg.tier ? sg.tier.toUpperCase() : "SKILL";
        const def = BESM4E_RULES.getSkillGroupDef(sg.id);
        const desc = sg.description || (def ? def.description : "");
        const constituentSkills = BESM4E_RULES.getConstituentSkills(sg.id);
        
        const skillsPills = constituentSkills.map(s => 
          `<span class="skill-tag-pill" title="${escapeHtml(s.description)} (${s.specializations.join(', ')})"><strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span><button type="button" class="btn-trait-help-popover btn-trait-popover-pill" data-trait-type="skill" data-trait-id="${s.id}" title="View rules for ${escapeHtml(s.name)}">?</button></span>`
        ).join("");

        const row = document.createElement("div");
        row.className = "item-row";
        row.style.flexDirection = "column";
        row.style.alignItems = "stretch";
        row.style.gap = "0.35rem";
        row.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <div class="item-name">
              <strong>${escapeHtml(sg.name)} Group</strong>
              <button type="button" class="btn-trait-help-popover" data-trait-type="skill_group" data-trait-id="${sg.id}" title="View rules description for ${escapeHtml(sg.name)} Group">?</button>
              <span class="tag-pill">${tierBadge} (${sg.costPerLevel} CP/lvl)</span>
              <span class="rank-badge">Level ${sg.level} (+${sg.level} roll bonus) [${totalCost} CP]</span>
            </div>
            <div class="item-controls">
              <button type="button" class="btn btn-secondary btn-sm btn-sg-roll" data-id="${sg.id}" title="Roll ${escapeHtml(sg.name)} Skill Group Check">🎲 Roll</button>
              <div class="combo-stepper combo-stepper-sm" title="Adjust Skill Group level">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-sg-minus" data-id="${sg.id}" title="Decrease level" aria-label="Decrease level">−</button>
                <input type="number" class="combo-stepper-input input-sg-level" data-id="${sg.id}" value="${sg.level}" min="1" max="6" style="width: 2.5rem;" title="Skill Group Level">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-sg-plus" data-id="${sg.id}" title="Increase level" aria-label="Increase level">+</button>
              </div>
              <button class="btn btn-danger btn-sm btn-sg-delete" data-id="${sg.id}">✕</button>
            </div>
          </div>
          ${desc ? `<div class="item-sub" style="margin-top: 0;">${escapeHtml(desc)}</div>` : ""}
          ${skillsPills ? `
            <div style="margin-top: 0.2rem;">
              <div style="font-size: 12pt; color: var(--text-dim); margin-bottom: 0.2rem; font-weight: 600; text-transform: uppercase;">Covered Constituent Skills (+${sg.level} Bonus to All):</div>
              <div class="skill-constituents-wrapper">${skillsPills}</div>
            </div>
          ` : ""}
        `;
        container.appendChild(row);
      });
    }

    // Render Individual Constituent Skills
    if (hasIndivSkills) {
      const indivHeader = document.createElement("div");
      indivHeader.className = "container-traits-category-title";
      indivHeader.style.margin = "0.75rem 0 0.25rem 0";
      indivHeader.innerHTML = `✨ Individual Skills (${currentCharacter.getPointBreakdown().skillsTotal || 0} CP)`;
      container.appendChild(indivHeader);

      const sortedSkills = currentCharacter.getSortedSkills ? currentCharacter.getSortedSkills() : sortTraitsList(currentCharacter.skills);
      sortedSkills.forEach(sk => {
        const totalCost = sk.level * (sk.costPerLevel || 1);
        const def = BESM4E_RULES.getSkillDef(sk.id);
        const desc = sk.customDesc || (def ? def.description : "");
        const spec = sk.specialization ? `<span class="tag-pill" style="color: var(--accent-primary);">${escapeHtml(sk.specialization)}</span>` : "";
        const grp = sk.groupName ? `<span class="tag-pill" style="opacity: 0.7;">${escapeHtml(sk.groupName)}</span>` : "";
        const hasSpecs = def && Array.isArray(def.specializations) && def.specializations.length > 0;

        let specBarHtml = "";
        if (hasSpecs) {
          specBarHtml = `
            <div class="trait-config-bar">
              <span class="trait-config-label">Specialization:</span>
              <select class="trait-subtrait-select skill-spec-select" data-id="${sk.id}">
                <option value="">None / General</option>
                ${def.specializations.map(sp => `<option value="${escapeHtml(sp)}" ${sp === sk.specialization ? "selected" : ""}>${escapeHtml(sp)}</option>`).join("")}
              </select>
              <input type="text" class="trait-detail-input skill-spec-input" data-id="${sk.id}" placeholder="Or custom specialization..." value="${escapeHtml(def.specializations.includes(sk.specialization) ? '' : (sk.specialization || ''))}">
            </div>
          `;
        }

        const row = document.createElement("div");
        row.className = "item-row";
        row.style.flexDirection = "column";
        row.style.alignItems = "stretch";
        row.style.gap = "0.35rem";
        row.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <div class="item-name">
              <strong>${escapeHtml(sk.name)}</strong>
              <button type="button" class="btn-trait-help-popover" data-trait-type="skill" data-trait-id="${sk.skillId || sk.id}" title="View rules description for ${escapeHtml(sk.name)}">?</button>
              ${spec}
              <span class="tag-pill">${escapeHtml(sk.stat || "Mind")}</span>
              ${grp}
              <span class="rank-badge">Level ${sk.level} (+${sk.level} roll bonus) [${totalCost} CP]</span>
            </div>
            <div class="item-controls">
              <button type="button" class="btn btn-secondary btn-sm btn-sk-roll" data-id="${sk.id}" title="Roll ${escapeHtml(sk.name)} Skill Check">🎲 Roll</button>
              <div class="combo-stepper combo-stepper-sm" title="Adjust Skill level">
                <button type="button" class="combo-stepper-btn combo-stepper-minus btn-sk-minus" data-id="${sk.id}" title="Decrease level" aria-label="Decrease level">−</button>
                <input type="number" class="combo-stepper-input input-sk-level" data-id="${sk.id}" value="${sk.level}" min="1" max="6" style="width: 2.5rem;" title="Skill Level">
                <button type="button" class="combo-stepper-btn combo-stepper-plus btn-sk-plus" data-id="${sk.id}" title="Increase level" aria-label="Increase level">+</button>
              </div>
              <button class="btn btn-danger btn-sm btn-sk-delete" data-id="${sk.id}">✕</button>
            </div>
          </div>
          ${specBarHtml}
          ${desc ? `<div class="item-sub" style="margin-top: 0;">${escapeHtml(desc)}</div>` : ""}
        `;
        container.appendChild(row);
      });
    }

    // Skill Group Steppers & Delete
    container.querySelectorAll(".btn-sg-minus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.skillGroups.find(s => s.id === id);
        if (item) {
          currentCharacter.updateSkillGroupLevel(id, item.level - 1);
          renderBuilderSkillGroups();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-sg-plus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.skillGroups.find(s => s.id === id);
        if (item) {
          currentCharacter.updateSkillGroupLevel(id, item.level + 1);
          renderBuilderSkillGroups();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-sg-delete").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.removeSkillGroup(id);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Combo stepper direct typing for skill groups
    container.querySelectorAll(".input-sg-level").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > 6) val = 6;
        currentCharacter.updateSkillGroupLevel(id, val);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Individual Skill Steppers & Delete
    container.querySelectorAll(".btn-sk-minus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.updateSkillLevel(id, -1);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-sk-plus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.updateSkillLevel(id, 1);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".btn-sk-delete").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.removeSkill(id);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
        if (document.getElementById("modal-add-skill")?.classList.contains("open")) {
          renderSkillCatalog();
        }
      });
    });

    // Combo stepper direct typing for individual skills
    container.querySelectorAll(".input-sk-level").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > 6) val = 6;
        currentCharacter.updateSkillLevel(id, val);
        renderBuilderSkillGroups();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
        if (document.getElementById("modal-add-skill")?.classList.contains("open")) {
          renderSkillCatalog();
        }
      });
    });

    // Specialization selects & custom inputs for individual skills
    container.querySelectorAll(".skill-spec-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const id = sel.getAttribute("data-id");
        currentCharacter.updateSkillSpecialization(id, e.target.value);
        renderBuilderSkillGroups();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".skill-spec-input").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        if (e.target.value.trim()) {
          currentCharacter.updateSkillSpecialization(id, e.target.value.trim());
          renderBuilderSkillGroups();
          saveCurrentCharacter(true);
          renderPrintSheet();
          renderPlayMode();
        }
      });
    });

    // Roll Buttons Wiring in Skill Groups & Individual Skills
    container.querySelectorAll(".btn-sg-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("skill_group", id));
      });
    });

    container.querySelectorAll(".btn-sk-roll").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("skill", id));
      });
    });
  }

  // ========================================================================
  // Defects List Rendering & Interactions (Table 14)
  // ========================================================================
  function renderBuilderDefects() {
    const container = document.getElementById("builder-defects-list");
    container.innerHTML = "";

    if (currentCharacter.defects.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          No defects taken. Defects provide bonus Character Points (Lesser -1/rk, Greater -2/rk, Serious -3/rk).
        </div>
      `;
      return;
    }

    const sortedDefects = currentCharacter.getSortedDefects ? currentCharacter.getSortedDefects() : sortTraitsList(currentCharacter.defects);
    sortedDefects.forEach(defect => {
      const def = BESM4E_RULES.getDefectDef(defect.defectId || defect.id);
      if (def && !defect.detail && defect.name && defect.name.includes("(") && defect.name.includes(")")) {
        const parenMatch = defect.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
        if (parenMatch) {
          const prefix = parenMatch[1].trim();
          const inner = parenMatch[2].trim();
          if (prefix.toLowerCase() === def.name.toLowerCase() && defect.name.toLowerCase() !== def.name.toLowerCase()) {
            defect.name = def.name;
            defect.detail = inner;
          } else if (def.id === "ism" && prefix.toLowerCase() === "ism" && defect.name.toLowerCase() !== def.name.toLowerCase()) {
            defect.name = def.name;
            defect.detail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
          }
        }
      }
      const cleanDefectName = stripRedundantTraitDesc(defect.name, defect.detail, defect.customDesc, "", def ? def.name : "");
      const refund = defect.rank * defect.refundPerRank;
      const hasDetail = def && !!def.detailLabel;
      const detailTitle = "";
      const detailPill = "";

      const defaultDefCatalogDesc = def ? (def.description || "") : "";
      const hasDefCustomDesc = defect.customDesc && defect.customDesc !== defaultDefCatalogDesc;
      const unifiedDefDescValue = defect.detail || (hasDefCustomDesc ? defect.customDesc : "");
      const unifiedDefPlaceholder = (hasDetail && def.detailPlaceholder)
        ? def.detailPlaceholder
        : (defaultDefCatalogDesc || "Enter custom defect description...");
      const unifiedDefLabelHtml = hasDetail
        ? `<span class="trait-config-label" style="white-space: nowrap;">📝 ${escapeHtml(def.detailLabel)}:</span>`
        : `<span class="trait-desc-icon" title="Defect description">📝</span>`;

      const staticRulesDesc = defect.customDesc || defaultDefCatalogDesc;
      const showStaticRulesDesc = hasDetail && staticRulesDesc && (!defect.detail || staticRulesDesc.trim().toLowerCase() !== defect.detail.trim().toLowerCase());

      const row = document.createElement("div");
      row.className = "item-row";
      row.style.flexDirection = "column";
      row.style.alignItems = "stretch";
      row.style.gap = "0.35rem";
      row.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
          <div class="item-name">
            <strong>${escapeHtml(cleanDefectName)}${detailTitle}</strong>
            <button type="button" class="btn-trait-help-popover" data-trait-type="defect" data-trait-id="${defect.defectId || defect.id}" title="View rules description for ${escapeHtml(cleanDefectName)}">?</button>
            ${detailPill}
            <span class="tag-pill">${defect.category.toUpperCase()}</span>
            <span class="refund-badge">+${refund} CP Refund (Rank ${defect.rank})</span>
          </div>
          <div class="item-controls">
            <div class="combo-stepper combo-stepper-sm" title="Adjust Defect rank">
              <button type="button" class="combo-stepper-btn combo-stepper-minus btn-defect-minus" data-id="${defect.id}" title="Decrease rank" aria-label="Decrease rank">−</button>
              <input type="number" class="combo-stepper-input input-defect-rank" data-id="${defect.id}" value="${defect.rank}" min="1" max="3" style="width: 2.5rem;" title="Defect Rank">
              <button type="button" class="combo-stepper-btn combo-stepper-plus btn-defect-plus" data-id="${defect.id}" title="Increase rank" aria-label="Increase rank">+</button>
            </div>
            <button class="btn btn-danger btn-sm btn-defect-delete" data-id="${defect.id}">✕</button>
          </div>
        </div>
        ${showStaticRulesDesc ? `<div class="item-sub" style="margin-top: 0;">${escapeHtml(staticRulesDesc)}</div>` : ""}
        <div class="trait-desc-wrap" style="margin-top: 0.25rem;">
          ${unifiedDefLabelHtml}
          <input type="text" class="trait-desc-input trait-detail-input defect-desc-input defect-detail-input" data-id="${defect.id}" data-has-detail="${hasDetail ? '1' : '0'}" placeholder="${escapeHtml(unifiedDefPlaceholder)}" value="${escapeHtml(unifiedDefDescValue)}" title="Click to edit ${escapeHtml(hasDetail ? def.detailLabel : 'defect description')}">
        </div>
      `;
      container.appendChild(row);
    });

    container.querySelectorAll(".btn-defect-minus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.defects.find(d => d.id === id);
        if (item) {
          currentCharacter.updateDefectRank(id, item.rank - 1);
          renderBuilderDefects();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-defect-plus").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const item = currentCharacter.defects.find(d => d.id === id);
        if (item) {
          currentCharacter.updateDefectRank(id, item.rank + 1);
          renderBuilderDefects();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);
        }
      });
    });

    container.querySelectorAll(".btn-defect-delete").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.removeDefect(id);
        renderBuilderDefects();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    // Combo stepper direct typing for defects
    container.querySelectorAll(".input-defect-rank").forEach(inp => {
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > 3) val = 3;
        currentCharacter.updateDefectRank(id, val);
        renderBuilderDefects();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });

    container.querySelectorAll(".defect-desc-input, .defect-detail-input").forEach(inp => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const id = inp.getAttribute("data-id");
        const val = e.target.value.trim();
        if (inp.getAttribute("data-has-detail") === "1") {
          currentCharacter.updateDefectDetail(id, val);
        } else {
          currentCharacter.updateDefectDescription(id, val);
        }
        inp.value = val;
        renderBuilderDefects();
        saveCurrentCharacter(true);
        renderPrintSheet();
        renderPlayMode();
      });
    });
  }

  // ========================================================================
  // Weapons List Rendering & Interactions
  // ========================================================================
  function renderBuilderWeapons() {
    const container = document.getElementById("builder-weapons-list");
    container.innerHTML = "";

    if (currentCharacter.weapons.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          No custom attacks or weapons added yet. Click "+ Add Weapon / Attack" to add one.
        </div>
      `;
      return;
    }

    const derived = currentCharacter.getDerived();

    currentCharacter.weapons.forEach(w => {
      const isMelee = (w.range || w.attackType || "").toLowerCase().includes("melee");
      const dm = isMelee ? derived.meleeDamageMultiplier : derived.damageMultiplier;
      const baseDamage = (w.level || 1) * dm;
      const costInfo = BESM4E_RULES.calculateWeaponCost(w);

      const enhPills = (costInfo.enhancements || []).map(e => {
        const isUnique = (e.id === "unique_enhancement" || (e.name && e.name.toLowerCase().includes("unique enhancement")));
        const modKey = e.instanceId || e.id || e.name;
        const descPart = isUnique
          ? ` <input type="text" class="trait-desc-inline input-wpn-enh-desc" data-id="${escapeHtml(w.id)}" data-enh="${escapeHtml(modKey)}" value="${escapeHtml(e.description || '')}" placeholder="Description (e.g. Silver)..." title="Describe unique enhancement" style="font-size: 12pt; padding: 0.1rem 0.35rem; flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin: 0 0.25rem;">`
          : (e.description ? ` [${escapeHtml(e.description)}]` : '');
        return `
        <span class="modifier-pill modifier-pill-enhancement ${isUnique ? 'modifier-pill-unique' : ''} btn-trait-pill-info" data-wpn-id="${escapeHtml(w.id)}" data-id="${escapeHtml(modKey)}" data-type="Weapon Enhancement" title="Click to view trait details">
          ✨ ${escapeHtml(e.name)}${descPart} (Rk ${e.rank}: +${e.rank * (e.costPerRank || 1)} CP)
        </span>
      `}).join("");

      const limPills = (costInfo.limiters || []).map(l => {
        const isUnique = (l.id === "unique_limiter" || (l.name && l.name.toLowerCase().includes("unique limiter")));
        const modKey = l.instanceId || l.id || l.name;
        const descPart = isUnique
          ? ` <input type="text" class="trait-desc-inline input-wpn-lim-desc" data-id="${escapeHtml(w.id)}" data-lim="${escapeHtml(modKey)}" value="${escapeHtml(l.description || '')}" placeholder="Description (e.g. Night only)..." title="Describe unique limiter" style="font-size: 12pt; padding: 0.1rem 0.35rem; flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin: 0 0.25rem;">`
          : (l.description ? ` [${escapeHtml(l.description)}]` : '');
        return `
        <span class="modifier-pill modifier-pill-limiter ${isUnique ? 'modifier-pill-unique' : ''} btn-trait-pill-info" data-wpn-id="${escapeHtml(w.id)}" data-id="${escapeHtml(modKey)}" data-type="Weapon Limiter" title="Click to view trait details">
          ⚠️ ${escapeHtml(l.name)}${descPart} (Rk ${l.rank}: -${l.rank * (l.refundPerRank || 1)} CP)
        </span>
      `}).join("");

      const row = document.createElement("div");
      row.className = "item-row";
      row.style.flexDirection = "column";
      row.style.alignItems = "stretch";
      row.style.gap = "0.35rem";
      row.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
          <div class="item-name">
            <strong>${escapeHtml(w.name)}</strong>
            <span class="tag-pill" style="color: var(--color-warning); font-weight: 700;">Base Damage: ${baseDamage} (Lvl ${w.level} × ${dm} DM)</span>
            <span class="tag-pill">${escapeHtml(w.range || "Melee")}</span>
            <span class="tag-pill" style="opacity: 0.85;">${isMelee ? "Melee Attack" : "Ranged Attack"}</span>
            <span class="rank-badge">${costInfo.totalCost} CP</span>
          </div>
          <div class="item-controls">
            <button type="button" class="btn btn-secondary btn-sm btn-weapon-roll" data-id="${w.id}" title="Roll Attack for ${escapeHtml(w.name)}">⚔️ Roll Attack</button>
            <button type="button" class="btn btn-secondary btn-sm btn-weapon-edit" data-id="${w.id}" title="Edit Weapon & Modifiers">✏️ Edit</button>
            <button type="button" class="btn btn-danger btn-sm btn-weapon-delete" data-id="${w.id}" title="Delete Weapon">✕</button>
          </div>
        </div>
        <div class="item-sub" style="margin-top: 0; font-size: 12pt;">
          <span style="color: var(--text-dim);">Point Accounting:</span> Base: ${costInfo.baseCost} CP | Enh: +${costInfo.enhCost} CP | Lim: -${costInfo.limRefund} CP | Eff Lvl: ${costInfo.effectiveLevel}
        </div>
        ${(enhPills || limPills) ? `
          <div class="modifier-pills-list" style="margin-top: 0.2rem;">
            ${enhPills}${limPills}
          </div>
        ` : ""}
        ${w.notes ? `<div class="item-sub" style="margin-top: 0; font-style: italic;">${escapeHtml(w.notes)}</div>` : ""}
      `;
      container.appendChild(row);
    });

    container.querySelectorAll(".input-wpn-enh-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const wId = inp.getAttribute("data-id");
        const enh = inp.getAttribute("data-enh");
        currentCharacter.updateWeaponEnhancementDescription(wId, enh, e.target.value.trim());
        saveCurrentCharacter(true);
        renderBuilderAttributes();
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".input-wpn-lim-desc").forEach(inp => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
      inp.addEventListener("change", (e) => {
        const wId = inp.getAttribute("data-id");
        const lim = inp.getAttribute("data-lim");
        currentCharacter.updateWeaponLimiterDescription(wId, lim, e.target.value.trim());
        saveCurrentCharacter(true);
        renderBuilderAttributes();
        renderPrintSheet();
        renderPlayMode();
      });
    });

    container.querySelectorAll(".btn-trait-pill-info").forEach(pill => {
      pill.addEventListener("click", (e) => {
        if (e.target.closest("input")) return;
        const wId = pill.getAttribute("data-wpn-id");
        const id = pill.getAttribute("data-id");
        const type = pill.getAttribute("data-type");
        const def = BESM4E_RULES.getWeaponEnhancementDef(id) || BESM4E_RULES.getWeaponLimiterDef(id) || BESM4E_RULES.getGeneralEnhancementDef(id) || BESM4E_RULES.getGeneralLimiterDef(id);
        if (def) {
          const isUniqueLim = def.id === "unique_limiter";
          const isUniqueEnh = def.id === "unique_enhancement";
          if ((isUniqueLim || isUniqueEnh) && wId) {
            const inlineInp = pill.querySelector(isUniqueLim ? ".input-wpn-lim-desc" : ".input-wpn-enh-desc");
            const editContext = {
              getValue: () => inlineInp ? inlineInp.value : "",
              onChange: (val, shouldCommit) => {
                if (inlineInp) inlineInp.value = val;
                if (shouldCommit) {
                  if (isUniqueLim) {
                    currentCharacter.updateWeaponLimiterDescription(wId, id, val);
                  } else {
                    currentCharacter.updateWeaponEnhancementDescription(wId, id, val);
                  }
                  saveCurrentCharacter(true);
                  renderBuilderAttributes();
                  renderPrintSheet();
                  renderPlayMode();
                }
              }
            };
            showTraitInfoModal(def, type, editContext);
          } else {
            showTraitInfoModal(def, type);
          }
        }
      });
    });

    container.querySelectorAll(".btn-weapon-roll").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        triggerRoll(currentCharacter.getTraitRollInfo("weapon", id));
      });
    });

    container.querySelectorAll(".btn-weapon-edit").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        const wpn = currentCharacter.weapons.find(w => w.id === id);
        if (wpn) {
          openWeaponModal(wpn);
        }
      });
    });

    container.querySelectorAll(".btn-weapon-delete").forEach(b => {
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-id");
        currentCharacter.removeWeapon(id);
        renderBuilderWeapons();
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
      });
    });
  }

  // Active Weapon Modal State
  let activeWeaponModalData = {
    id: null,
    name: "",
    level: 2,
    attackType: "ranged",
    range: "25m",
    enhancements: [],
    limiters: [],
    notes: ""
  };

  function openWeaponModal(wpn = null) {
    if (wpn) {
      const costInfo = BESM4E_RULES.calculateWeaponCost(wpn);
      activeWeaponModalData = {
        id: wpn.id || null,
        name: wpn.name || "",
        level: Math.max(1, parseInt(wpn.level, 10) || 1),
        attackType: wpn.attackType || ((wpn.range || "").toLowerCase().includes("melee") ? "melee" : "ranged"),
        range: wpn.range || "25m",
        enhancements: JSON.parse(JSON.stringify(costInfo.enhancements || [])),
        limiters: JSON.parse(JSON.stringify(costInfo.limiters || [])),
        notes: wpn.notes || ""
      };
    } else {
      activeWeaponModalData = {
        id: null,
        name: "",
        level: 2,
        attackType: "ranged",
        range: "25m",
        enhancements: [],
        limiters: [],
        notes: ""
      };
    }

    const saveBtn = document.getElementById("btn-save-weapon");
    if (saveBtn) {
      if (activeWeaponModalData.id) {
        saveBtn.textContent = "Save Weapon Changes";
      } else if (activeContainerTarget) {
        const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
        saveBtn.textContent = `Add Attack to ${cName}`;
      } else {
        saveBtn.textContent = "Add Weapon to Sheet";
      }
    }

    const modalEnhDesc = document.getElementById("weapon-modal-enh-desc");
    const modalLimDesc = document.getElementById("weapon-modal-lim-desc");
    if (modalEnhDesc) {
      modalEnhDesc.value = "";
      modalEnhDesc.style.display = "none";
    }
    if (modalLimDesc) {
      modalLimDesc.value = "";
      modalLimDesc.style.display = "none";
    }

    populateWeaponModalDropdowns();
    renderWeaponModalView();
    openModal("modal-add-weapon");
  }

  function populateWeaponModalDropdowns() {
    const enhSel = document.getElementById("weapon-modal-enh-select");
    const limSel = document.getElementById("weapon-modal-lim-select");
    if (!enhSel || !limSel) return;

    const legalEnh = BESM4E_RULES.getLegalEnhancementsForAttribute("weapon");
    const legalLim = BESM4E_RULES.getLegalLimitersForAttribute("weapon");

    enhSel.innerHTML = `<option value="">-- Choose Enhancement --</option>` +
      legalEnh.map(e => `<option value="${escapeHtml(e.id)}" data-max-rank="${e.maxRank || 5}" title="${escapeHtml(e.description || '')}">${escapeHtml(e.name)} (+${e.costPerRank || 1} CP/rk${e.maxRank === 1 ? ', 1 rk max' : `, max rk ${e.maxRank || 5}`})</option>`).join("");

    limSel.innerHTML = `<option value="">-- Choose Limiter --</option>` +
      legalLim.map(l => `<option value="${escapeHtml(l.id)}" data-max-rank="${l.maxRank || 5}" title="${escapeHtml(l.description || '')}">${escapeHtml(l.name)} (-${l.refundPerRank || 1} CP/rk${l.maxRank === 1 ? ', 1 rk max' : `, max rk ${l.maxRank || 5}`})</option>`).join("");
  }

  function renderWeaponModalView() {
    const editIdEl = document.getElementById("weapon-edit-id");
    const nameEl = document.getElementById("weapon-name");
    const lvlEl = document.getElementById("weapon-level");
    const typeEl = document.getElementById("weapon-type");
    const rangeEl = document.getElementById("weapon-range");

    if (editIdEl) editIdEl.value = activeWeaponModalData.id || "";
    if (nameEl) nameEl.value = activeWeaponModalData.name || "";
    if (lvlEl) lvlEl.value = activeWeaponModalData.level || 2;
    if (typeEl) typeEl.value = activeWeaponModalData.attackType || "ranged";
    if (rangeEl) rangeEl.value = activeWeaponModalData.range || (activeWeaponModalData.attackType === "melee" ? "Melee" : "25m");

    const derived = currentCharacter.getDerived();
    const isMelee = activeWeaponModalData.attackType === "melee";
    const dm = isMelee ? derived.meleeDamageMultiplier : derived.damageMultiplier;
    const dmg = (activeWeaponModalData.level || 1) * dm;
    const previewEl = document.getElementById("weapon-damage-preview");
    if (previewEl) {
      previewEl.value = `${dmg} Damage (Level ${activeWeaponModalData.level} × ${dm} DM)`;
    }

    const costInfo = BESM4E_RULES.calculateWeaponCost(activeWeaponModalData);
    const baseCostEl = document.getElementById("weapon-stat-base-cost");
    const enhCostEl = document.getElementById("weapon-stat-enh-cost");
    const limCostEl = document.getElementById("weapon-stat-lim-refund");
    const totalCostEl = document.getElementById("weapon-stat-total-cost");
    const effLevelEl = document.getElementById("weapon-stat-eff-level");

    if (baseCostEl) baseCostEl.textContent = `${costInfo.baseCost} CP`;
    if (enhCostEl) enhCostEl.textContent = `+${costInfo.enhCost} CP`;
    if (limCostEl) limCostEl.textContent = `-${costInfo.limRefund} CP`;
    if (totalCostEl) totalCostEl.textContent = `${costInfo.totalCost} CP`;
    if (effLevelEl) effLevelEl.textContent = `Lvl ${costInfo.effectiveLevel}`;

    // Active Pills List
    const pillsContainer = document.getElementById("weapon-assigned-pills");
    const countEl = document.getElementById("weapon-assigned-count");
    if (pillsContainer) {
      const enhPills = (activeWeaponModalData.enhancements || []).map(e => {
        const isUnique = (e.id === "unique_enhancement" || (e.name && e.name.toLowerCase().includes("unique enhancement")));
        const key = e.instanceId || e.id || e.name;
        const modDef = BESM4E_RULES.getWeaponEnhancementDef(e.id || e.name) || BESM4E_RULES.getGeneralEnhancementDef(e.id || e.name);
        const maxRank = e.maxRank || (modDef && modDef.maxRank) || 5;
        const rankVal = Math.min(maxRank, Math.max(1, parseInt(e.rank, 10) || 1));
        e.rank = rankVal;
        e.maxRank = maxRank;
        const descInput = isUnique ? `
          <input type="text" class="trait-desc-inline input-modal-enh-desc" data-key="${escapeHtml(key)}" value="${escapeHtml(e.description || '')}" placeholder="Describe unique enhancement..." title="Describe unique enhancement" style="font-size: 12pt; padding: 0.1rem 0.35rem; flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
        ` : (e.description ? ` <span style="opacity: 0.9;">[${escapeHtml(e.description)}]</span>` : "");
        return `
        <span class="modifier-pill modifier-pill-enhancement ${isUnique ? 'modifier-pill-unique' : ''}">
          <span class="btn-trait-pill-info" data-id="${escapeHtml(key)}" data-type="Weapon Enhancement" title="Click to view trait details" style="cursor: pointer;">
            ✨ ${escapeHtml(e.name)}
          </span>
          ${descInput}
          <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem;">
            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-modal-enh-pill-minus" data-id="${escapeHtml(key)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
            <input type="number" class="combo-stepper-input input-modal-enh-pill-rank" data-id="${escapeHtml(key)}" value="${rankVal}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-modal-enh-pill-plus" data-id="${escapeHtml(key)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${rankVal >= maxRank ? 'disabled' : ''}>+</button>
          </div>
          <span style="font-weight: 700;">(+${rankVal * (e.costPerRank || 1)} CP)</span>
          <button type="button" class="modifier-pill-del btn-modal-del-enh" data-id="${escapeHtml(key)}" title="Remove">✕</button>
        </span>
      `;
      }).join("");

      const limPills = (activeWeaponModalData.limiters || []).map(l => {
        const isUnique = (l.id === "unique_limiter" || (l.name && l.name.toLowerCase().includes("unique limiter")));
        const key = l.instanceId || l.id || l.name;
        const modDef = BESM4E_RULES.getWeaponLimiterDef(l.id || l.name) || BESM4E_RULES.getGeneralLimiterDef(l.id || l.name);
        const maxRank = l.maxRank || (modDef && modDef.maxRank) || 5;
        const rankVal = Math.min(maxRank, Math.max(1, parseInt(l.rank, 10) || 1));
        l.rank = rankVal;
        l.maxRank = maxRank;
        const descInput = isUnique ? `
          <input type="text" class="trait-desc-inline input-modal-lim-desc" data-key="${escapeHtml(key)}" value="${escapeHtml(l.description || '')}" placeholder="Describe unique limiter..." title="Describe unique limiter" style="font-size: 12pt; padding: 0.1rem 0.35rem; flex: 1 1 auto; width: auto; min-width: 140px; max-width: none; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); margin-left: 0.25rem;">
        ` : (l.description ? ` <span style="opacity: 0.9;">[${escapeHtml(l.description)}]</span>` : "");
        return `
        <span class="modifier-pill modifier-pill-limiter ${isUnique ? 'modifier-pill-unique' : ''}">
          <span class="btn-trait-pill-info" data-id="${escapeHtml(key)}" data-type="Weapon Limiter" title="Click to view trait details" style="cursor: pointer;">
            ⚠️ ${escapeHtml(l.name)}
          </span>
          ${descInput}
          <div class="combo-stepper combo-stepper-sm" style="display: inline-flex; margin: 0 0.25rem;">
            <button type="button" class="combo-stepper-btn combo-stepper-minus btn-modal-lim-pill-minus" data-id="${escapeHtml(key)}" title="Decrease Rank" aria-label="Decrease Rank">−</button>
            <input type="number" class="combo-stepper-input input-modal-lim-pill-rank" data-id="${escapeHtml(key)}" value="${rankVal}" min="1" max="${maxRank}" style="width: 2.2rem; font-size: 12pt;" title="Rank (Max ${maxRank})">
            <button type="button" class="combo-stepper-btn combo-stepper-plus btn-modal-lim-pill-plus" data-id="${escapeHtml(key)}" title="Increase Rank (Max ${maxRank})" aria-label="Increase Rank" ${rankVal >= maxRank ? 'disabled' : ''}>+</button>
          </div>
          <span style="font-weight: 700;">(-${rankVal * (l.refundPerRank || 1)} CP)</span>
          <button type="button" class="modifier-pill-del btn-modal-del-lim" data-id="${escapeHtml(key)}" title="Remove">✕</button>
        </span>
      `;
      }).join("");

      const totalMods = (activeWeaponModalData.enhancements || []).length + (activeWeaponModalData.limiters || []).length;
      if (countEl) countEl.textContent = `${totalMods} modifier${totalMods === 1 ? '' : 's'}`;

      if (enhPills || limPills) {
        pillsContainer.innerHTML = enhPills + limPills;
      } else {
        pillsContainer.innerHTML = `<span style="color: var(--text-dim); font-size: 12pt; font-style: italic;">No modifiers assigned yet. Use the dropdown selectors on the right to add legal enhancements and limiters.</span>`;
      }

      pillsContainer.querySelectorAll(".btn-modal-del-enh").forEach(btn => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-id").toLowerCase();
          activeWeaponModalData.enhancements = activeWeaponModalData.enhancements.filter(e => {
            if (e.instanceId && e.instanceId.toLowerCase() === id) return false;
            if (!e.instanceId && ((e.id && e.id.toLowerCase() === id) || (e.name && e.name.toLowerCase() === id))) return false;
            return true;
          });
          renderWeaponModalView();
        });
      });

      pillsContainer.querySelectorAll(".btn-modal-del-lim").forEach(btn => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-id").toLowerCase();
          activeWeaponModalData.limiters = activeWeaponModalData.limiters.filter(l => {
            if (l.instanceId && l.instanceId.toLowerCase() === id) return false;
            if (!l.instanceId && ((l.id && l.id.toLowerCase() === id) || (l.name && l.name.toLowerCase() === id))) return false;
            return true;
          });
          renderWeaponModalView();
        });
      });

      pillsContainer.querySelectorAll(".btn-modal-enh-pill-minus").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.enhancements || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            item.rank = (item.rank || 1) - 1;
            if (item.rank <= 0) {
              activeWeaponModalData.enhancements = activeWeaponModalData.enhancements.filter(x => x !== item);
            }
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".btn-modal-enh-pill-plus").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.enhancements || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            const def = BESM4E_RULES.getWeaponEnhancementDef(item.id || item.name) || BESM4E_RULES.getGeneralEnhancementDef(item.id || item.name);
            const maxR = (def && def.maxRank) || item.maxRank || 5;
            item.rank = Math.min(maxR, (item.rank || 1) + 1);
            item.maxRank = maxR;
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".input-modal-enh-pill-rank").forEach(inp => {
        inp.addEventListener("click", (e) => e.stopPropagation());
        inp.addEventListener("change", (e) => {
          const id = inp.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.enhancements || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            const def = BESM4E_RULES.getWeaponEnhancementDef(item.id || item.name) || BESM4E_RULES.getGeneralEnhancementDef(item.id || item.name);
            const maxR = parseInt(inp.max, 10) || (def && def.maxRank) || item.maxRank || 5;
            let val = parseInt(e.target.value, 10);
            if (isNaN(val) || val < 1) val = 1;
            if (val > maxR) val = maxR;
            item.rank = val;
            item.maxRank = maxR;
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".btn-modal-lim-pill-minus").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.limiters || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            item.rank = (item.rank || 1) - 1;
            if (item.rank <= 0) {
              activeWeaponModalData.limiters = activeWeaponModalData.limiters.filter(x => x !== item);
            }
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".btn-modal-lim-pill-plus").forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.limiters || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            const def = BESM4E_RULES.getWeaponLimiterDef(item.id || item.name) || BESM4E_RULES.getGeneralLimiterDef(item.id || item.name);
            const maxR = (def && def.maxRank) || item.maxRank || 5;
            item.rank = Math.min(maxR, (item.rank || 1) + 1);
            item.maxRank = maxR;
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".input-modal-lim-pill-rank").forEach(inp => {
        inp.addEventListener("click", (e) => e.stopPropagation());
        inp.addEventListener("change", (e) => {
          const id = inp.getAttribute("data-id").toLowerCase();
          const item = (activeWeaponModalData.limiters || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === id) || (x.id && x.id.toLowerCase() === id) || (x.name && x.name.toLowerCase() === id));
          if (item) {
            const def = BESM4E_RULES.getWeaponLimiterDef(item.id || item.name) || BESM4E_RULES.getGeneralLimiterDef(item.id || item.name);
            const maxR = parseInt(inp.max, 10) || (def && def.maxRank) || item.maxRank || 5;
            let val = parseInt(e.target.value, 10);
            if (isNaN(val) || val < 1) val = 1;
            if (val > maxR) val = maxR;
            item.rank = val;
            item.maxRank = maxR;
            renderWeaponModalView();
          }
        });
      });

      pillsContainer.querySelectorAll(".input-modal-enh-desc").forEach(inp => {
        inp.addEventListener("click", (e) => e.stopPropagation());
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            inp.blur();
          }
        });
        inp.addEventListener("change", (e) => {
          const key = (inp.getAttribute("data-key") || "").toLowerCase();
          const item = (activeWeaponModalData.enhancements || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === key) || (x.id && x.id.toLowerCase() === key) || (x.name && x.name.toLowerCase() === key));
          if (item) {
            item.description = inp.value.trim();
          }
        });
      });

      pillsContainer.querySelectorAll(".input-modal-lim-desc").forEach(inp => {
        inp.addEventListener("click", (e) => e.stopPropagation());
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            inp.blur();
          }
        });
        inp.addEventListener("change", (e) => {
          const key = (inp.getAttribute("data-key") || "").toLowerCase();
          const item = (activeWeaponModalData.limiters || []).find(x => (x.instanceId && x.instanceId.toLowerCase() === key) || (x.id && x.id.toLowerCase() === key) || (x.name && x.name.toLowerCase() === key));
          if (item) {
            item.description = inp.value.trim();
          }
        });
      });

      pillsContainer.querySelectorAll(".btn-trait-pill-info").forEach(pill => {
        pill.addEventListener("click", (e) => {
          if (e.target.closest(".modifier-pill-del") || e.target.closest(".combo-stepper") || e.target.closest("input")) return;
          const id = pill.getAttribute("data-id");
          const type = pill.getAttribute("data-type");
          const def = BESM4E_RULES.getWeaponEnhancementDef(id) || BESM4E_RULES.getWeaponLimiterDef(id) || BESM4E_RULES.getGeneralEnhancementDef(id) || BESM4E_RULES.getGeneralLimiterDef(id);
          if (def) {
            const isUniqueLim = def.id === "unique_limiter";
            const isUniqueEnh = def.id === "unique_enhancement";
            if (isUniqueLim || isUniqueEnh) {
              const pillWrap = pill.closest(".modifier-pill");
              const inlineInp = pillWrap ? pillWrap.querySelector(isUniqueLim ? ".input-modal-lim-desc" : ".input-modal-enh-desc") : null;
              const keyLower = (inlineInp ? inlineInp.getAttribute("data-key") : id || "").toLowerCase();
              const list = isUniqueLim ? (activeWeaponModalData.limiters || []) : (activeWeaponModalData.enhancements || []);
              const item = list.find(x => (x.instanceId && x.instanceId.toLowerCase() === keyLower) || (x.id && x.id.toLowerCase() === keyLower) || (x.name && x.name.toLowerCase() === keyLower));
              const editContext = {
                getValue: () => inlineInp ? inlineInp.value : (item ? (item.description || "") : ""),
                onChange: (val) => {
                  if (inlineInp) inlineInp.value = val;
                  if (item) item.description = val;
                }
              };
              showTraitInfoModal(def, type, editContext);
            } else {
              showTraitInfoModal(def, type);
            }
          }
        });
      });
    }

    syncWeaponChipsFromActiveModal();
  }

  function syncWeaponChipsFromActiveModal() {
    const activeEnhNames = (activeWeaponModalData.enhancements || []).map(e => e.name.toLowerCase());
    const activeLimNames = (activeWeaponModalData.limiters || []).map(l => l.name.toLowerCase());

    document.querySelectorAll("#weapon-enhancements-chips .weapon-chip").forEach(chip => {
      const name = (chip.getAttribute("data-name") || "").toLowerCase();
      if (activeEnhNames.includes(name)) {
        chip.classList.add("selected-enhancement");
      } else {
        chip.classList.remove("selected-enhancement");
      }
    });

    document.querySelectorAll("#weapon-limiters-chips .weapon-chip").forEach(chip => {
      const name = (chip.getAttribute("data-name") || "").toLowerCase();
      if (activeLimNames.includes(name)) {
        chip.classList.add("selected-limiter");
      } else {
        chip.classList.remove("selected-limiter");
      }
    });
  }

  function initWeaponChips() {
    const enhGrid = document.getElementById("weapon-enhancements-chips");
    const limGrid = document.getElementById("weapon-limiters-chips");
    if (!enhGrid || !limGrid) return;

    enhGrid.innerHTML = "";
    (BESM4E_RULES.weaponEnhancements || []).forEach(enh => {
      const chip = document.createElement("div");
      chip.className = "weapon-chip";
      chip.setAttribute("data-type", "enhancement");
      chip.setAttribute("data-name", enh.name);
      const cost = enh.costPerRank || enh.costPerLevel || 1;
      chip.title = `${enh.description} (+${cost} CP/rk, Max Rk ${enh.maxRank || 5})`;
      chip.innerHTML = `<span>${escapeHtml(enh.name)}</span> <span style="opacity: 0.7; font-size: 12pt;">(+${cost})</span>`;
      chip.addEventListener("click", () => {
        if (enh.id === "unique_enhancement") {
          const instanceId = `unique_enhancement_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
          activeWeaponModalData.enhancements.push({
            id: enh.id,
            instanceId: instanceId,
            name: enh.name,
            rank: 1,
            maxRank: enh.maxRank || 5,
            costPerRank: enh.costPerRank || 1,
            description: ""
          });
        } else {
          const lower = enh.name.toLowerCase();
          const existingIdx = (activeWeaponModalData.enhancements || []).findIndex(e => e.name.toLowerCase() === lower);
          if (existingIdx >= 0) {
            activeWeaponModalData.enhancements.splice(existingIdx, 1);
          } else {
            activeWeaponModalData.enhancements.push({
              id: enh.id,
              name: enh.name,
              rank: 1,
              maxRank: enh.maxRank || 5,
              costPerRank: enh.costPerRank || 1
            });
          }
        }
        renderWeaponModalView();
      });
      enhGrid.appendChild(chip);
    });

    limGrid.innerHTML = "";
    (BESM4E_RULES.weaponLimiters || []).forEach(lim => {
      const chip = document.createElement("div");
      chip.className = "weapon-chip";
      chip.setAttribute("data-type", "limiter");
      chip.setAttribute("data-name", lim.name);
      chip.title = `${lim.description} (-${lim.refundPerRank} CP/rk, Max Rk ${lim.maxRank || 5})`;
      chip.innerHTML = `<span>${escapeHtml(lim.name)}</span> <span style="opacity: 0.7; font-size: 12pt;">(-${lim.refundPerRank})</span>`;
      chip.addEventListener("click", () => {
        if (lim.id === "unique_limiter") {
          const instanceId = `unique_limiter_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
          activeWeaponModalData.limiters.push({
            id: lim.id,
            instanceId: instanceId,
            name: lim.name,
            rank: 1,
            maxRank: lim.maxRank || 5,
            refundPerRank: lim.refundPerRank || 1,
            description: ""
          });
        } else {
          const lower = lim.name.toLowerCase();
          const existingIdx = (activeWeaponModalData.limiters || []).findIndex(l => l.name.toLowerCase() === lower);
          if (existingIdx >= 0) {
            activeWeaponModalData.limiters.splice(existingIdx, 1);
          } else {
            activeWeaponModalData.limiters.push({
              id: lim.id,
              name: lim.name,
              rank: 1,
              maxRank: lim.maxRank || 5,
              refundPerRank: lim.refundPerRank || 1
            });
          }
        }
        renderWeaponModalView();
      });
      limGrid.appendChild(chip);
    });

    // Tab buttons
    const tabEnh = document.getElementById("btn-tab-enhancements");
    const tabLim = document.getElementById("btn-tab-limiters");
    const pickerEnh = document.getElementById("weapon-enhancements-picker");
    const pickerLim = document.getElementById("weapon-limiters-picker");

    if (tabEnh && tabLim && pickerEnh && pickerLim) {
      tabEnh.addEventListener("click", () => {
        tabEnh.classList.add("active-filter", "btn-primary");
        tabEnh.classList.remove("btn-secondary");
        tabLim.classList.remove("active-filter", "btn-primary");
        tabLim.classList.add("btn-secondary");
        pickerEnh.style.display = "block";
        pickerLim.style.display = "none";
      });

      tabLim.addEventListener("click", () => {
        tabLim.classList.add("active-filter", "btn-primary");
        tabLim.classList.remove("btn-secondary");
        tabEnh.classList.remove("active-filter", "btn-primary");
        tabEnh.classList.add("btn-secondary");
        pickerEnh.style.display = "none";
        pickerLim.style.display = "block";
      });
    }

    // Modal Dropdown Add Enhancement Handler
    const enhSel = document.getElementById("weapon-modal-enh-select");
    const enhDescBox = document.getElementById("weapon-enh-desc-box");
    const enhDescInp = document.getElementById("weapon-modal-enh-desc");
    if (enhSel && enhDescBox) {
      enhSel.addEventListener("change", () => {
        if (enhDescInp) {
          enhDescInp.style.display = enhSel.value === "unique_enhancement" ? "block" : "none";
          if (enhSel.value === "unique_enhancement") enhDescInp.focus();
        }
        const def = BESM4E_RULES.getWeaponEnhancementDef(enhSel.value);
        const maxRank = (def && def.maxRank) || 5;
        const rankInp = document.getElementById("weapon-modal-enh-rank");
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (def && def.description && enhSel.value !== "unique_enhancement") {
          enhDescBox.style.display = "block";
          enhDescBox.innerHTML = `<strong>⚡ ${escapeHtml(def.name)} (Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        } else {
          enhDescBox.style.display = "none";
          enhDescBox.innerHTML = "";
        }
      });
    }

    // Modal Trait Info Button - Enhancement
    const btnModalEnhInfo = document.getElementById("btn-weapon-modal-enh-info");
    if (btnModalEnhInfo) {
      btnModalEnhInfo.addEventListener("click", () => {
        const val = enhSel?.value;
        if (!val) {
          showToast("Please choose an enhancement from the dropdown first to view its description.");
          return;
        }
        const def = BESM4E_RULES.getWeaponEnhancementDef(val) || BESM4E_RULES.getGeneralEnhancementDef(val);
        if (def) {
          const isUnique = def.id === "unique_enhancement";
          const editContext = isUnique ? {
            getValue: () => enhDescInp ? enhDescInp.value : "",
            onChange: (v) => {
              if (enhDescInp) enhDescInp.value = v;
            }
          } : null;
          showTraitInfoModal(def, "Weapon Enhancement", editContext);
        }
      });
    }

    const btnAddModalEnh = document.getElementById("btn-weapon-modal-add-enh");
    if (btnAddModalEnh) {
      btnAddModalEnh.addEventListener("click", () => {
        const val = enhSel?.value;
        if (!val) {
          showToast("Please choose an enhancement from the dropdown first.");
          return;
        }
        const rank = parseInt(document.getElementById("weapon-modal-enh-rank")?.value, 10) || 1;
        const def = BESM4E_RULES.getWeaponEnhancementDef(val);
        if (def) {
          const maxRank = def.maxRank || 5;
          const descInp = document.getElementById("weapon-modal-enh-desc");
          const desc = descInp ? descInp.value.trim() : "";
          const isUnique = def.id === "unique_enhancement";
          if (isUnique) {
            const instanceId = `unique_enhancement_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            activeWeaponModalData.enhancements.push({
              id: def.id,
              instanceId: instanceId,
              name: def.name,
              rank: Math.min(maxRank, rank),
              maxRank,
              costPerRank: def.costPerRank || 1,
              description: desc
            });
            if (descInp) descInp.value = "";
            renderWeaponModalView();
          } else {
            const existing = (activeWeaponModalData.enhancements || []).find(e => e.id === def.id || e.name.toLowerCase() === def.name.toLowerCase());
            if (existing) {
              existing.rank = Math.min(maxRank, existing.rank + rank);
              existing.maxRank = maxRank;
            } else {
              activeWeaponModalData.enhancements.push({
                id: def.id,
                name: def.name,
                rank: Math.min(maxRank, rank),
                maxRank,
                costPerRank: def.costPerRank || 1
              });
            }
            renderWeaponModalView();
          }
        }
      });
    }

    // Modal Dropdown Add Limiter Handler
    const limSel = document.getElementById("weapon-modal-lim-select");
    const limDescBox = document.getElementById("weapon-lim-desc-box");
    const limDescInp = document.getElementById("weapon-modal-lim-desc");
    if (limSel && limDescBox) {
      limSel.addEventListener("change", () => {
        if (limDescInp) {
          limDescInp.style.display = limSel.value === "unique_limiter" ? "block" : "none";
          if (limSel.value === "unique_limiter") limDescInp.focus();
        }
        const def = BESM4E_RULES.getWeaponLimiterDef(limSel.value);
        const maxRank = (def && def.maxRank) || 5;
        const rankInp = document.getElementById("weapon-modal-lim-rank");
        if (rankInp) {
          rankInp.max = String(maxRank);
          rankInp.value = Math.min(maxRank, Math.max(1, parseInt(rankInp.value, 10) || 1));
        }
        if (def && def.description && limSel.value !== "unique_limiter") {
          limDescBox.style.display = "block";
          limDescBox.innerHTML = `<strong>⚠️ ${escapeHtml(def.name)} (Max Rk ${maxRank}):</strong> ${escapeHtml(def.description)}`;
        } else {
          limDescBox.style.display = "none";
          limDescBox.innerHTML = "";
        }
      });
    }

    // Modal Trait Info Button - Limiter
    const btnModalLimInfo = document.getElementById("btn-weapon-modal-lim-info");
    if (btnModalLimInfo) {
      btnModalLimInfo.addEventListener("click", () => {
        const val = limSel?.value;
        if (!val) {
          showToast("Please choose a limiter from the dropdown first to view its description.");
          return;
        }
        const def = BESM4E_RULES.getWeaponLimiterDef(val) || BESM4E_RULES.getGeneralLimiterDef(val);
        if (def) {
          const isUnique = def.id === "unique_limiter";
          const editContext = isUnique ? {
            getValue: () => limDescInp ? limDescInp.value : "",
            onChange: (v) => {
              if (limDescInp) limDescInp.value = v;
            }
          } : null;
          showTraitInfoModal(def, "Weapon Limiter", editContext);
        }
      });
    }

    const btnAddModalLim = document.getElementById("btn-weapon-modal-add-lim");
    if (btnAddModalLim) {
      btnAddModalLim.addEventListener("click", () => {
        const val = limSel?.value;
        if (!val) {
          showToast("Please choose a limiter from the dropdown first.");
          return;
        }
        const rank = parseInt(document.getElementById("weapon-modal-lim-rank")?.value, 10) || 1;
        const def = BESM4E_RULES.getWeaponLimiterDef(val);
        if (def) {
          const maxRank = def.maxRank || 5;
          const descInp = document.getElementById("weapon-modal-lim-desc");
          const desc = descInp ? descInp.value.trim() : "";
          const isUnique = def.id === "unique_limiter";
          if (isUnique) {
            const instanceId = `unique_limiter_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            activeWeaponModalData.limiters.push({
              id: def.id,
              instanceId: instanceId,
              name: def.name,
              rank: Math.min(maxRank, rank),
              maxRank,
              refundPerRank: def.refundPerRank || 1,
              description: desc
            });
            if (descInp) descInp.value = "";
            renderWeaponModalView();
          } else {
            const existing = (activeWeaponModalData.limiters || []).find(l => l.id === def.id || l.name.toLowerCase() === def.name.toLowerCase());
            if (existing) {
              existing.rank = Math.min(maxRank, existing.rank + rank);
              existing.maxRank = maxRank;
            } else {
              activeWeaponModalData.limiters.push({
                id: def.id,
                name: def.name,
                rank: Math.min(maxRank, rank),
                maxRank,
                refundPerRank: def.refundPerRank || 1
              });
            }
            renderWeaponModalView();
          }
        }
      });
    }

    // Rank steppers inside modal
    document.getElementById("btn-weapon-modal-enh-minus")?.addEventListener("click", () => {
      const inp = document.getElementById("weapon-modal-enh-rank");
      if (inp) inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1);
    });
    document.getElementById("btn-weapon-modal-enh-plus")?.addEventListener("click", () => {
      const inp = document.getElementById("weapon-modal-enh-rank");
      if (inp) {
        const maxR = parseInt(inp.max, 10) || 5;
        inp.value = Math.min(maxR, (parseInt(inp.value, 10) || 1) + 1);
      }
    });

    document.getElementById("btn-weapon-modal-lim-minus")?.addEventListener("click", () => {
      const inp = document.getElementById("weapon-modal-lim-rank");
      if (inp) inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1);
    });
    document.getElementById("btn-weapon-modal-lim-plus")?.addEventListener("click", () => {
      const inp = document.getElementById("weapon-modal-lim-rank");
      if (inp) {
        const maxR = parseInt(inp.max, 10) || 5;
        inp.value = Math.min(maxR, (parseInt(inp.value, 10) || 1) + 1);
      }
    });

    document.getElementById("weapon-modal-enh-rank")?.addEventListener("change", (e) => {
      const maxR = parseInt(e.target.max, 10) || 5;
      let val = parseInt(e.target.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      if (val > maxR) val = maxR;
      e.target.value = val;
    });

    document.getElementById("weapon-modal-lim-rank")?.addEventListener("change", (e) => {
      const maxR = parseInt(e.target.max, 10) || 5;
      let val = parseInt(e.target.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      if (val > maxR) val = maxR;
      e.target.value = val;
    });

    // Inputs inside modal
    document.getElementById("weapon-name")?.addEventListener("input", (e) => {
      activeWeaponModalData.name = e.target.value.trim();
    });

    document.getElementById("weapon-level")?.addEventListener("input", (e) => {
      activeWeaponModalData.level = Math.max(1, parseInt(e.target.value, 10) || 1);
      renderWeaponModalView();
    });

    document.getElementById("weapon-type")?.addEventListener("change", (e) => {
      activeWeaponModalData.attackType = e.target.value;
      if (e.target.value === "melee") {
        activeWeaponModalData.range = "Melee";
      } else if (!activeWeaponModalData.range || activeWeaponModalData.range.toLowerCase() === "melee") {
        activeWeaponModalData.range = "25m";
      }
      renderWeaponModalView();
    });

    document.getElementById("weapon-range")?.addEventListener("input", (e) => {
      activeWeaponModalData.range = e.target.value.trim();
    });
  }

  document.getElementById("btn-add-weapon").addEventListener("click", () => {
    clearActiveContainerTarget();
    openWeaponModal();
  });

  document.getElementById("btn-save-weapon").addEventListener("click", () => {
    const name = document.getElementById("weapon-name").value.trim();
    if (!name) {
      showAppAlert("Please enter a weapon or attack name.", "Input Required");
      return;
    }
    const level = parseInt(document.getElementById("weapon-level").value, 10) || 1;
    const range = document.getElementById("weapon-range").value.trim() || (activeWeaponModalData.attackType === "melee" ? "Melee" : "25m");
    const attackType = document.getElementById("weapon-type").value || "ranged";

    const wpnData = {
      name,
      level,
      range,
      attackType,
      enhancements: JSON.parse(JSON.stringify(activeWeaponModalData.enhancements || [])),
      limiters: JSON.parse(JSON.stringify(activeWeaponModalData.limiters || [])),
      notes: activeWeaponModalData.notes || ""
    };

    if (activeContainerTarget) {
      currentCharacter.addContainerTrait(activeContainerTarget, "weapons", wpnData);
      const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
      showToast(`Added attack "${name}" to ${cName}`);
      clearActiveContainerTarget();
    } else if (activeWeaponModalData.id) {
      currentCharacter.updateWeapon(activeWeaponModalData.id, wpnData);
      showToast(`Updated attack "${name}"`);
    } else {
      currentCharacter.addWeapon(wpnData);
      showToast(`Added attack "${name}"`);
    }

    renderBuilderWeapons();
    renderBuilderAttributes();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);
    closeModal("modal-add-weapon");
  });

  // ========================================================================
  // Catalog Modals: Add Attribute, Skill Group, Defect
  // ========================================================================

  // 1. Add Attribute Modal (Table 07)
  document.getElementById("btn-add-attribute").addEventListener("click", () => {
    clearActiveContainerTarget();
    renderAttributeCatalog();
    openModal("modal-add-attribute");
  });

  document.getElementById("attr-category-filters").querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("attr-category-filters").querySelectorAll("button").forEach(b => {
        b.classList.remove("btn-primary", "active-filter");
        b.classList.add("btn-secondary");
      });
      btn.classList.remove("btn-secondary");
      btn.classList.add("btn-primary", "active-filter");
      currentAttrFilter = btn.getAttribute("data-cat");
      renderAttributeCatalog();
    });
  });

  document.getElementById("attr-search").addEventListener("input", renderAttributeCatalog);

  function renderAttributeCatalog() {
    if (activeContainerTarget && (!currentCharacter || !currentCharacter.getContainerAttribute(activeContainerTarget)?.isContainer)) {
      clearActiveContainerTarget();
    }
    const listEl = document.getElementById("attr-catalog-list");
    listEl.innerHTML = "";
    const query = document.getElementById("attr-search").value.toLowerCase().trim();

    const filtered = BESM4E_RULES.attributes.filter(a => {
      const matchCat = currentAttrFilter === "all" || a.category === currentAttrFilter;
      const matchSubTraits = Array.isArray(a.subTraits) && a.subTraits.some(st => st.toLowerCase().includes(query));
      const matchSubLabel = a.subTraitLabel && a.subTraitLabel.toLowerCase().includes(query);
      const matchDetail = a.detailLabel && a.detailLabel.toLowerCase().includes(query);
      const matchPlaceholder = a.detailPlaceholder && a.detailPlaceholder.toLowerCase().includes(query);
      const matchText = a.name.toLowerCase().includes(query) ||
                        a.description.toLowerCase().includes(query) ||
                        matchSubTraits || matchSubLabel || matchDetail || matchPlaceholder;
      return matchCat && matchText;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No matching standard attributes found.</div>`;
      return;
    }

    filtered.forEach(attr => {
      const hasSubTraits = Array.isArray(attr.subTraits) && attr.subTraits.length > 0;
      const hasDetail = !!attr.detailLabel;

      // Check if search query specifically matched a sub-trait
      const matchedSubTrait = (hasSubTraits && query)
        ? attr.subTraits.find(st => st.toLowerCase().includes(query))
        : null;
      const defaultSelectedSubTrait = matchedSubTrait || (hasSubTraits ? attr.subTraits[0] : "");

      const matchBadge = matchedSubTrait
        ? `<span class="tag-pill" style="background: var(--accent-primary); color: #fff; font-weight: 700;">Matched: ${escapeHtml(matchedSubTrait)}</span>`
        : "";

      // Initial sub-trait description
      const initialSubDesc = (hasSubTraits && defaultSelectedSubTrait) ? BESM4E_RULES.getSubTraitDesc(attr.id, defaultSelectedSubTrait) : "";

      // Initial button label: "[attribute]: [subtrait]" if subtrait exists, otherwise "[attribute]"
      let initialBtnLabel = attr.name;
      if (hasSubTraits && defaultSelectedSubTrait) {
        initialBtnLabel = `${attr.name}: ${defaultSelectedSubTrait}`;
      }

      const card = document.createElement("div");
      card.className = "catalog-item-card catalog-fullwidth-card";
      card.innerHTML = `
        <div class="catalog-card-header">
          <div class="catalog-card-title-group">
            <strong class="catalog-card-title">${escapeHtml(attr.name)}</strong>
            <button type="button" class="btn-trait-help-popover" data-trait-type="attribute" data-trait-id="${attr.id}" title="View rules description for ${escapeHtml(attr.name)}">?</button>
            <span class="tag-pill">${escapeHtml(attr.category)}</span>
            ${matchBadge}
          </div>
          <div class="catalog-card-action-group">
            <span class="tag-pill" style="color: var(--accent-primary); font-weight: 700;">${attr.costPerLevel} CP / Level</span>
            <button type="button" class="btn btn-primary btn-sm btn-catalog-add-trait" style="font-size: 12pt; white-space: nowrap;">
              + Add "${escapeHtml(initialBtnLabel)}"
            </button>
          </div>
        </div>

        <div class="catalog-card-desc">${escapeHtml(attr.description)}</div>

        ${hasSubTraits ? `
          <div class="catalog-subtrait-control-row">
            <label class="catalog-control-label">${escapeHtml(attr.subTraitLabel || "Choose Sub-Trait")}:</label>
            <select class="catalog-subtrait-select form-control" style="flex: 1 1 200px; font-size: 12pt; background: var(--bg-card); color: var(--text-main);">
              ${attr.subTraits.map(st => `<option value="${escapeHtml(st)}" ${st === defaultSelectedSubTrait ? "selected" : ""}>${escapeHtml(st)}</option>`).join("")}
            </select>
          </div>
          <div class="catalog-subtrait-desc-box" style="${initialSubDesc ? '' : 'display: none;'}">
            <div class="catalog-subtrait-desc-title">⚡ ${escapeHtml(defaultSelectedSubTrait)}:</div>
            <div class="catalog-subtrait-desc-text">${escapeHtml(initialSubDesc)}</div>
          </div>
        ` : ""}

        ${hasDetail ? `
          <div class="catalog-detail-control-row">
            <label class="catalog-control-label">${escapeHtml(attr.detailLabel)}:</label>
            <input type="text" class="catalog-detail-input form-control" placeholder="${escapeHtml(attr.detailPlaceholder || 'Enter details (e.g. Katana, Undead)...')}" style="flex: 1 1 200px; font-size: 12pt; background: var(--bg-card); color: var(--text-main);">
          </div>
        ` : ""}
      `;

      function commitAdd() {
        const sub = hasSubTraits ? (card.querySelector(".catalog-subtrait-select")?.value || "") : "";
        const det = hasDetail ? (card.querySelector(".catalog-detail-input")?.value.trim() || "") : "";

        const initLevel = attr.id === "weapon" ? 2 : 1;

        // Format name as "[attribute]: [subtrait]" when subtrait is present
        let finalName = attr.name;
        if (sub) {
          finalName = `${attr.name}: ${sub}`;
        }

        if (activeContainerTarget) {
          currentCharacter.addContainerTrait(activeContainerTarget, "attributes", attr, initLevel, finalName, null, "", sub, det);
          const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
          showToast(`Added "${finalName}${det ? ` [${det}]` : ""}" to ${cName}`);
          clearActiveContainerTarget();
        } else {
          currentCharacter.addAttribute(attr, initLevel, finalName, null, sub, det);
          showToast(`Added "${finalName}${det ? ` [${det}]` : ""}"`);
        }
        renderBuilderAttributes();
        renderBuilderWeapons();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
        closeModal("modal-add-attribute");
      }

      function updateAddButtonLabel() {
        const addBtn = card.querySelector(".btn-catalog-add-trait");
        if (!addBtn) return;
        const sub = hasSubTraits ? (card.querySelector(".catalog-subtrait-select")?.value || "") : "";
        const det = hasDetail ? (card.querySelector(".catalog-detail-input")?.value.trim() || "") : "";
        let lbl = attr.name;
        if (sub) {
          lbl = `${attr.name}: ${sub}`;
        }
        if (det) {
          lbl += ` [${det}]`;
        }
        addBtn.textContent = `+ Add "${lbl}"`;
      }

      // Dropdown change: update subtrait description and add button label
      const subSelect = card.querySelector(".catalog-subtrait-select");
      if (subSelect) {
        subSelect.addEventListener("click", e => e.stopPropagation());
        subSelect.addEventListener("change", e => {
          const chosenSt = e.target.value;
          const descBox = card.querySelector(".catalog-subtrait-desc-box");
          const descTitle = card.querySelector(".catalog-subtrait-desc-title");
          const descText = card.querySelector(".catalog-subtrait-desc-text");
          const desc = BESM4E_RULES.getSubTraitDesc(attr.id, chosenSt);

          if (descBox && descTitle && descText) {
            descTitle.textContent = `⚡ ${chosenSt}:`;
            descText.textContent = desc;
            descBox.style.display = desc ? "block" : "none";
          }
          updateAddButtonLabel();
        });
      }

      // Detail input change: update add button label and support Enter
      const detInput = card.querySelector(".catalog-detail-input");
      if (detInput) {
        detInput.addEventListener("click", e => e.stopPropagation());
        detInput.addEventListener("input", () => {
          updateAddButtonLabel();
        });
        detInput.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            commitAdd();
          }
        });
      }

      // Add Button Click
      const addBtn = card.querySelector(".btn-catalog-add-trait");
      if (addBtn) {
        addBtn.addEventListener("click", e => {
          e.stopPropagation();
          commitAdd();
        });
      }

      listEl.appendChild(card);
    });
  }

  // Custom Attribute creation
  document.getElementById("btn-save-custom-attr").addEventListener("click", () => {
    const name = document.getElementById("custom-attr-name").value.trim();
    if (!name) {
      showAppAlert("Please enter a custom attribute name.", "Input Required");
      return;
    }
    const cost = parseInt(document.getElementById("custom-attr-cost").value, 10) || 2;
    const rank = parseInt(document.getElementById("custom-attr-rank").value, 10) || 1;
    const desc = document.getElementById("custom-attr-desc").value.trim();

    const customAttrDef = {
      id: "custom_" + Date.now(),
      name,
      category: "supernatural",
      costPerLevel: cost,
      maxLevel: 10,
      description: desc,
      customDesc: desc,
      detail: "",
      isCustom: true
    };

    if (activeContainerTarget) {
      currentCharacter.addContainerTrait(activeContainerTarget, "attributes", customAttrDef, rank, name, desc);
      const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
      showToast(`Added custom attribute "${name}" to ${cName}`);
      clearActiveContainerTarget();
    } else {
      currentCharacter.addAttribute(customAttrDef, rank, name, desc);
      showToast(`Added custom attribute "${name}"`);
    }

    renderBuilderAttributes();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);
    closeModal("modal-add-attribute");
    showToast(`Added custom attribute "${name}"`);
  });

  // 2. Add Skill Group Modal (BESM 4E p. 120-122)
  document.getElementById("btn-add-skill").addEventListener("click", () => {
    clearActiveContainerTarget();
    renderSkillCatalog();
    openModal("modal-add-skill");
  });

  document.getElementById("skill-tier-filters").querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("skill-tier-filters").querySelectorAll("button").forEach(b => {
        b.classList.remove("btn-primary", "active-filter");
        b.classList.add("btn-secondary");
      });
      btn.classList.remove("btn-secondary");
      btn.classList.add("btn-primary", "active-filter");
      currentSkillTierFilter = btn.getAttribute("data-tier");
      renderSkillCatalog();
    });
  });

  document.getElementById("skill-search").addEventListener("input", renderSkillCatalog);

  function isSkillOnTarget(skillId) {
    if (!currentCharacter || !skillId) return false;
    const baseId = String(skillId).replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    if (activeContainerTarget) {
      const container = currentCharacter.getContainerAttribute(activeContainerTarget);
      const cSkills = container?.containerTraits?.skills || [];
      return cSkills.some(s => (s.skillId && String(s.skillId).toLowerCase() === baseId) || (s.id && String(s.id).toLowerCase() === baseId));
    } else {
      return (currentCharacter.skills || []).some(s => (s.skillId && String(s.skillId).toLowerCase() === baseId) || (s.id && String(s.id).toLowerCase() === baseId));
    }
  }

  function getSkillLevelOnTarget(skillId) {
    if (!currentCharacter || !skillId) return 0;
    const baseId = String(skillId).replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    let list = [];
    if (activeContainerTarget) {
      const container = currentCharacter.getContainerAttribute(activeContainerTarget);
      list = container?.containerTraits?.skills || [];
    } else {
      list = currentCharacter.skills || [];
    }
    const matching = list.filter(s => (s.skillId && String(s.skillId).toLowerCase() === baseId) || (s.id && String(s.id).toLowerCase() === baseId));
    return matching.length > 0 ? matching[matching.length - 1].level : 0;
  }

  function populateSkillDropdown() {
    const sel = document.getElementById("skill-dropdown-select");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="">-- Choose Individual Skill from Dropdown (1 CP/lvl) --</option>`;

    const allSkills = BESM4E_RULES.getAllConstituentSkills ? BESM4E_RULES.getAllConstituentSkills() : [];
    const sorted = [...allSkills].sort((a, b) => a.name.localeCompare(b.name));

    sorted.forEach(s => {
      const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
      const alreadyAdded = isSkillOnTarget(s.id);

      // A single-instance skill that was added would not be shown on the skill dropdown!
      if (!isRepeatable && alreadyAdded) {
        return;
      }

      const opt = document.createElement("option");
      opt.value = s.id;
      const repLabel = isRepeatable ? " - Repeatable" : "";
      const grpLabel = s.groupName ? ` (${s.groupName})` : "";
      opt.textContent = `${s.name} [${s.stat}]${grpLabel}${repLabel}`;
      sel.appendChild(opt);
    });

    if (currentVal && Array.from(sel.options).some(o => o.value === currentVal)) {
      sel.value = currentVal;
    } else {
      sel.value = "";
    }
  }

  const btnAddFromDropdown = document.getElementById("btn-add-from-skill-dropdown");
  if (btnAddFromDropdown) {
    btnAddFromDropdown.addEventListener("click", () => {
      const sel = document.getElementById("skill-dropdown-select");
      if (!sel || !sel.value) {
        showToast("Please choose a skill from the dropdown first.");
        return;
      }
      const skillId = sel.value;
      const allSkills = BESM4E_RULES.getAllConstituentSkills ? BESM4E_RULES.getAllConstituentSkills() : [];
      const sDef = allSkills.find(s => s.id === skillId);
      if (!sDef) return;

      const isRepeatable = BESM4E_RULES.isSkillRepeatable(sDef);
      const skillDef = {
        id: sDef.id,
        name: sDef.name,
        stat: sDef.stat,
        groupId: sDef.groupId,
        groupName: sDef.groupName,
        costPerLevel: 1,
        allowMultiple: isRepeatable,
        description: sDef.description
      };

      const targetName = activeContainerTarget ? (currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container") : "Character";

      if (activeContainerTarget) {
        currentCharacter.addContainerTrait(activeContainerTarget, "skills", skillDef, 1);
        showToast(`Added skill "${sDef.name}" (Level 1, 1 CP) to ${targetName}`);
      } else {
        currentCharacter.addSkill(skillDef, 1);
        showToast(`Added skill "${sDef.name}" (Level 1, 1 CP)`);
      }

      renderBuilderSkillGroups();
      renderBuilderAttributes();
      renderDerivedStats();
      renderPointBreakdown();
      saveCurrentCharacter(true);

      renderSkillCatalog();
    });
  }

  function renderSkillCatalog() {
    if (activeContainerTarget && (!currentCharacter || !currentCharacter.getContainerAttribute(activeContainerTarget)?.isContainer)) {
      clearActiveContainerTarget();
    }
    const listEl = document.getElementById("skill-catalog-list");
    listEl.innerHTML = "";
    populateSkillDropdown();
    const query = document.getElementById("skill-search").value.toLowerCase().trim();
    const targetName = activeContainerTarget ? (currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container") : "Character";

    if (currentSkillTierFilter === "individual") {
      // Individual constituent skills view (BESM 4E p. 120: 1 CP / Level)
      const allSkills = BESM4E_RULES.getAllConstituentSkills ? BESM4E_RULES.getAllConstituentSkills() : [];
      const filteredSkills = allSkills.filter(s => {
        const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
        const alreadyAdded = isSkillOnTarget(s.id);
        // A single-instance skill that was added would not be shown on the skill dropdown / individual skills list!
        if (!isRepeatable && alreadyAdded) return false;
        return s.name.toLowerCase().includes(query) ||
               (s.description && s.description.toLowerCase().includes(query)) ||
               (s.groupName && s.groupName.toLowerCase().includes(query)) ||
               (s.specializations && s.specializations.some(sp => sp.toLowerCase().includes(query)));
      });

      if (filteredSkills.length === 0) {
        listEl.innerHTML = `<div class="empty-state">No matching individual constituent skills found.</div>`;
        return;
      }

      filteredSkills.forEach(s => {
        const card = document.createElement("div");
        card.className = "catalog-item-card";
        const specsText = s.specializations && s.specializations.length > 0 ? s.specializations.join(", ") : "";
        const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
        const btnClass = "btn btn-primary btn-sm btn-add-indiv-skill";
        const btnText = isRepeatable ? `+ Add (${s.specializations ? 'Specialized, ' : ''}1 CP/lvl)` : `+ Add (1 CP/lvl)`;

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; margin-bottom: 0.25rem;">
            <div>
              <strong style="color: var(--text-main); font-size: 12pt;">${escapeHtml(s.name)}</strong>
              <button type="button" class="btn-trait-help-popover" data-trait-type="skill" data-trait-id="${s.id}" title="View rules description for ${escapeHtml(s.name)}">?</button>
              <span class="tag-pill">${escapeHtml(s.stat)}</span>
              <span class="tag-pill" style="opacity: 0.7;">${escapeHtml(s.groupName)} Group</span>
              ${isRepeatable ? `<span class="tag-pill" style="color: var(--accent-primary);">Repeatable</span>` : ""}
            </div>
            <button type="button" class="${btnClass}" style="padding: 0.25rem 0.6rem; font-size: 12pt;">
              ${btnText}
            </button>
          </div>
          <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.4; margin-bottom: 0.25rem;">
            ${escapeHtml(s.description)}
          </div>
          ${specsText ? `
            <div style="font-size: 12pt; color: var(--text-dim);">
              <strong>Specializations:</strong> ${escapeHtml(specsText)}
            </div>
          ` : ""}
        `;

        card.querySelector(".btn-add-indiv-skill").addEventListener("click", (e) => {
          e.stopPropagation();
          const skillDef = {
            id: s.id,
            name: s.name,
            stat: s.stat,
            groupId: s.groupId,
            groupName: s.groupName,
            costPerLevel: 1,
            allowMultiple: isRepeatable,
            description: s.description
          };
          if (activeContainerTarget) {
            currentCharacter.addContainerTrait(activeContainerTarget, "skills", skillDef, 1);
            showToast(`Added skill "${s.name}" (Level 1, 1 CP) to ${targetName}`);
          } else {
            currentCharacter.addSkill(skillDef, 1);
            showToast(`Added skill "${s.name}" (Level 1, 1 CP)`);
          }
          renderBuilderSkillGroups();
          renderBuilderAttributes();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);

          // Refresh catalog and skill dropdown so added single-instance skill is removed from view
          renderSkillCatalog();
        });

        listEl.appendChild(card);
      });
      return;
    }

    // Standard Skill Groups view
    const filtered = BESM4E_RULES.skillGroups.filter(s => {
      const matchTier = currentSkillTierFilter === "all" || s.tier === currentSkillTierFilter;
      const matchText = s.name.toLowerCase().includes(query) || 
                        s.description.toLowerCase().includes(query) ||
                        (s.skills && s.skills.some(sk => sk.name.toLowerCase().includes(query) || 
                          sk.description.toLowerCase().includes(query) || 
                          (sk.specializations && sk.specializations.some(sp => sp.toLowerCase().includes(query)))));
      return matchTier && matchText;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No matching standard skill groups found.</div>`;
      return;
    }

    // If searching, show any direct matching individual skills at the top for quick access
    if (query.length >= 2) {
      const allSkills = BESM4E_RULES.getAllConstituentSkills ? BESM4E_RULES.getAllConstituentSkills() : [];
      const matchingIndiv = allSkills.filter(s => {
        const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
        const alreadyAdded = isSkillOnTarget(s.id);
        if (!isRepeatable && alreadyAdded) return false;
        return s.name.toLowerCase().includes(query) || 
               (s.specializations && s.specializations.some(sp => sp.toLowerCase().includes(query)));
      }).slice(0, 6);

      if (matchingIndiv.length > 0) {
        const quickSection = document.createElement("div");
        quickSection.style.cssText = "grid-column: 1 / -1; background: rgba(6, 182, 212, 0.08); border: 1px solid var(--accent-primary); border-radius: var(--radius-md); padding: 0.6rem 0.8rem; margin-bottom: 0.5rem;";
        quickSection.innerHTML = `
          <div style="font-size: 12pt; font-weight: 700; color: var(--accent-primary); margin-bottom: 0.4rem; text-transform: uppercase;">
            ⚡ Quick Add Individual Skills (1 CP/Level):
          </div>
          <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;" class="quick-indiv-skills-list"></div>
        `;
        const qList = quickSection.querySelector(".quick-indiv-skills-list");
        matchingIndiv.forEach(s => {
          const pill = document.createElement("span");
          const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
          const alreadyAdded = isSkillOnTarget(s.id);
          const isLit = !isRepeatable && alreadyAdded;
          const curLvl = alreadyAdded ? getSkillLevelOnTarget(s.id) : 0;
          pill.className = `skill-tag-pill interactive-skill-pill${isLit ? " pill-lit" : ""}`;
          pill.setAttribute("data-skill-id", s.id);
          pill.style.cssText = "padding: 0.25rem 0.5rem; font-size: 12pt;";
          pill.title = isRepeatable
            ? `Click to add ${s.name} individually (Repeatable / Multiple specializations, 1 CP/lvl) to ${targetName}`
            : (alreadyAdded ? `${s.name} is on ${targetName} (Level ${curLvl}) - Click to remove` : `Click to add ${s.name} individually (1 CP/lvl) to ${targetName}`);
          pill.innerHTML = `<strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span> <span class="pill-add-btn">${isLit ? "✓" : "+"}</span>`;

          pill.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!isRepeatable && isSkillOnTarget(s.id)) {
              if (activeContainerTarget) {
                const container = currentCharacter.getContainerAttribute(activeContainerTarget);
                const matching = container?.containerTraits?.skills?.find(x => x.id === s.id || x.skillId === s.id);
                if (matching) {
                  currentCharacter.removeContainerTrait(activeContainerTarget, "skills", matching.id);
                  showToast(`Removed skill "${s.name}" from ${targetName}`);
                }
              } else {
                const matching = currentCharacter.skills.find(x => x.id === s.id || x.skillId === s.id);
                if (matching) {
                  currentCharacter.removeSkill(matching.id);
                  showToast(`Removed skill "${s.name}"`);
                }
              }
              renderBuilderSkillGroups();
              renderBuilderAttributes();
              renderDerivedStats();
              renderPointBreakdown();
              saveCurrentCharacter(true);

              const allMatchingPills = listEl.querySelectorAll(`.interactive-skill-pill[data-skill-id="${s.id}"]`);
              allMatchingPills.forEach(p => {
                p.classList.remove("pill-lit");
                p.title = `Click to add individual skill ${s.name} (1 CP/lvl) to ${targetName}`;
                const btn = p.querySelector(".pill-add-btn");
                if (btn) btn.textContent = "+";
                p.innerHTML = `<strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span> <span class="pill-add-btn">+</span>`;
              });
              populateSkillDropdown();
              return;
            }

            const skillDef = {
              id: s.id,
              name: s.name,
              stat: s.stat,
              groupId: s.groupId,
              groupName: s.groupName,
              costPerLevel: 1,
              allowMultiple: isRepeatable,
              description: s.description
            };
            if (activeContainerTarget) {
              currentCharacter.addContainerTrait(activeContainerTarget, "skills", skillDef, 1);
              showToast(`Added skill "${s.name}" (Level 1, 1 CP) to ${targetName}`);
            } else {
              currentCharacter.addSkill(skillDef, 1);
              showToast(`Added skill "${s.name}" (Level 1, 1 CP)`);
            }
            renderBuilderSkillGroups();
            renderBuilderAttributes();
            renderDerivedStats();
            renderPointBreakdown();
            saveCurrentCharacter(true);

            if (!isRepeatable) {
              const allMatchingPills = listEl.querySelectorAll(`.interactive-skill-pill[data-skill-id="${s.id}"]`);
              allMatchingPills.forEach(p => {
                p.classList.add("pill-lit");
                p.title = `${s.name} is on ${targetName} (Level 1) - Click to remove`;
                const btn = p.querySelector(".pill-add-btn");
                if (btn) btn.textContent = "✓";
                p.innerHTML = `<strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span> <span class="pill-add-btn">✓</span>`;
              });
              populateSkillDropdown();
            } else {
              pill.classList.remove("pill-blink-briefly");
              void pill.offsetWidth;
              pill.classList.add("pill-blink-briefly");
              setTimeout(() => {
                pill.classList.remove("pill-blink-briefly");
                pill.innerHTML = `<strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span> <span class="pill-add-btn">+</span>`;
              }, 750);
            }
          });
          qList.appendChild(pill);
        });
        listEl.appendChild(quickSection);
      }
    }

    filtered.forEach(sg => {
      const card = document.createElement("div");
      card.className = "catalog-item-card";
      const constituentSkills = sg.skills || [];
      const skillsPills = constituentSkills.map(s => {
        const isRepeatable = BESM4E_RULES.isSkillRepeatable(s);
        const alreadyAdded = isSkillOnTarget(s.id);
        const isLit = !isRepeatable && alreadyAdded;
        const curLvl = alreadyAdded ? getSkillLevelOnTarget(s.id) : 0;
        const titleText = isRepeatable
          ? `Click to add ${s.name} (Repeatable / Multiple specializations, 1 CP/lvl) to ${targetName}`
          : (alreadyAdded ? `${s.name} is on ${targetName} (Level ${curLvl}) - Click to remove` : `Click to add individual skill ${s.name} (1 CP/lvl) to ${targetName}`);
        const actionSymbol = isLit ? "✓" : "+";
        const litClass = isLit ? " pill-lit" : "";
        return `<span class="skill-tag-pill interactive-skill-pill${litClass}" data-skill-id="${s.id}" data-group-id="${sg.id}" title="${titleText}"><strong>${escapeHtml(s.name)}</strong> <span class="skill-tag-stat">${s.stat}</span> <button type="button" class="btn-trait-help-popover btn-trait-popover-pill" data-trait-type="skill" data-trait-id="${s.id}" title="View rules for ${escapeHtml(s.name)}">?</button> <span class="pill-add-btn">${actionSymbol}</span></span>`;
      }).join("");

      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
          <div>
            <strong style="color: var(--text-main); font-size: 12pt;">${escapeHtml(sg.name)} Group</strong>
            <button type="button" class="btn-trait-help-popover" data-trait-type="skill_group" data-trait-id="${sg.id}" title="View rules description for ${escapeHtml(sg.name)} Group">?</button>
            <span class="tag-pill" style="color: var(--accent-primary);">${sg.tier.toUpperCase()} • ${sg.costPerLevel} CP/Level</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm btn-add-whole-group" style="padding: 0.25rem 0.6rem; font-size: 12pt;">
            + Add Whole Group
          </button>
        </div>
        <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.4; margin-bottom: 0.5rem;">${escapeHtml(sg.description)}</div>
        ${skillsPills ? `
          <div style="font-size: 12pt; color: var(--text-dim); margin-bottom: 0.25rem; font-weight: 600; text-transform: uppercase;">
            Constituent Skills (${constituentSkills.length}) - <em>click any skill to add individually (1 CP/lvl):</em>
          </div>
          <div class="skill-constituents-wrapper">${skillsPills}</div>
        ` : ""}
      `;

      // Click to add whole skill group
      card.querySelector(".btn-add-whole-group").addEventListener("click", (e) => {
        e.stopPropagation();
        let curLvl = 1;
        if (activeContainerTarget) {
          currentCharacter.addContainerTrait(activeContainerTarget, "skillGroups", sg, 1);
          const container = currentCharacter.getContainerAttribute(activeContainerTarget);
          const existing = container?.containerTraits?.skillGroups?.find(x => x.id === sg.id);
          curLvl = existing ? existing.level : 1;
          showToast(`Added ${sg.name} Skill Group (Level ${curLvl}) to ${targetName}`);
        } else {
          currentCharacter.addSkillGroup(sg, 1);
          const existing = currentCharacter.skillGroups.find(x => x.id === sg.id);
          curLvl = existing ? existing.level : 1;
          showToast(`Added ${sg.name} Skill Group (Level ${curLvl})`);
        }
        renderBuilderSkillGroups();
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);

        const btn = card.querySelector(".btn-add-whole-group");
        if (btn) {
          const origText = btn.textContent;
          btn.textContent = `✓ Added (Lvl ${curLvl})`;
          btn.classList.add("btn-success");
          setTimeout(() => {
            btn.textContent = origText;
            btn.classList.remove("btn-success");
          }, 1200);
        }
      });

      // Interactive constituent skill pills
      card.querySelectorAll(".interactive-skill-pill").forEach(pill => {
        pill.addEventListener("click", (e) => {
          e.stopPropagation();
          const sId = pill.getAttribute("data-skill-id");
          const sDef = constituentSkills.find(s => s.id === sId);
          if (!sDef) return;
          const isRepeatable = BESM4E_RULES.isSkillRepeatable(sDef);

          if (!isRepeatable && isSkillOnTarget(sDef.id)) {
            // Clicking a single-instance skill's pill a second time should *remove* the skill!
            if (activeContainerTarget) {
              const container = currentCharacter.getContainerAttribute(activeContainerTarget);
              const matching = container?.containerTraits?.skills?.find(x => x.id === sDef.id || x.skillId === sDef.id);
              if (matching) {
                currentCharacter.removeContainerTrait(activeContainerTarget, "skills", matching.id);
                showToast(`Removed skill "${sDef.name}" from ${targetName}`);
              }
            } else {
              const matching = currentCharacter.skills.find(x => x.id === sDef.id || x.skillId === sDef.id);
              if (matching) {
                currentCharacter.removeSkill(matching.id);
                showToast(`Removed skill "${sDef.name}"`);
              }
            }
            renderBuilderSkillGroups();
            renderBuilderAttributes();
            renderDerivedStats();
            renderPointBreakdown();
            saveCurrentCharacter(true);

            const allMatchingPills = listEl.querySelectorAll(`.interactive-skill-pill[data-skill-id="${sDef.id}"]`);
            allMatchingPills.forEach(p => {
              p.classList.remove("pill-lit");
              p.title = `Click to add individual skill ${sDef.name} (1 CP/lvl) to ${targetName}`;
              const btn = p.querySelector(".pill-add-btn");
              if (btn) btn.textContent = "+";
              p.innerHTML = `<strong>${escapeHtml(sDef.name)}</strong> <span class="skill-tag-stat">${sDef.stat}</span> <span class="pill-add-btn">+</span>`;
            });
            populateSkillDropdown();
            return;
          }

          const skillDef = {
            id: sDef.id,
            name: sDef.name,
            stat: sDef.stat,
            groupId: sg.id,
            groupName: sg.name,
            costPerLevel: 1,
            allowMultiple: isRepeatable,
            description: sDef.description
          };
          if (activeContainerTarget) {
            currentCharacter.addContainerTrait(activeContainerTarget, "skills", skillDef, 1);
            showToast(`Added skill "${sDef.name}" (Level 1, 1 CP) to ${targetName}`);
          } else {
            currentCharacter.addSkill(skillDef, 1);
            showToast(`Added skill "${sDef.name}" (Level 1, 1 CP)`);
          }
          renderBuilderSkillGroups();
          renderBuilderAttributes();
          renderDerivedStats();
          renderPointBreakdown();
          saveCurrentCharacter(true);

          if (!isRepeatable) {
            // Single-instance skill: LIGHT UP!
            const allMatchingPills = listEl.querySelectorAll(`.interactive-skill-pill[data-skill-id="${sDef.id}"]`);
            allMatchingPills.forEach(p => {
              p.classList.add("pill-lit");
              p.title = `${sDef.name} is on ${targetName} (Level 1) - Click to remove`;
              const btn = p.querySelector(".pill-add-btn");
              if (btn) btn.textContent = "✓";
              p.innerHTML = `<strong>${escapeHtml(sDef.name)}</strong> <span class="skill-tag-stat">${sDef.stat}</span> <span class="pill-add-btn">✓</span>`;
            });
            populateSkillDropdown();
          } else {
            // Repeatable skill: BLINK BRIEFLY!
            pill.classList.remove("pill-blink-briefly");
            void pill.offsetWidth;
            pill.classList.add("pill-blink-briefly");
            setTimeout(() => {
              pill.classList.remove("pill-blink-briefly");
              pill.innerHTML = `<strong>${escapeHtml(sDef.name)}</strong> <span class="skill-tag-stat">${sDef.stat}</span> <span class="pill-add-btn">+</span>`;
            }, 750);
          }
        });
      });

      listEl.appendChild(card);
    });
  }

  // Custom Skill or Skill Group setup
  const customSkillKind = document.getElementById("custom-skill-kind");
  const customGroupFields = document.getElementById("custom-skill-group-fields");
  const customIndivFields = document.getElementById("custom-skill-individual-fields");
  if (customSkillKind && customGroupFields && customIndivFields) {
    customSkillKind.addEventListener("change", () => {
      if (customSkillKind.value === "group") {
        customGroupFields.style.display = "grid";
        customIndivFields.style.display = "none";
        document.getElementById("btn-save-custom-skill").textContent = "Add Custom Skill Group";
      } else {
        customGroupFields.style.display = "none";
        customIndivFields.style.display = "grid";
        document.getElementById("btn-save-custom-skill").textContent = "Add Custom Skill";
      }
    });
  }

  // Custom Skill or Skill Group creation
  document.getElementById("btn-save-custom-skill").addEventListener("click", () => {
    const name = document.getElementById("custom-skill-name").value.trim();
    if (!name) {
      showAppAlert("Please enter a name for the custom skill or skill group.", "Input Required");
      return;
    }
    const kind = customSkillKind ? customSkillKind.value : "skill";
    const desc = document.getElementById("custom-skill-desc").value.trim();
    const targetName = activeContainerTarget ? (currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container") : "Character";

    if (kind === "skill") {
      const stat = document.getElementById("custom-skill-stat").value;
      const rank = parseInt(document.getElementById("custom-indiv-skill-rank").value, 10) || 1;
      const spec = document.getElementById("custom-skill-spec").value.trim();
      const customSkillDef = {
        id: "custom_sk_" + Date.now(),
        name,
        stat,
        level: Math.min(6, rank),
        costPerLevel: 1,
        specialization: spec,
        description: desc
      };

      if (activeContainerTarget) {
        currentCharacter.addContainerTrait(activeContainerTarget, "skills", customSkillDef, rank, name, desc, spec);
        showToast(`Added custom skill "${name}" to ${targetName}`);
      } else {
        currentCharacter.addSkill(customSkillDef, rank, spec);
        showToast(`Added custom skill "${name}"`);
      }
    } else {
      const tier = document.getElementById("custom-skill-tier").value;
      const rank = parseInt(document.getElementById("custom-skill-rank").value, 10) || 1;
      const costPerLevel = tier === "background" ? 1 : (tier === "field" ? 2 : 3);

      const customSgDef = {
        id: "custom_sg_" + Date.now(),
        name,
        tier,
        costPerLevel,
        maxLevel: 6,
        description: desc
      };

      if (activeContainerTarget) {
        currentCharacter.addContainerTrait(activeContainerTarget, "skillGroups", customSgDef, rank);
        showToast(`Added custom skill group "${name}" to ${targetName}`);
      } else {
        currentCharacter.addSkillGroup(customSgDef, rank);
        showToast(`Added custom skill group "${name}"`);
      }
    }

    renderBuilderSkillGroups();
    renderBuilderAttributes();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);

    // Reset inputs for another custom skill
    document.getElementById("custom-skill-name").value = "";
    document.getElementById("custom-skill-desc").value = "";
    const specEl = document.getElementById("custom-skill-spec");
    if (specEl) specEl.value = "";
    const rankEl = document.getElementById("custom-indiv-skill-rank");
    if (rankEl) rankEl.value = "1";
    const groupRankEl = document.getElementById("custom-skill-rank");
    if (groupRankEl) groupRankEl.value = "1";

    const saveBtn = document.getElementById("btn-save-custom-skill");
    if (saveBtn) {
      const origText = saveBtn.textContent;
      saveBtn.textContent = "✓ Added!";
      saveBtn.classList.add("btn-success");
      setTimeout(() => {
        saveBtn.textContent = origText;
        saveBtn.classList.remove("btn-success");
      }, 1200);
    }
  });

  // 3. Add Defect Modal (Table 14)
  document.getElementById("btn-add-defect").addEventListener("click", () => {
    clearActiveContainerTarget();
    renderDefectCatalog();
    openModal("modal-add-defect");
  });

  document.getElementById("defect-category-filters").querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("defect-category-filters").querySelectorAll("button").forEach(b => {
        b.classList.remove("btn-primary", "active-filter");
        b.classList.add("btn-secondary");
      });
      btn.classList.remove("btn-secondary");
      btn.classList.add("btn-primary", "active-filter");
      currentDefectFilter = btn.getAttribute("data-cat");
      renderDefectCatalog();
    });
  });

  document.getElementById("defect-search").addEventListener("input", renderDefectCatalog);

  function renderDefectCatalog() {
    if (activeContainerTarget && (!currentCharacter || !currentCharacter.getContainerAttribute(activeContainerTarget)?.isContainer)) {
      clearActiveContainerTarget();
    }
    const listEl = document.getElementById("defect-catalog-list");
    listEl.innerHTML = "";
    const query = document.getElementById("defect-search").value.toLowerCase().trim();

    const filtered = BESM4E_RULES.defects.filter(d => {
      const matchCat = currentDefectFilter === "all" || d.category === currentDefectFilter;
      const matchDetail = (d.detailLabel && d.detailLabel.toLowerCase().includes(query)) ||
                          (d.detailPlaceholder && d.detailPlaceholder.toLowerCase().includes(query));
      const cleanQuery = query.replace(/[-\s]/g, "");
      const cleanName = (d.name || "").toLowerCase().replace(/[-\s]/g, "");
      const matchText = d.name.toLowerCase().includes(query) || (cleanQuery.length > 0 && cleanName.includes(cleanQuery)) || d.description.toLowerCase().includes(query) || matchDetail;
      return matchCat && matchText;
    });

    filtered.sort((a, b) => (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base", numeric: true }));

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No matching standard defects found.</div>`;
      return;
    }

    filtered.forEach(defect => {
      const hasDetail = !!defect.detailLabel;

      const card = document.createElement("div");
      card.className = "catalog-item-card catalog-fullwidth-card";
      card.innerHTML = `
        <div class="catalog-card-header">
          <div class="catalog-card-title-group">
            <strong class="catalog-card-title">${escapeHtml(defect.name)}</strong>
            <button type="button" class="btn-trait-help-popover" data-trait-type="defect" data-trait-id="${defect.id}" title="View rules description for ${escapeHtml(defect.name)}">?</button>
            <span class="tag-pill">${escapeHtml(defect.category)}</span>
          </div>
          <div class="catalog-card-action-group">
            <span class="refund-badge">+${defect.refundPerRank} CP Refund / Rank</span>
            <button type="button" class="btn btn-primary btn-sm btn-catalog-add-defect" style="font-size: 12pt; white-space: nowrap;">
              + Add "${escapeHtml(defect.name)}"
            </button>
          </div>
        </div>

        <div class="catalog-card-desc">${escapeHtml(defect.description)}</div>

        ${hasDetail ? `
          <div class="catalog-detail-control-row">
            <label class="catalog-control-label">${escapeHtml(defect.detailLabel)}:</label>
            <input type="text" class="catalog-defect-detail-input form-control" placeholder="${escapeHtml(defect.detailPlaceholder || 'Enter details (e.g. Bane substance, Nemesis)...')}" style="flex: 1 1 200px; font-size: 12pt; background: var(--bg-card); color: var(--text-main);">
          </div>
        ` : ""}
      `;

      function commitAddDefect() {
        const det = hasDetail ? (card.querySelector(".catalog-defect-detail-input")?.value.trim() || "") : "";
        if (activeContainerTarget) {
          currentCharacter.addContainerTrait(activeContainerTarget, "defects", defect, 1, null, null, "", "", det);
          const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
          showToast(`Added defect "${defect.name}${det ? ` [${det}]` : ""}" to ${cName}`);
          clearActiveContainerTarget();
        } else {
          currentCharacter.addDefect(defect, 1, null, det);
          showToast(`Added defect "${defect.name}${det ? ` [${det}]` : ""}"`);
        }
        renderBuilderDefects();
        renderBuilderAttributes();
        renderDerivedStats();
        renderPointBreakdown();
        saveCurrentCharacter(true);
        closeModal("modal-add-defect");
      }

      function updateAddButtonLabel() {
        const addBtn = card.querySelector(".btn-catalog-add-defect");
        if (!addBtn) return;
        const det = hasDetail ? (card.querySelector(".catalog-defect-detail-input")?.value.trim() || "") : "";
        let lbl = defect.name;
        if (det) {
          lbl += ` [${det}]`;
        }
        addBtn.textContent = `+ Add "${lbl}"`;
      }

      const detInput = card.querySelector(".catalog-defect-detail-input");
      if (detInput) {
        detInput.addEventListener("click", e => e.stopPropagation());
        detInput.addEventListener("input", () => {
          updateAddButtonLabel();
        });
        detInput.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            commitAddDefect();
          }
        });
      }

      const addBtn = card.querySelector(".btn-catalog-add-defect");
      if (addBtn) {
        addBtn.addEventListener("click", e => {
          e.stopPropagation();
          commitAddDefect();
        });
      }

      listEl.appendChild(card);
    });
  }

  // Custom Defect creation
  document.getElementById("btn-save-custom-defect").addEventListener("click", () => {
    const name = document.getElementById("custom-defect-name").value.trim();
    if (!name) {
      showAppAlert("Please enter a custom defect name.", "Input Required");
      return;
    }
    const cat = document.getElementById("custom-defect-category").value;
    const rank = parseInt(document.getElementById("custom-defect-rank").value, 10) || 1;
    const desc = document.getElementById("custom-defect-desc").value.trim();
    const refundPerRank = cat === "lesser" ? 1 : (cat === "greater" ? 2 : 3);

    const customDefDef = {
      id: "custom_def_" + Date.now(),
      name,
      category: cat,
      refundPerRank,
      maxRank: 3,
      description: desc
    };

    if (activeContainerTarget) {
      currentCharacter.addContainerTrait(activeContainerTarget, "defects", customDefDef, rank, name, desc);
      const cName = currentCharacter.getContainerAttribute(activeContainerTarget)?.name || "Container";
      showToast(`Added custom defect "${name}" to ${cName}`);
      clearActiveContainerTarget();
    } else {
      currentCharacter.addDefect(customDefDef, rank, desc);
      showToast(`Added custom defect "${name}"`);
    }

    renderBuilderDefects();
    renderBuilderAttributes();
    renderDerivedStats();
    renderPointBreakdown();
    saveCurrentCharacter(true);
    closeModal("modal-add-defect");
    showToast(`Added custom defect "${name}"`);
  });

  // ========================================================================
  // Template / Archetype Loader Modal (Races, Classes, Full Archetypes)
  // ========================================================================
  let activeTemplateTab = "races";
  let activeTemplateCategory = "all";
  let activeTemplateSearch = "";

  function openTemplatesModal(tab = "races") {
    activeTemplateTab = tab;
    activeTemplateCategory = "all";
    activeTemplateSearch = "";
    const searchInput = document.getElementById("template-search-input");
    if (searchInput) searchInput.value = "";

    document.querySelectorAll(".template-tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-template-tab") === tab);
    });

    renderTemplateFilterPills();
    renderTemplateCatalog();
    openModal("modal-templates");
  }

  const btnLoadTemplate = document.getElementById("btn-load-template");
  if (btnLoadTemplate) {
    btnLoadTemplate.addEventListener("click", () => {
      openTemplatesModal("races");
    });
  }

  const btnBrowseRaces = document.getElementById("btn-browse-races");
  if (btnBrowseRaces) {
    btnBrowseRaces.addEventListener("click", () => {
      openTemplatesModal("races");
    });
  }

  const btnBrowseClasses = document.getElementById("btn-browse-classes");
  if (btnBrowseClasses) {
    btnBrowseClasses.addEventListener("click", () => {
      openTemplatesModal("classes");
    });
  }

  // Template Mode Tab Clicks
  document.querySelectorAll(".template-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-template-tab") || "races";
      activeTemplateTab = tab;
      activeTemplateCategory = "all";
      activeTemplateSearch = "";
      const searchInput = document.getElementById("template-search-input");
      if (searchInput) searchInput.value = "";

      document.querySelectorAll(".template-tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      renderTemplateFilterPills();
      renderTemplateCatalog();
    });
  });

  const templateSearchInput = document.getElementById("template-search-input");
  if (templateSearchInput) {
    templateSearchInput.addEventListener("input", (e) => {
      activeTemplateSearch = (e.target.value || "").trim().toLowerCase();
      renderTemplateCatalog();
    });
  }

  function renderTemplateFilterPills() {
    const pillsContainer = document.getElementById("archetype-genre-pills");
    const introEl = document.getElementById("template-modal-intro");
    const searchInput = document.getElementById("template-search-input");
    if (!pillsContainer) return;

    let categories = [];
    if (activeTemplateTab === "races") {
      categories = [
        { id: "all", label: "All Races (26)" },
        { id: "fantasy", label: "🐉 Fantasy & Myth" },
        { id: "supernatural", label: "⛩️ Supernatural & Spirit" },
        { id: "alien", label: "👽 Alien & Sci-Fi" },
        { id: "beast", label: "🐺 Beast & Lycan" },
        { id: "undead", label: "💀 Undead & Constructs" },
        { id: "human", label: "👤 Human" }
      ];
      if (introEl) {
        introEl.textContent = "Select a Race Template to apply species-specific biological, mystical, or mechanical traits and stat adjustments to your character.";
      }
      if (searchInput) {
        searchInput.placeholder = "🔍 Search 26 race templates by name, concept, powers...";
      }
    } else if (activeTemplateTab === "classes") {
      categories = [
        { id: "all", label: "All Classes (25)" },
        { id: "action", label: "🥋 Action & Martial" },
        { id: "magic", label: "✨ Magic & Spiritual" },
        { id: "street", label: "🕶️ Street & Rogue" },
        { id: "tech", label: "🤖 Tech & Pilot" },
        { id: "social", label: "🏙️ Social & Civilian" }
      ];
      if (introEl) {
        introEl.textContent = "Select a Class Template to apply professional training, skill packages, equipment, and combat capabilities to your character.";
      }
      if (searchInput) {
        searchInput.placeholder = "🔍 Search 25 class templates by name, concept, skills, powers...";
      }
    } else {
      categories = [
        { id: "all", label: "All Archetypes (16)" },
        { id: "action", label: "🥋 Action & Martial" },
        { id: "magic", label: "✨ Magic & Fantasy" },
        { id: "supernatural", label: "⛩️ Supernatural" },
        { id: "scifi", label: "🤖 Sci-Fi & Mecha" },
        { id: "modern", label: "🏙️ Modern & School" }
      ];
      if (introEl) {
        introEl.textContent = "Choose an archetype preset to jumpstart your character creation. Loading a preset populates stats, attributes, skill groups, attacks, and defects balanced to BESM 4E rules.";
      }
      if (searchInput) {
        searchInput.placeholder = "🔍 Search 16 anime archetypes by name, concept, genre, or powers...";
      }
    }

    pillsContainer.innerHTML = categories.map(cat => `
      <button type="button" class="btn btn-sm btn-secondary archetype-filter-btn ${cat.id === activeTemplateCategory ? 'active' : ''}" data-category="${cat.id}">
        ${cat.label}
      </button>
    `).join("");

    pillsContainer.querySelectorAll(".archetype-filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        pillsContainer.querySelectorAll(".archetype-filter-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        activeTemplateCategory = btn.getAttribute("data-category") || "all";
        renderTemplateCatalog();
      });
    });
  }

  function matchesArchetypeCategory(tmpl, cat) {
    return matchesTemplateCategory(tmpl, cat, "archetypes");
  }

  function matchesTemplateCategory(tmpl, cat, tab) {
    if (cat === "all") return true;
    if (tab === "races") {
      if (cat === "fantasy") return tmpl.category === "fantasy";
      if (cat === "supernatural") return tmpl.category === "supernatural" || tmpl.category === "spirit";
      if (cat === "alien") return tmpl.category === "alien" || tmpl.category === "scifi";
      if (cat === "beast") return tmpl.category === "beast";
      if (cat === "undead") return tmpl.category === "undead";
      if (cat === "human") return tmpl.category === "human";
      return tmpl.category === cat;
    } else if (tab === "classes") {
      if (cat === "action") return tmpl.category === "action";
      if (cat === "magic") return tmpl.category === "magic";
      if (cat === "street") return tmpl.category === "street";
      if (cat === "tech") return tmpl.category === "tech";
      if (cat === "social") return tmpl.category === "social";
      return tmpl.category === cat;
    } else {
      if (cat === "action") return tmpl.category === "action" || tmpl.category === "cyberpunk";
      if (cat === "magic") return tmpl.category === "magic" || tmpl.category === "fantasy";
      if (cat === "supernatural") return tmpl.category === "supernatural";
      if (cat === "scifi") return tmpl.category === "scifi" || tmpl.category === "cyberpunk";
      if (cat === "modern") return tmpl.category === "modern" || tmpl.category === "adventurer";
      return tmpl.category === cat;
    }
  }

  function getTemplateCategoryBadge(tmpl, tab) {
    if (tab === "races") {
      switch (tmpl.category) {
        case "human": return "👤 Baseline Mortal";
        case "fantasy": return "🐉 Fantasy & Myth";
        case "supernatural": return "⛩️ Supernatural";
        case "spirit": return "👻 Ethereal Spirit";
        case "alien": return "👽 Alien Species";
        case "scifi": return "🤖 Cyber / Synthetic";
        case "beast": return "🐺 Beast / Lycan";
        case "undead": return "💀 Undead Being";
        default: return "🐾 Race Template";
      }
    } else if (tab === "classes") {
      switch (tmpl.category) {
        case "action": return "🥋 Action & Combat";
        case "magic": return "✨ Magic & Spirit";
        case "street": return "🕶️ Rogue & Street";
        case "tech": return "🤖 Tech & Engineer";
        case "social": return "🏙️ Social Calling";
        default: return "⚔️ Class Template";
      }
    } else {
      switch (tmpl.category) {
        case "action": return "🥋 Action & Martial";
        case "magic": return "✨ Magic & Fantasy";
        case "fantasy": return "🐉 High Fantasy";
        case "supernatural": return "⛩️ Supernatural";
        case "scifi": return "🤖 Sci-Fi & Mecha";
        case "cyberpunk": return "🥷 Cyberpunk";
        case "modern": return "🏙️ Modern & School";
        case "adventurer": return "🐾 Creature Tamer";
        default: return "🌟 Heroic Archetype";
      }
    }
  }

  function renderTemplateCatalog() {
    const listEl = document.getElementById("template-catalog-list");
    if (!listEl) return;
    listEl.innerHTML = "";

    let allTemplates = [];
    if (activeTemplateTab === "races") {
      allTemplates = [...(BESM4E_RULES.raceTemplates || [])].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (activeTemplateTab === "classes") {
      allTemplates = [...(BESM4E_RULES.classTemplates || [])].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else {
      allTemplates = [...(BESM4E_RULES.templates || [])].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }

    const matching = allTemplates.filter(tmpl => {
      const matchCat = matchesTemplateCategory(tmpl, activeTemplateCategory, activeTemplateTab);
      if (!matchCat) return false;

      if (!activeTemplateSearch) return true;
      const haystack = [
        tmpl.name,
        tmpl.concept,
        tmpl.category,
        tmpl.gear || "",
        ...(tmpl.attributes || []).map(a => (a.name || a.id) + " " + (a.customDesc || "")),
        ...(tmpl.weapons || []).map(w => w.name + " " + (w.notes || "")),
        ...(tmpl.skillGroups || []).map(s => s.name || s.id),
        ...(tmpl.defects || []).map(d => (d.name || d.id) + " " + (d.customDesc || ""))
      ].join(" ").toLowerCase();

      return haystack.includes(activeTemplateSearch);
    });

    const countBadge = document.getElementById("archetype-count-badge");
    if (countBadge) {
      countBadge.textContent = matching.length;
    }

    if (matching.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state" style="padding: 2.5rem; text-align: center; color: var(--text-muted); font-size: 12pt;">
          No templates found matching "${escapeHtml(activeTemplateSearch)}".<br/>Try searching for other keywords or selecting a different category above.
        </div>
      `;
      return;
    }

    matching.forEach(tmpl => {
      const card = document.createElement("div");
      card.className = "archetype-card";

      if (activeTemplateTab === "races") {
        // Race Card Rendering
        const statPills = [];
        if (tmpl.stats) {
          if (tmpl.stats.body) statPills.push(`<span class="archetype-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1);">💪 +${tmpl.stats.body} Body</span>`);
          if (tmpl.stats.mind) statPills.push(`<span class="archetype-pill" style="color: #06b6d4; border-color: rgba(6, 182, 212, 0.3); background: rgba(6, 182, 212, 0.1);">🧠 +${tmpl.stats.mind} Mind</span>`);
          if (tmpl.stats.soul) statPills.push(`<span class="archetype-pill" style="color: #a855f7; border-color: rgba(168, 85, 247, 0.3); background: rgba(168, 85, 247, 0.1);">✨ +${tmpl.stats.soul} Soul</span>`);
        }

        const attrPills = (tmpl.attributes || []).map(a => `
          <span class="archetype-pill archetype-pill-attr" title="${escapeHtml(a.customDesc || a.name)}">
            ⭐ ${escapeHtml(a.name.replace(/ \(.*\)/, ''))} ${a.level || 1}
          </span>
        `).join("");

        const weaponPills = (tmpl.weapons || []).map(w => `
          <span class="archetype-pill archetype-pill-weapon" title="Range: ${escapeHtml(w.range || 'Melee')} | Attack: ${escapeHtml(w.attackType || 'attack')}">
            ⚔️ ${escapeHtml(w.name)} (Lvl ${w.level || 1})
          </span>
        `).join("");

        const defectPills = (tmpl.defects || []).map(d => `
          <span class="archetype-pill archetype-pill-defect" title="${escapeHtml(d.customDesc || d.name)}">
            ⚠️ ${escapeHtml((d.name || d.id).replace(/ \(.*\)/, ''))} ${d.rank > 1 ? `Rank ${d.rank}` : ''}
          </span>
        `).join("");

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap;">
            <div>
              <div style="font-weight: 700; font-size: 1.15rem; color: var(--accent-primary); margin-bottom: 0.2rem;">
                ${escapeHtml(tmpl.name)}
              </div>
              <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.4;">
                ${escapeHtml(tmpl.concept)}
              </div>
            </div>
            <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
              <span class="tag-pill" style="font-size: 12pt; font-weight: 600;">${getTemplateCategoryBadge(tmpl, "races")}</span>
              <span class="tag-pill" style="color: var(--accent-primary); font-size: 12pt; font-weight: 700;">${tmpl.points === 0 ? '0 CP (Baseline)' : `+${tmpl.points} CP`}</span>
            </div>
          </div>

          <div class="archetype-pills-row">
            ${statPills.join("")}
            ${attrPills}
            ${weaponPills}
            ${defectPills}
          </div>

          <div style="display: flex; justify-content: flex-end; align-items: center; margin-top: 0.25rem;">
            <button type="button" class="btn btn-primary btn-sm btn-apply-race-action" data-id="${tmpl.id}">
              🐾 Apply Race Template
            </button>
          </div>
        `;

        card.addEventListener("click", (e) => {
          showAppConfirm(
            `Apply the "${tmpl.name}" race template (${tmpl.points === 0 ? '0 CP' : `+${tmpl.points} CP`})?\n\nThis will clear any previously selected race template choices, keep your class and custom traits, and apply "${tmpl.name}" to ${currentCharacter.name || 'your character'}.`,
            () => {
            currentCharacter.applyRaceTemplate(tmpl.id);
            refreshAll();
            saveCurrentCharacter(true);
              closeModal("modal-templates");
              showToast(`Applied Race Template: ${tmpl.name} (${tmpl.points === 0 ? '0 CP' : `+${tmpl.points} CP`})`);
            },
            null,
            { title: "🐾 Apply Race Template", confirmText: "Apply Template", confirmClass: "btn-primary" }
          );
        });
      } else if (activeTemplateTab === "classes") {
        // Class Card Rendering
        const statPills = [];
        if (tmpl.stats) {
          if (tmpl.stats.body) statPills.push(`<span class="archetype-pill" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1);">💪 +${tmpl.stats.body} Body</span>`);
          if (tmpl.stats.mind) statPills.push(`<span class="archetype-pill" style="color: #06b6d4; border-color: rgba(6, 182, 212, 0.3); background: rgba(6, 182, 212, 0.1);">🧠 +${tmpl.stats.mind} Mind</span>`);
          if (tmpl.stats.soul) statPills.push(`<span class="archetype-pill" style="color: #a855f7; border-color: rgba(168, 85, 247, 0.3); background: rgba(168, 85, 247, 0.1);">✨ +${tmpl.stats.soul} Soul</span>`);
        }

        const skillPills = (tmpl.skillGroups || []).map(sg => `
          <span class="archetype-pill archetype-pill-skill">
            📚 ${escapeHtml(sg.name || sg.id)} ${sg.level || 1}
          </span>
        `).join("");

        const attrPills = (tmpl.attributes || []).map(a => `
          <span class="archetype-pill archetype-pill-attr" title="${escapeHtml(a.customDesc || a.name)}">
            ⭐ ${escapeHtml(a.name.replace(/ \(.*\)/, ''))} ${a.level || 1}
          </span>
        `).join("");

        const weaponPills = (tmpl.weapons || []).map(w => `
          <span class="archetype-pill archetype-pill-weapon" title="Range: ${escapeHtml(w.range || 'Melee')} | Attack: ${escapeHtml(w.attackType || 'attack')}">
            ⚔️ ${escapeHtml(w.name)} (Lvl ${w.level || 1})
          </span>
        `).join("");

        const defectPills = (tmpl.defects || []).map(d => `
          <span class="archetype-pill archetype-pill-defect" title="${escapeHtml(d.customDesc || d.name)}">
            ⚠️ ${escapeHtml((d.name || d.id).replace(/ \(.*\)/, ''))} ${d.rank > 1 ? `Rank ${d.rank}` : ''}
          </span>
        `).join("");

        const gearPill = tmpl.gear ? `
          <span class="archetype-pill" style="color: var(--text-main); border-color: var(--border-subtle); background: var(--bg-surface);" title="${escapeHtml(tmpl.gear)}">
            🎒 Gear: ${escapeHtml(tmpl.gear.length > 50 ? tmpl.gear.slice(0, 48) + '...' : tmpl.gear)}
          </span>
        ` : "";

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap;">
            <div>
              <div style="font-weight: 700; font-size: 1.15rem; color: var(--accent-primary); margin-bottom: 0.2rem;">
                ${escapeHtml(tmpl.name)}
              </div>
              <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.4;">
                ${escapeHtml(tmpl.concept)}
              </div>
            </div>
            <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
              <span class="tag-pill" style="font-size: 12pt; font-weight: 600;">${getTemplateCategoryBadge(tmpl, "classes")}</span>
              <span class="tag-pill" style="color: var(--accent-primary); font-size: 12pt; font-weight: 700;">+${tmpl.points} CP</span>
            </div>
          </div>

          <div class="archetype-pills-row">
            ${statPills.join("")}
            ${skillPills}
            ${attrPills}
            ${weaponPills}
            ${defectPills}
            ${gearPill}
          </div>

          <div style="display: flex; justify-content: flex-end; align-items: center; margin-top: 0.25rem;">
            <button type="button" class="btn btn-primary btn-sm btn-apply-class-action" data-id="${tmpl.id}">
              ⚔️ Apply Class Template
            </button>
          </div>
        `;

        card.addEventListener("click", (e) => {
          showAppConfirm(
            `Apply the "${tmpl.name}" class template (+${tmpl.points} CP)?\n\nThis will clear any previously selected class template choices, keep your race and custom traits, and apply "${tmpl.name}" to ${currentCharacter.name || 'your character'}.`,
            () => {
            currentCharacter.applyClassTemplate(tmpl.id);
            refreshAll();
            saveCurrentCharacter(true);
              closeModal("modal-templates");
              showToast(`Applied Class Template: ${tmpl.name} (+${tmpl.points} CP)`);
            },
            null,
            { title: "⚔️ Apply Class Template", confirmText: "Apply Template", confirmClass: "btn-primary" }
          );
        });
      } else {
        // Full Archetype Card Rendering
        const b = tmpl.stats.body || 0;
        const m = tmpl.stats.mind || 0;
        const s = tmpl.stats.soul || 0;
        const cv = Math.floor((b + m + s) / 3);
        const toughAttr = (tmpl.attributes || []).find(a => a.id === "tough");
        const toughLvl = toughAttr ? (toughAttr.level || 0) : 0;
        const hp = (b + s) * 5 + (toughLvl * 10);
        const energisedAttr = (tmpl.attributes || []).find(a => a.id === "energised");
        const energisedLvl = energisedAttr ? (energisedAttr.level || 0) : 0;
        const ep = (m + s) * 5 + (energisedLvl * 10);

        const attrPills = (tmpl.attributes || []).slice(0, 5).map(a => `
          <span class="archetype-pill archetype-pill-attr" title="${escapeHtml(a.customDesc || a.name)}">
            ⭐ ${escapeHtml(a.name.replace(/ \(.*\)/, ''))} ${a.level || 1}
          </span>
        `).join("");

        const weaponPills = (tmpl.weapons || []).map(w => `
          <span class="archetype-pill archetype-pill-weapon" title="Range: ${escapeHtml(w.range || 'Melee')} | Attack: ${escapeHtml(w.attackType || 'attack')}">
            ⚔️ ${escapeHtml(w.name)} (Lvl ${w.level || 1})
          </span>
        `).join("");

        const skillPills = (tmpl.skillGroups || []).map(sg => `
          <span class="archetype-pill archetype-pill-skill">
            📚 ${escapeHtml(sg.name || sg.id)} ${sg.level || 1}
          </span>
        `).join("");

        const defectPills = (tmpl.defects || []).slice(0, 3).map(d => `
          <span class="archetype-pill archetype-pill-defect" title="${escapeHtml(d.customDesc || d.name)}">
            ⚠️ ${escapeHtml((d.name || d.id).replace(/ \(.*\)/, ''))}
          </span>
        `).join("");

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap;">
            <div>
              <div style="font-weight: 700; font-size: 1.15rem; color: var(--accent-primary); margin-bottom: 0.2rem;">
                ${escapeHtml(tmpl.name)}
              </div>
              <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.4;">
                ${escapeHtml(tmpl.concept)}
              </div>
            </div>
            <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap;">
              <span class="tag-pill" style="font-size: 12pt; font-weight: 600;">${getTemplateCategoryBadge(tmpl, "archetypes")}</span>
              <span class="tag-pill" style="color: var(--accent-primary); font-size: 12pt; font-weight: 700;">${tmpl.tier.toUpperCase()} • ${tmpl.points} CP</span>
            </div>
          </div>

          <div class="archetype-stats-ribbon">
            <div class="archetype-stat-item">
              <span class="archetype-stat-label" style="color: #ef4444;">BOD:</span>
              <span class="archetype-stat-val">${b}</span>
            </div>
            <div class="archetype-stat-item">
              <span class="archetype-stat-label" style="color: #06b6d4;">MND:</span>
              <span class="archetype-stat-val">${m}</span>
            </div>
            <div class="archetype-stat-item">
              <span class="archetype-stat-label" style="color: #a855f7;">SOL:</span>
              <span class="archetype-stat-val">${s}</span>
            </div>
            <div class="archetype-stat-item" style="margin-left: 0.5rem; opacity: 0.9;">
              <span class="archetype-stat-label">CV:</span>
              <span class="archetype-stat-val">${cv}</span>
            </div>
            <div class="archetype-stat-item" style="opacity: 0.9;">
              <span class="archetype-stat-label">HP:</span>
              <span class="archetype-stat-val">${hp}</span>
            </div>
            <div class="archetype-stat-item" style="opacity: 0.9;">
              <span class="archetype-stat-label">EP:</span>
              <span class="archetype-stat-val">${ep}</span>
            </div>
          </div>

          <div class="archetype-pills-row">
            ${weaponPills}
            ${attrPills}
            ${skillPills}
            ${defectPills}
          </div>

          <div style="display: flex; justify-content: flex-end; align-items: center; margin-top: 0.25rem;">
            <button type="button" class="btn btn-primary btn-sm btn-load-archetype-action" data-id="${tmpl.id}">
              ✨ Load Archetype Preset
            </button>
          </div>
        `;

        card.addEventListener("click", (e) => {
          confirmSaveBeforeLoad(
            () => {
              currentCharacter.loadTemplate(tmpl.id);
              refreshAll();
              saveCurrentCharacter(true);
              closeModal("modal-templates");
              showToast(`Loaded archetype "${tmpl.name}" (replaced currently added options)`);
            },
            () => {
              // Cancelled
            }
          );
        });
      }

      listEl.appendChild(card);
    });
  }

  // ========================================================================
  // Printable Character Sheet Rendering
  // ========================================================================
  function renderPrintSheet() {
    const container = document.getElementById("print-sheet-content");
    if (!container || !currentCharacter) return;

    const derived = currentCharacter.getDerived();
    const pt = currentCharacter.getPointBreakdown();

    const formatPrintWeaponMods = (mods) => {
      if (!mods || mods === "None") return "";
      if (Array.isArray(mods)) {
        if (mods.length === 0) return "";
        return mods.map(m => {
          if (typeof m === "string") return m;
          const desc = m.description ? ` [${m.description}]` : "";
          const rk = m.rank ? ` (Rk ${m.rank})` : "";
          return `${m.name || m.id}${desc}${rk}`;
        }).join(", ");
      }
      return String(mods);
    };

    let html = `
      <div class="sheet-header-grid" style="box-sizing: border-box; padding-right: 8px;">
        <div>
          <h1 style="font-size: 1.6rem; font-weight: 800; text-transform: uppercase; margin: 0 0 0.1rem 0; line-height: 1.1;">
            ${escapeHtml(currentCharacter.name || "Untitled Character")}
          </h1>
          <div style="font-size: 12pt; color: var(--text-muted); font-weight: 600; line-height: 1.2;">
            ${escapeHtml(currentCharacter.concept || "No Concept Specified")}
          </div>
          <div style="font-size: 12pt; color: var(--text-dim); margin-top: 0.1rem; line-height: 1.2;">
            Player: ${escapeHtml(currentCharacter.player || "N/A")} | Campaign: ${escapeHtml(currentCharacter.campaign || "N/A")}
          </div>
        </div>
        <div style="text-align: right; box-sizing: border-box; padding-right: 8px; line-height: 1.2;">
          <div style="font-size: 12pt; font-weight: 800; color: var(--accent-primary); letter-spacing: 0.5px;">
            BESM 4TH EDITION
          </div>
          <div style="font-size: 12pt; font-weight: 700; text-transform: uppercase;">
            Power Level: ${currentCharacter.tier} (${pt.totalBudget} CP Budget)
          </div>
          <div style="font-size: 12pt; color: var(--text-muted);">
            Points Spent: ${pt.netSpent} CP | Unspent: ${pt.remaining} CP
          </div>
        </div>
      </div>

      <!-- Core Stats Row -->
      <div class="sheet-stats-row" style="box-sizing: border-box; padding-right: 4px;">
        <div class="sheet-stat-box" style="border-color: var(--color-body);">
          <div class="sheet-stat-title" style="color: var(--color-body); font-size: 1.35rem; font-weight: 800; display: flex; align-items: baseline; justify-content: center; gap: 0.35rem;">
            <span>BODY:</span> <span class="sheet-stat-num" style="color: var(--color-body); font-size: 1.35rem; font-weight: 800; line-height: 1;">${currentCharacter.stats.body}</span>
          </div>
          <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.15; word-wrap: break-word; overflow-wrap: break-word;">
            <div>${currentCharacter.calculateStatCost(currentCharacter.stats.body)} CP</div>
            <div>Strength &amp; Agility</div>
          </div>
        </div>
        <div class="sheet-stat-box" style="border-color: var(--color-mind);">
          <div class="sheet-stat-title" style="color: var(--color-mind); font-size: 1.35rem; font-weight: 800; display: flex; align-items: baseline; justify-content: center; gap: 0.35rem;">
            <span>MIND:</span> <span class="sheet-stat-num" style="color: var(--color-mind); font-size: 1.35rem; font-weight: 800; line-height: 1;">${currentCharacter.stats.mind}</span>
          </div>
          <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.15; word-wrap: break-word; overflow-wrap: break-word;">
            <div>${currentCharacter.calculateStatCost(currentCharacter.stats.mind)} CP</div>
            <div>Intellect &amp; Tactics</div>
          </div>
        </div>
        <div class="sheet-stat-box" style="border-color: var(--color-soul); margin-right: 2px;">
          <div class="sheet-stat-title" style="color: var(--color-soul); font-size: 1.35rem; font-weight: 800; display: flex; align-items: baseline; justify-content: center; gap: 0.35rem;">
            <span>SOUL:</span> <span class="sheet-stat-num" style="color: var(--color-soul); font-size: 1.35rem; font-weight: 800; line-height: 1;">${currentCharacter.stats.soul}</span>
          </div>
          <div style="font-size: 12pt; color: var(--text-muted); line-height: 1.15; word-wrap: break-word; overflow-wrap: break-word;">
            <div>${currentCharacter.calculateStatCost(currentCharacter.stats.soul)} CP</div>
            <div>Spirit &amp; Willpower</div>
          </div>
        </div>
      </div>

      <!-- Derived & Combat Stats Grid -->
      <div class="sheet-derived-grid">
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">COMBAT VALUE (CV)</div>
          <div style="font-size: 1.2rem; font-weight: 800; line-height: 1.1;">${derived.baseCV}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">ATTACK CV (ACV)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--accent-primary); line-height: 1.1;">${derived.acv}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">DEFENCE CV (DCV)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--accent-primary); line-height: 1.1;">${derived.dcv}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">HEALTH (HP)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--color-health); line-height: 1.1;">${currentCharacter.currentHealth} / ${derived.maxHealth}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">ENERGY (EP)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--color-energy); line-height: 1.1;">${currentCharacter.currentEnergy} / ${derived.maxEnergy}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">DAMAGE MULT (DM)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--color-warning); line-height: 1.1;">${derived.damageMultiplier} (${derived.meleeDamageMultiplier} Melee)</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">ARMOUR RATING (AR)</div>
          <div style="font-size: 1.2rem; font-weight: 800; color: var(--accent-primary); line-height: 1.1;">${derived.armorRating}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 12pt; font-weight: 700; color: var(--text-muted);">SHOCK THRESHOLD</div>
          <div style="font-size: 1.2rem; font-weight: 800; line-height: 1.1;">${derived.shockThreshold}</div>
        </div>
      </div>

      <!-- Attributes Table -->
      <div class="sheet-section-title">Attributes & Powers (${pt.attributesTotal} CP)</div>
      <table class="sheet-table">
        <thead>
          <tr>
            <th style="width: 28%;">Attribute</th>
            <th style="width: 12%;">Level</th>
            <th style="width: 12%;">Cost</th>
            <th style="width: 48%;">Effect & Details</th>
          </tr>
        </thead>
        <tbody>
    `;

    if (currentCharacter.attributes.length === 0) {
      html += `<tr><td colspan="4" style="color: var(--text-dim); text-align: center;">No attributes selected.</td></tr>`;
    } else {
      const sortedAttrs = currentCharacter.getSortedAttributes ? currentCharacter.getSortedAttributes() : sortTraitsList(currentCharacter.attributes);
      sortedAttrs.forEach(a => {
        if (a.isContainer) {
          const cpInfo = currentCharacter.getContainerPoints(a);
          let costStr = `${cpInfo.effectiveCharacterCost} CP`;
          let cType = a.containerType || "item";
          if (cType === "alternate" || a.id === "alternate_form" || (typeof a.id === "string" && a.id.startsWith("alternate_form_")) || a.attributeId === "alternate_form") {
            cType = "alternate_form";
          }
          let detailStr = escapeHtml(a.customDesc || "");
          let containerSummary = "";
          if (cType === "chassis") {
            containerSummary = `Chassis: Contained ${cpInfo.netContainedPoints} CP &rarr; 1/2 net cost applied`;
          } else if (cType === "item" || a.id.startsWith("item")) {
            containerSummary = `Item: Contained ${cpInfo.netContainedPoints} CP &rarr; 1/2 net cost applied`;
          } else if (cType === "companion" || cType === "alternate_form") {
            containerSummary = `${cType === "companion" ? "Companion" : "Alt Form"}: ${cpInfo.budgetAllowance} CP Budget, ${cpInfo.netContainedPoints} CP spent, ${cpInfo.remainingBudget} CP left`;
          } else if (cType === "minions") {
            containerSummary = `Minions: ${cpInfo.budgetAllowance} CP Budget, ${cpInfo.netContainedPoints} CP spent, ${cpInfo.remainingBudget} CP left`;
          }
          const cIcon = (cType === "chassis") ? "🤖" : ((cType === "companion") ? "🐾" : ((cType === "alternate_form") ? "✨" : ((cType === "minions") ? "👥" : "📦")));

          let cDisplayName = a.name;
          if (a.detail) {
            const dt = String(a.detail).trim();
            if (dt && !cDisplayName.toLowerCase().includes(dt.toLowerCase())) {
              cDisplayName += ` [${dt}]`;
            }
          }

          const aDef = BESM4E_RULES.getAttributeDef(a.attributeId || a.id) || BESM4E_RULES.getAttributeDef(cType || (typeof a.id === "string" ? a.id.split('_')[0] : "item"));
          const aCost = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
            ? BESM4E_RULES.calculateAttributeCost(a)
            : { totalCost: cpInfo.effectiveCharacterCost, enhancements: [], limiters: [] };
          const aEnhText = (aCost.enhancements || []).map(e => `${e.name}${e.description ? ` [${e.description}]` : ''} (Rk ${e.rank})`).join(", ");
          const aLimText = (aCost.limiters || []).map(l => `${l.name}${l.description ? ` [${l.description}]` : ''} (Rk ${l.rank})`).join(", ");
          const aModTags = [aEnhText ? `Enhancements: ${aEnhText}` : "", aLimText ? `Limiters: ${aLimText}` : ""].filter(Boolean).join(" | ");

          let baseDesc = a.customDesc ? detailStr : (aDef ? escapeHtml(aDef.description) : "");
          let escDesc = baseDesc;
          if (a.detail) {
            const dt = escapeHtml(String(a.detail).trim());
            if (dt && escDesc && !escDesc.toLowerCase().includes(dt.toLowerCase())) {
              escDesc = `${dt} &mdash; ${escDesc}`;
            } else if (dt && !escDesc) {
              escDesc = dt;
            }
          }
          if (aModTags) {
            const escMods = escapeHtml(aModTags);
            escDesc = escDesc ? `${escDesc} (${escMods})` : escMods;
          }
          if (containerSummary) {
            escDesc = escDesc ? `${escDesc} (${containerSummary})` : `(${containerSummary})`;
          }
          detailStr = escDesc;

          html += `
            <tr style="background: rgba(6, 182, 212, 0.08); font-weight: bold;">
              <td><strong>${cIcon} ${escapeHtml(cDisplayName)}</strong> <span class="tag-pill">${cType.toUpperCase()}</span></td>
              <td>Level ${a.level}</td>
              <td>${costStr}</td>
              <td>${detailStr}</td>
            </tr>
          `;

          // Container Stats & Vitals
          const cDerived = currentCharacter.getContainerDerived(a.id);
          const hasContStats = a.containerStats && (a.containerStats.body > 0 || a.containerStats.mind > 0 || a.containerStats.soul > 0);
          const hasContVitals = cDerived && (cDerived.maxHealth > 0 || cDerived.armorRating > 0 || cDerived.baseCV > 0);
          if (hasContStats || hasContVitals) {
            html += `
              <tr style="font-size: 12pt; color: var(--text-muted);">
                <td style="padding-left: 1.5rem;">↳ <em>Stats & Vitals</em></td>
                <td colspan="2">${hasContStats ? `Body ${a.containerStats.body}, Mind ${a.containerStats.mind}, Soul ${a.containerStats.soul} (${cpInfo.statsCost} CP)` : `Base stats: 0 (0 CP)`}</td>
                <td>CV ${cDerived?.baseCV || 0}, ACV ${cDerived?.acv || 0}, DCV ${cDerived?.dcv || 0} | Total HP ${cDerived?.maxHealth || 0}, EP ${cDerived?.maxEnergy || 0}, AR ${cDerived?.armorRating || 0}</td>
              </tr>
            `;
          }

          // Container sub-traits
          const traits = a.containerTraits || {};
          sortTraitsList(traits.attributes || []).forEach(ca => {
            const def = BESM4E_RULES.getAttributeDef(ca.attributeId || ca.id);
            const desc = ca.customDesc || (def ? def.description : "");
            const isCaCustom = ca.isCustom || (typeof ca.id === "string" && ca.id.startsWith("custom_")) || (typeof ca.attributeId === "string" && ca.attributeId.startsWith("custom_"));
            let caDisplayName = ca.isContainer
              ? ca.name
              : stripRedundantTraitDesc(ca.name, ca.detail, ca.customDesc, ca.subTrait, (def && def.id !== "weapon" && def.detailLabel) ? def.name : "");
            if (!isCaCustom && !ca.isContainer && ca.subTrait) {
              caDisplayName += ` (${ca.subTrait})`;
            }

            if (ca.isContainer) {
              const caType = ca.containerType || "alternate_form";
              const caCpInfo = currentCharacter.getContainerPoints(ca);
              const caDerived = currentCharacter.getContainerDerived(ca.id);
              const caDef = BESM4E_RULES.getAttributeDef(ca.attributeId || ca.id) || BESM4E_RULES.getAttributeDef(caType || (typeof ca.id === "string" ? ca.id.split('_')[0] : "alternate_form"));
              const caCost = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
                ? BESM4E_RULES.calculateAttributeCost(ca)
                : { totalCost: (ca.level || 1) * (ca.costPerLevel || 4), enhancements: [], limiters: [] };
              const caEnhText = (caCost.enhancements || []).map(e => `${e.name}${e.description ? ` [${e.description}]` : ''} (Rk ${e.rank})`).join(", ");
              const caLimText = (caCost.limiters || []).map(l => `${l.name}${l.description ? ` [${l.description}]` : ''} (Rk ${l.rank})`).join(", ");
              const caModTags = [caEnhText ? `Enhancements: ${caEnhText}` : "", caLimText ? `Limiters: ${caLimText}` : ""].filter(Boolean).join(" | ");

              let caDisplayNameWithDetail = caDisplayName;
              if (ca.detail && !caDisplayNameWithDetail.toLowerCase().includes(ca.detail.toLowerCase())) {
                caDisplayNameWithDetail += ` [${ca.detail}]`;
              }
              let caSummary = `${caType === "companion" ? "Companion" : "Transformed State"} (${caCpInfo.budgetAllowance} CP Budget, ${caCpInfo.netContainedPoints} CP spent, ${caCpInfo.remainingBudget} CP left)`;
              let caBaseDesc = ca.customDesc || (caDef ? caDef.description : "") || "";
              let caEscDesc = escapeHtml(caBaseDesc);
              if (ca.detail) {
                const caDt = escapeHtml(String(ca.detail).trim());
                if (caDt && caEscDesc && !caEscDesc.toLowerCase().includes(caDt.toLowerCase())) {
                  caEscDesc = `${caDt} &mdash; ${caEscDesc}`;
                } else if (caDt && !caEscDesc) {
                  caEscDesc = caDt;
                }
              }
              if (caModTags) {
                const caEscMods = escapeHtml(caModTags);
                caEscDesc = caEscDesc ? `${caEscDesc} (${caEscMods})` : caEscMods;
              }
              caEscDesc = caEscDesc ? `${caEscDesc} (${caSummary})` : `(${caSummary})`;

              html += `
                <tr style="background: rgba(6, 182, 212, 0.05); font-weight: 600; font-size: 12pt;">
                  <td style="padding-left: 1.5rem;">✨ ↳ <strong>${escapeHtml(caDisplayNameWithDetail)}</strong> <span class="tag-pill">${caType.toUpperCase()}</span></td>
                  <td>Level ${ca.level}</td>
                  <td>${ca.level * (ca.costPerLevel || 4)} CP</td>
                  <td>${caEscDesc}</td>
                </tr>
              `;
              const caHasContStats = ca.containerStats && (ca.containerStats.body > 0 || ca.containerStats.mind > 0 || ca.containerStats.soul > 0);
              const caHasContVitals = caDerived && (caDerived.maxHealth > 0 || caDerived.armorRating > 0 || caDerived.baseCV > 0);
              if (caHasContStats || caHasContVitals) {
                html += `
                  <tr style="font-size: 12pt; color: var(--text-muted);">
                    <td style="padding-left: 2.5rem;">↳ <em>Stats & Vitals</em></td>
                    <td colspan="2">${caHasContStats ? `Body ${ca.containerStats.body}, Mind ${ca.containerStats.mind}, Soul ${ca.containerStats.soul}` : `Base stats: 0`}</td>
                    <td>CV ${caDerived?.baseCV || 0}, ACV ${caDerived?.acv || 0}, DCV ${caDerived?.dcv || 0} | Total HP ${caDerived?.maxHealth || 0}, EP ${caDerived?.maxEnergy || 0}, AR ${caDerived?.armorRating || 0}</td>
                  </tr>
                `;
              }
              const nestedTraits = ca.containerTraits || {};
              sortTraitsList(nestedTraits.attributes || []).forEach(nca => {
                const ndef = BESM4E_RULES.getAttributeDef(nca.attributeId || nca.id);
                const isNcaCustom = nca.isCustom || (typeof nca.id === "string" && nca.id.startsWith("custom_")) || (typeof nca.attributeId === "string" && nca.attributeId.startsWith("custom_"));
                let nName = stripRedundantTraitDesc(nca.name, nca.detail, nca.customDesc, nca.subTrait, (ndef && ndef.id !== "weapon" && ndef.detailLabel) ? ndef.name : "");
                if (!isNcaCustom && nca.subTrait) {
                  nName += ` (${nca.subTrait})`;
                }
                const ncaCost = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
                  ? BESM4E_RULES.calculateAttributeCost(nca)
                  : { totalCost: (nca.level || 1) * (nca.costPerLevel || 1), enhancements: [], limiters: [] };
                const ncaEnhText = (ncaCost.enhancements || []).map(e => `${e.name}${e.description ? ` [${e.description}]` : ''} (Rk ${e.rank})`).join(", ");
                const ncaLimText = (ncaCost.limiters || []).map(l => `${l.name}${l.description ? ` [${l.description}]` : ''} (Rk ${l.rank})`).join(", ");
                const ncaModTags = [ncaEnhText ? `Enhancements: ${ncaEnhText}` : "", ncaLimText ? `Limiters: ${ncaLimText}` : ""].filter(Boolean).join(" | ");
                let ncaFullDesc = nca.customDesc || (ndef ? ndef.description : "");
                if (nca.detail && ncaFullDesc && !ncaFullDesc.toLowerCase().includes(nca.detail.toLowerCase())) {
                  ncaFullDesc = `${nca.detail} — ${ncaFullDesc}`;
                } else if (nca.detail && !ncaFullDesc) {
                  ncaFullDesc = nca.detail;
                }
                if (ncaModTags) {
                  ncaFullDesc = ncaFullDesc ? `${ncaFullDesc} (${ncaModTags})` : ncaModTags;
                }
                html += `
                  <tr style="font-size: 12pt; color: var(--text-muted);">
                    <td style="padding-left: 2.5rem;">↳ <em>Attribute:</em> ${escapeHtml(nName)}</td>
                    <td>Level ${nca.level}</td>
                    <td>${ncaCost.totalCost} CP</td>
                    <td>${escapeHtml(ncaFullDesc)}</td>
                  </tr>
                `;
              });
              sortTraitsList(nestedTraits.skillGroups || []).forEach(ncs => {
                const constituentSkills = BESM4E_RULES.getConstituentSkills(ncs.id);
                const skillNames = constituentSkills.map(s => `${s.name} (${s.stat})`).join(", ");
                html += `
                  <tr style="font-size: 12pt; color: var(--text-muted);">
                    <td style="padding-left: 2.5rem;">↳ <em>Skill:</em> ${escapeHtml(ncs.name)} Group</td>
                    <td>Level ${ncs.level}</td>
                    <td>${ncs.level * ncs.costPerLevel} CP</td>
                    <td>+${ncs.level} to roll${skillNames ? ` • Constituents: ${escapeHtml(skillNames)}` : ""}</td>
                  </tr>
                `;
              });
              sortTraitsList(nestedTraits.skills || []).forEach(ncsk => {
                const def = BESM4E_RULES.getSkillDef(ncsk.id);
                const spec = ncsk.specialization ? ` (${ncsk.specialization})` : "";
                html += `
                  <tr style="font-size: 12pt; color: var(--text-muted);">
                    <td style="padding-left: 2.5rem;">↳ <em>Skill:</em> ${escapeHtml(ncsk.name)}${escapeHtml(spec)} [${escapeHtml(ncsk.stat || "Mind")}]</td>
                    <td>Level ${ncsk.level}</td>
                    <td>${ncsk.level * (ncsk.costPerLevel || 1)} CP</td>
                    <td>+${ncsk.level} to roll${def?.description ? ` • ${escapeHtml(def.description)}` : ""}</td>
                  </tr>
                `;
              });
              sortTraitsList(nestedTraits.defects || []).forEach(ncd => {
                const ncdDef = BESM4E_RULES.getDefectDef(ncd.defectId || ncd.id);
                let ncdName = stripRedundantTraitDesc(ncd.name, ncd.detail, ncd.customDesc, "", ncdDef ? ncdDef.name : "");
                let ncdFullDesc = ncd.customDesc || (ncdDef ? ncdDef.description : "");
                if (ncd.detail && ncdFullDesc && !ncdFullDesc.toLowerCase().includes(ncd.detail.toLowerCase())) {
                  ncdFullDesc = `${ncd.detail} — ${ncdFullDesc}`;
                } else if (ncd.detail && !ncdFullDesc) {
                  ncdFullDesc = ncd.detail;
                }
                html += `
                  <tr style="font-size: 12pt; color: var(--color-success);">
                    <td style="padding-left: 2.5rem;">↳ <em>Defect:</em> ${escapeHtml(ncdName)}</td>
                    <td>Rank ${ncd.rank}</td>
                    <td>-${ncd.rank * ncd.refundPerRank} CP</td>
                    <td>${escapeHtml(ncdFullDesc)}</td>
                  </tr>
                `;
              });
              sortTraitsList(nestedTraits.weapons || []).forEach(ncw => {
                const ncwEnh = formatPrintWeaponMods(ncw.enhancements);
                const ncwLim = formatPrintWeaponMods(ncw.limiters);
                const ncwTags = [ncwEnh ? `Enhancements: ${ncwEnh}` : "", ncwLim ? `Limiters: ${ncwLim}` : ""].filter(Boolean).join(" | ");
                html += `
                  <tr style="font-size: 12pt; color: var(--text-muted);">
                    <td style="padding-left: 2.5rem;">↳ <em>Weapon:</em> ${escapeHtml(ncw.name)}</td>
                    <td>Level ${ncw.level}</td>
                    <td>${ncw.level * 2} CP value</td>
                    <td>Range: ${escapeHtml(ncw.range || "Melee")}${ncwTags ? ` | ${escapeHtml(ncwTags)}` : ""}</td>
                  </tr>
                `;
              });
              return;
            }

            const caCost = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
              ? BESM4E_RULES.calculateAttributeCost(ca)
              : { totalCost: (ca.level || 1) * (ca.costPerLevel || 1), enhancements: [], limiters: [] };
            const caEnhText = (caCost.enhancements || []).map(e => `${e.name}${e.description ? ` [${e.description}]` : ''} (Rk ${e.rank})`).join(", ");
            const caLimText = (caCost.limiters || []).map(l => `${l.name}${l.description ? ` [${l.description}]` : ''} (Rk ${l.rank})`).join(", ");
            const caModTags = [caEnhText ? `Enhancements: ${caEnhText}` : "", caLimText ? `Limiters: ${caLimText}` : ""].filter(Boolean).join(" | ");
            let caFullDesc = desc || "";
            if (ca.detail && caFullDesc && !caFullDesc.toLowerCase().includes(ca.detail.toLowerCase())) {
              caFullDesc = `${ca.detail} — ${caFullDesc}`;
            } else if (ca.detail && !caFullDesc) {
              caFullDesc = ca.detail;
            }
            if (caModTags) {
              caFullDesc = caFullDesc ? `${caFullDesc} (${caModTags})` : caModTags;
            }

            html += `
              <tr style="font-size: 12pt; color: var(--text-muted);">
                <td style="padding-left: 1.5rem;">↳ <em>Attribute:</em> ${escapeHtml(caDisplayName)}</td>
                <td>Level ${ca.level}</td>
                <td>${caCost.totalCost} CP</td>
                <td>${escapeHtml(caFullDesc)}</td>
              </tr>
            `;
          });
          sortTraitsList(traits.skillGroups || []).forEach(cs => {
            const constituentSkills = BESM4E_RULES.getConstituentSkills(cs.id);
            const skillNames = constituentSkills.map(s => `${s.name} (${s.stat})`).join(", ");
            html += `
              <tr style="font-size: 12pt; color: var(--text-muted);">
                <td style="padding-left: 1.5rem;">↳ <em>Skill:</em> ${escapeHtml(cs.name)} Group</td>
                <td>Level ${cs.level}</td>
                <td>${cs.level * cs.costPerLevel} CP</td>
                <td>+${cs.level} to roll${skillNames ? ` • Constituents: ${escapeHtml(skillNames)}` : ""}</td>
              </tr>
            `;
          });
          sortTraitsList(traits.skills || []).forEach(csk => {
            const def = BESM4E_RULES.getSkillDef(csk.id);
            const desc = csk.customDesc || (def ? def.description : "");
            const spec = csk.specialization ? ` (${csk.specialization})` : "";
            html += `
              <tr style="font-size: 12pt; color: var(--text-muted);">
                <td style="padding-left: 1.5rem;">↳ <em>Skill:</em> ${escapeHtml(csk.name)}${escapeHtml(spec)} [${escapeHtml(csk.stat || "Mind")}]</td>
                <td>Level ${csk.level}</td>
                <td>${csk.level * (csk.costPerLevel || 1)} CP</td>
                <td>+${csk.level} to roll${desc ? ` • ${escapeHtml(desc)}` : ""}</td>
              </tr>
            `;
          });
          sortTraitsList(traits.defects || []).forEach(cd => {
            const def = BESM4E_RULES.getDefectDef(cd.defectId || cd.id);
            let desc = cd.customDesc || (def ? def.description : "");
            if (cd.detail && desc && !desc.toLowerCase().includes(cd.detail.toLowerCase())) {
              desc = `${cd.detail} — ${desc}`;
            } else if (cd.detail && !desc) {
              desc = cd.detail;
            }
            let cdDisplayName = stripRedundantTraitDesc(cd.name, cd.detail, cd.customDesc, "", def ? def.name : "");
            html += `
              <tr style="font-size: 12pt; color: var(--color-success);">
                <td style="padding-left: 1.5rem;">↳ <em>Defect:</em> ${escapeHtml(cdDisplayName)}</td>
                <td>Rank ${cd.rank}</td>
                <td>-${cd.rank * cd.refundPerRank} CP</td>
                <td>${escapeHtml(desc)}</td>
              </tr>
            `;
          });
          sortTraitsList(traits.weapons || []).forEach(cw => {
            const enhFormatted = formatPrintWeaponMods(cw.enhancements);
            const limFormatted = formatPrintWeaponMods(cw.limiters);
            const enhText = enhFormatted ? `Enhancements: ${enhFormatted}` : "";
            const limText = limFormatted ? `Limiters: ${limFormatted}` : "";
            const tagsDesc = [enhText, limText].filter(Boolean).join(" | ") || "Standard";
            let cwDesc = cw.customDesc || cw.notes || "";
            let cwFullDesc = `Range: ${cw.range || "Melee"} | ${tagsDesc}`;
            if (cwDesc) {
              cwFullDesc = `${cwDesc} (${cwFullDesc})`;
            }
            html += `
              <tr style="font-size: 12pt; color: var(--text-muted);">
                <td style="padding-left: 1.5rem;">↳ <em>Weapon:</em> ${escapeHtml(cw.name)}</td>
                <td>Level ${cw.level}</td>
                <td>${cw.level * 2} CP value</td>
                <td>${escapeHtml(cwFullDesc)}</td>
              </tr>
            `;
          });
        } else {
          const aDef = BESM4E_RULES.getAttributeDef(a.attributeId || a.id);
          const aCost = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost)
            ? BESM4E_RULES.calculateAttributeCost(a)
            : { totalCost: (a.level || 1) * (a.costPerLevel || 1), enhancements: [], limiters: [] };
          const isCustom = a.isCustom || (typeof a.id === "string" && a.id.startsWith("custom_")) || (typeof a.attributeId === "string" && a.attributeId.startsWith("custom_"));
          let aDisplayName = stripRedundantTraitDesc(a.name, a.detail, a.customDesc, a.subTrait, (aDef && aDef.id !== "weapon" && aDef.detailLabel) ? aDef.name : "");
          if (!isCustom && a.subTrait) {
            aDisplayName += ` (${a.subTrait})`;
          }
          const aEnhText = (aCost.enhancements || []).map(e => `${e.name}${e.description ? ` [${e.description}]` : ''} (Rk ${e.rank})`).join(", ");
          const aLimText = (aCost.limiters || []).map(l => `${l.name}${l.description ? ` [${l.description}]` : ''} (Rk ${l.rank})`).join(", ");
          const aModTags = [aEnhText ? `Enhancements: ${aEnhText}` : "", aLimText ? `Limiters: ${aLimText}` : ""].filter(Boolean).join(" | ");
          let aFullDesc = a.customDesc || (isCustom ? (a.detail || a.description || "") : (aDef ? aDef.description : "")) || "";
          if (a.detail && aFullDesc && !aFullDesc.toLowerCase().includes(a.detail.toLowerCase())) {
            aFullDesc = `${a.detail} — ${aFullDesc}`;
          } else if (a.detail && !aFullDesc) {
            aFullDesc = a.detail;
          }
          if (aModTags) {
            aFullDesc = aFullDesc ? `${aFullDesc} (${aModTags})` : aModTags;
          }
          html += `
            <tr>
              <td><strong>${escapeHtml(aDisplayName)}</strong></td>
              <td>Level ${a.level}</td>
              <td>${aCost.totalCost} CP</td>
              <td>${escapeHtml(aFullDesc)}</td>
            </tr>
          `;
        }
      });
    }

    html += `
        </tbody>
      </table>

      <!-- Skills & Skill Groups Table -->
      <div class="sheet-section-title">Skills & Skill Groups (${pt.skillGroupsTotal + (pt.skillsTotal || 0)} CP)</div>
      <table class="sheet-table">
        <thead>
          <tr>
            <th style="width: 35%;">Skill / Group</th>
            <th style="width: 20%;">Type / Stat</th>
            <th style="width: 20%;">Roll Bonus</th>
            <th style="width: 25%;">Total Cost</th>
          </tr>
        </thead>
        <tbody>
    `;

    const hasAnySkills = currentCharacter.skillGroups.length > 0 || (currentCharacter.skills && currentCharacter.skills.length > 0);
    if (!hasAnySkills) {
      html += `<tr><td colspan="4" style="color: var(--text-dim); text-align: center;">No skills or skill groups learned.</td></tr>`;
    } else {
      const sortedSkillGroups = currentCharacter.getSortedSkillGroups ? currentCharacter.getSortedSkillGroups() : sortTraitsList(currentCharacter.skillGroups);
      sortedSkillGroups.forEach(s => {
        const constituentSkills = BESM4E_RULES.getConstituentSkills(s.id);
        const skillNames = constituentSkills.map(sk => `${sk.name} (${sk.stat})`).join(", ");
        html += `
          <tr>
            <td>
              <strong>${escapeHtml(s.name)} Group</strong>
              ${skillNames ? `<div style="font-size: 12pt; color: var(--text-muted); margin-top: 0.2rem;">Constituents: ${escapeHtml(skillNames)}</div>` : ""}
            </td>
            <td>Group (${escapeHtml((s.tier || "field").toUpperCase())})</td>
            <td>+${s.level}</td>
            <td>${s.level * s.costPerLevel} CP</td>
          </tr>
        `;
      });
      const sortedSkills = currentCharacter.getSortedSkills ? currentCharacter.getSortedSkills() : sortTraitsList(currentCharacter.skills || []);
      sortedSkills.forEach(sk => {
        const spec = sk.specialization ? ` (${sk.specialization})` : "";
        html += `
          <tr>
            <td>
              <strong>${escapeHtml(sk.name)}${escapeHtml(spec)}</strong>
              ${sk.customDesc ? `<div style="font-size: 12pt; color: var(--text-muted); margin-top: 0.2rem;">${escapeHtml(sk.customDesc)}</div>` : ""}
            </td>
            <td>Skill (${escapeHtml(sk.stat || "Mind")})</td>
            <td>+${sk.level}</td>
            <td>${sk.level * (sk.costPerLevel || 1)} CP</td>
          </tr>
        `;
      });
    }

    html += `
        </tbody>
      </table>

      <!-- Defects Table -->
      <div class="sheet-section-title">Defects & Hindrances (+${pt.defectsRefund} CP Refund)</div>
      <table class="sheet-table">
        <thead>
          <tr>
            <th style="width: 35%;">Defect</th>
            <th style="width: 20%;">Refund</th>
            <th style="width: 45%;">Drawback & Penalty Details</th>
          </tr>
        </thead>
        <tbody>
    `;

    if (currentCharacter.defects.length === 0) {
      html += `<tr><td colspan="3" style="color: var(--text-dim); text-align: center;">No defects taken.</td></tr>`;
    } else {
      const sortedDefects = currentCharacter.getSortedDefects ? currentCharacter.getSortedDefects() : sortTraitsList(currentCharacter.defects);
      sortedDefects.forEach(d => {
        const def = BESM4E_RULES.getDefectDef(d.defectId || d.id);
        let desc = d.customDesc || (def ? def.description : "");
        if (d.detail && desc && !desc.toLowerCase().includes(d.detail.toLowerCase())) {
          desc = `${d.detail} — ${desc}`;
        } else if (d.detail && !desc) {
          desc = d.detail;
        }
        let dDisplayName = stripRedundantTraitDesc(d.name, d.detail, d.customDesc, "", def ? def.name : "");
        html += `
          <tr>
            <td><strong>${escapeHtml(dDisplayName)}</strong></td>
            <td>+${d.rank * d.refundPerRank} CP (Rank ${d.rank})</td>
            <td>${escapeHtml(desc)}</td>
          </tr>
        `;
      });
    }

    html += `
        </tbody>
      </table>
    `;

    // Weapons Table (Character weapons + Container weapons)
    const allWeapons = currentCharacter.getAllWeapons();
    if (allWeapons.length > 0) {
      html += `
        <div class="sheet-section-title">Weapons & Attacks</div>
        <table class="sheet-table">
          <thead>
            <tr>
              <th style="width: 25%;">Weapon</th>
              <th style="width: 12%;">Level</th>
              <th style="width: 18%;">Base Damage</th>
              <th style="width: 15%;">Range</th>
              <th style="width: 30%;">Properties & Source</th>
            </tr>
          </thead>
          <tbody>
      `;
      allWeapons.forEach(w => {
        const isMelee = (w.range || "").toLowerCase().includes("melee");
        const dm = isMelee ? derived.meleeDamageMultiplier : derived.damageMultiplier;
        const dmg = w.level * dm;
        const sourceBadge = w.containerName ? `<span class="tag-pill" style="color: var(--accent-primary);">${escapeHtml(w.containerName)}</span>` : "";
        const enhFormatted = formatPrintWeaponMods(w.enhancements);
        const limFormatted = formatPrintWeaponMods(w.limiters);
        const enhText = enhFormatted ? `Enhancements: ${enhFormatted}` : "";
        const limText = limFormatted ? `Limiters: ${limFormatted}` : "";
        const tagsDesc = [enhText, limText].filter(Boolean).join(" | ") || "Standard";
        html += `
          <tr>
            <td><strong>${escapeHtml(w.name)}</strong></td>
            <td>Level ${w.level}</td>
            <td><strong>${dmg}</strong> (${w.level} × ${dm} DM)</td>
            <td>${escapeHtml(w.range)}</td>
            <td>${sourceBadge} ${escapeHtml(tagsDesc)}</td>
          </tr>
        `;
      });
      html += `
          </tbody>
        </table>
      `;
    }

    // Equipment & Gear
    if (currentCharacter.gear) {
      html += `
        <div class="sheet-section-title">Equipment & Possessions</div>
        <div style="font-size: 12pt; line-height: 1.5; margin-bottom: 1.25rem; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word; box-sizing: border-box; max-width: 100%; padding-right: 8px;">
          ${escapeHtml(currentCharacter.gear).replace(/\n/g, "<br>")}
        </div>
      `;
    }

    // Appearance, Background & Narrative Notes
    if (currentCharacter.appearance || currentCharacter.backstory || currentCharacter.alliesEnemies) {
      html += `
        <div class="sheet-section-title">Appearance, Background & Narrative</div>
        <div class="sheet-narrative-container" style="font-size: 12pt; line-height: 1.6; margin-bottom: 1.25rem; width: 100%; max-width: 100%; box-sizing: border-box;">
          ${currentCharacter.appearance ? `
            <div class="sheet-narrative-item" style="margin-bottom: 0.85rem; page-break-inside: avoid; break-inside: avoid; width: 100%; max-width: 100%; box-sizing: border-box;">
              <strong style="color: var(--text-main); font-size: 12pt; display: block; margin-bottom: 0.2rem;">Appearance:</strong>
              <div style="margin-top: 0.25rem; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word; max-width: 100%; box-sizing: border-box; padding-right: 8px; color: var(--text-muted);">${escapeHtml(currentCharacter.appearance)}</div>
            </div>
          ` : ""}
          ${currentCharacter.backstory ? `
            <div class="sheet-narrative-item" style="margin-bottom: 0.85rem; page-break-inside: avoid; break-inside: avoid; width: 100%; max-width: 100%; box-sizing: border-box;">
              <strong style="color: var(--text-main); font-size: 12pt; display: block; margin-bottom: 0.2rem;">Background:</strong>
              <div style="margin-top: 0.25rem; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word; max-width: 100%; box-sizing: border-box; padding-right: 8px; color: var(--text-muted);">${escapeHtml(currentCharacter.backstory)}</div>
            </div>
          ` : ""}
          ${currentCharacter.alliesEnemies ? `
            <div class="sheet-narrative-item" style="margin-bottom: 0.85rem; page-break-inside: avoid; break-inside: avoid; width: 100%; max-width: 100%; box-sizing: border-box;">
              <strong style="color: var(--text-main); font-size: 12pt; display: block; margin-bottom: 0.2rem;">Allies & Enemies:</strong>
              <div style="margin-top: 0.25rem; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word; word-break: break-word; max-width: 100%; box-sizing: border-box; padding-right: 8px; color: var(--text-muted);">${escapeHtml(currentCharacter.alliesEnemies)}</div>
            </div>
          ` : ""}
        </div>
      `;
    }

    container.innerHTML = html;
  }

  const btnPrintSheetOld = document.getElementById("btn-print-sheet");
  if (btnPrintSheetOld) {
    btnPrintSheetOld.addEventListener("click", () => {
      renderPrintSheet();
      window.print();
    });
  }

  const btnCopyMarkdownOld = document.getElementById("btn-copy-markdown");
  if (btnCopyMarkdownOld) {
    btnCopyMarkdownOld.addEventListener("click", () => {
      const md = BESM4EStorage.generateMarkdown(currentCharacter);
      navigator.clipboard.writeText(md).then(() => {
        showToast("📋 Character sheet copied as Markdown!");
      }).catch(() => {
        showAppAlert("Failed to copy automatically. Please export via Backup/Share modal.", "Clipboard Error");
      });
    });
  }

  // ========================================================================
  // Live Play Mode (Vitals, Damage, Armor, Conditions, Quick Rolls)
  // ========================================================================
  function renderPlayMode() {
    if (!currentCharacter) return;
    const derived = currentCharacter.getDerived();

    // Vitals
    const hpBar = document.getElementById("play-hp-bar");
    const hpTextEl = document.getElementById("play-hp-text");
    if (currentCharacter.currentHealth > derived.maxHealth) {
      const bonusHp = currentCharacter.currentHealth - derived.maxHealth;
      if (hpTextEl) {
        hpTextEl.innerHTML = `<span class="bonus-hp-total">${currentCharacter.currentHealth}</span> / ${derived.maxHealth} HP <span class="tag-pill" style="color: var(--color-success); border-color: var(--color-success); font-size: 12pt; vertical-align: middle; margin-left: 4px;">+${bonusHp} BONUS</span>`;
      }
      if (hpBar) {
        hpBar.style.width = "100%";
        hpBar.classList.remove("low");
        hpBar.classList.add("bonus-hp");
      }
    } else {
      if (hpTextEl) {
        hpTextEl.textContent = `${currentCharacter.currentHealth} / ${derived.maxHealth} HP`;
      }
      const hpPct = derived.maxHealth > 0 ? Math.max(0, Math.min(100, (currentCharacter.currentHealth / derived.maxHealth) * 100)) : 100;
      if (hpBar) {
        hpBar.style.width = `${hpPct}%`;
        hpBar.classList.remove("bonus-hp");
        if (hpPct <= 30) {
          hpBar.classList.add("low");
        } else {
          hpBar.classList.remove("low");
        }
      }
    }

    document.getElementById("play-ep-text").textContent = `${currentCharacter.currentEnergy} / ${derived.maxEnergy} EP`;
    const epPct = derived.maxEnergy > 0 ? Math.max(0, Math.min(100, (currentCharacter.currentEnergy / derived.maxEnergy) * 100)) : 100;
    document.getElementById("play-ep-bar").style.width = `${epPct}%`;

    // Armour Rating
    document.getElementById("play-ar-text").textContent = derived.armorRating;

    // Container Vitals (Vehicles, Chassis, Companions)
    const contVitalsEl = document.getElementById("play-container-vitals");
    if (contVitalsEl) {
      contVitalsEl.innerHTML = "";
      const contAttrs = (currentCharacter.attributes || []).filter(a => a.isContainer);
      if (contAttrs.length > 0) {
        let vitalsHtml = `<div style="font-size: 12pt; font-weight: 700; color: var(--accent-primary); text-transform: uppercase; margin-bottom: 0.5rem;">🛡️ Vehicles, Chassis & Companion Vitals</div>`;
        contAttrs.forEach(ca => {
          const cd = currentCharacter.getContainerDerived(ca.id);
          const cType = ca.containerType || "item";
          const cIcon = (cType === "chassis") ? "🤖" : ((cType === "companion") ? "🐾" : ((cType === "alternate_form") ? "✨" : "📦"));
          vitalsHtml += `
            <div style="background: rgba(0, 0, 0, 0.2); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 0.5rem 0.75rem; margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
              <div>
                <strong>${cIcon} ${escapeHtml(ca.name)}</strong>
                <span class="tag-pill">${cType.toUpperCase()}</span>
                ${ca.containerStats && (ca.containerStats.body > 0 || ca.containerStats.mind > 0 || ca.containerStats.soul > 0) ? `<span style="color: var(--text-muted); font-size: 12pt; margin-left: 0.3rem;">(Body ${ca.containerStats.body}, Mind ${ca.containerStats.mind}, Soul ${ca.containerStats.soul})</span>` : ""}
              </div>
              <div style="display: flex; gap: 0.6rem; align-items: center; font-size: 12pt; flex-wrap: wrap;">
                <span style="background: rgba(239, 68, 68, 0.15); border: 1px solid var(--color-health); border-radius: 4px; padding: 0.1rem 0.4rem;">
                  Total Health: <strong style="color: var(--color-health);">${cd?.maxHealth || 0} HP</strong>
                </span>
                <span style="background: rgba(59, 130, 246, 0.15); border: 1px solid var(--color-armour); border-radius: 4px; padding: 0.1rem 0.4rem;">
                  Armour: <strong style="color: var(--accent-primary);">${cd?.armorRating || 0} AR</strong>
                </span>
                <span style="color: var(--text-muted);">
                  CV: <strong>${cd?.baseCV || 0}</strong> • DM: <strong>${cd?.damageMultiplier || 5}</strong>
                </span>
              </div>
            </div>
          `;
        });
        contVitalsEl.innerHTML = vitalsHtml;
      }
    }

    // Conditions
    const condContainer = document.getElementById("conditions-container");
    condContainer.innerHTML = "";
    CONDITIONS.forEach(cond => {
      const isActive = currentCharacter.conditions.includes(cond.id);
      const btn = document.createElement("button");
      btn.className = `btn btn-sm ${isActive ? "btn-danger" : "btn-secondary"}`;
      btn.textContent = cond.label;
      btn.title = cond.desc;
      btn.addEventListener("click", () => {
        if (isActive) {
          currentCharacter.conditions = currentCharacter.conditions.filter(c => c !== cond.id);
        } else {
          currentCharacter.conditions.push(cond.id);
        }
        saveCurrentCharacter(true);
        renderDerivedStats();
        renderPlayMode();
      });
      condContainer.appendChild(btn);
    });

    // Session Notes
    document.getElementById("play-session-notes").value = currentCharacter.sessionNotes || "";

    // Quick Roll Modifiers
    const bodyInfo = currentCharacter.getTraitRollInfo("stat", "body");
    const mindInfo = currentCharacter.getTraitRollInfo("stat", "mind");
    const soulInfo = currentCharacter.getTraitRollInfo("stat", "soul");
    const atkInfo = currentCharacter.getTraitRollInfo("cv", "acv");
    const meleeAtkInfo = currentCharacter.getTraitRollInfo("cv", "melee_attack");
    const rangedAtkInfo = currentCharacter.getTraitRollInfo("cv", "ranged_attack");
    const defInfo = currentCharacter.getTraitRollInfo("cv", "dcv");
    const meleeDefInfo = currentCharacter.getTraitRollInfo("cv", "melee_defence");
    const initInfo = currentCharacter.getTraitRollInfo("cv", "initiative");

    const formatMod = (val) => val >= 0 ? `+${val}` : `${val}`;

    const playBodyMod = document.getElementById("play-roll-body-mod");
    if (playBodyMod) playBodyMod.textContent = formatMod(bodyInfo.totalModifier);
    const playMindMod = document.getElementById("play-roll-mind-mod");
    if (playMindMod) playMindMod.textContent = formatMod(mindInfo.totalModifier);
    const playSoulMod = document.getElementById("play-roll-soul-mod");
    if (playSoulMod) playSoulMod.textContent = formatMod(soulInfo.totalModifier);

    const playAtkMod = document.getElementById("play-roll-attack-mod");
    if (playAtkMod) playAtkMod.textContent = formatMod(atkInfo.totalModifier);
    const playMeleeAtkMod = document.getElementById("play-roll-melee-atk-mod");
    if (playMeleeAtkMod) playMeleeAtkMod.textContent = formatMod(meleeAtkInfo.totalModifier);
    const playRangedAtkMod = document.getElementById("play-roll-ranged-atk-mod");
    if (playRangedAtkMod) playRangedAtkMod.textContent = formatMod(rangedAtkInfo.totalModifier);

    const playDefMod = document.getElementById("play-roll-defence-mod");
    if (playDefMod) playDefMod.textContent = formatMod(defInfo.totalModifier);
    const playMeleeDefMod = document.getElementById("play-roll-melee-def-mod");
    if (playMeleeDefMod) playMeleeDefMod.textContent = formatMod(meleeDefInfo.totalModifier);
    const playInitMod = document.getElementById("play-roll-init-mod");
    if (playInitMod) playInitMod.textContent = formatMod(initInfo.totalModifier);
    const btnRollInitEl = document.getElementById("btn-roll-initiative");
    if (btnRollInitEl && initInfo.breakdown) {
      btnRollInitEl.title = `Initiative Check (No TN): ${initInfo.breakdown}`;
    }

    // Quick Active Power Checks Grid
    const powersSection = document.getElementById("play-powers-section");
    const powersGrid = document.getElementById("play-powers-grid");
    if (powersGrid) {
      powersGrid.innerHTML = "";
      const rollableAttrs = [];
      (currentCharacter.attributes || []).forEach(a => {
        if (BESM4ECharacter.isRollableAttribute(a)) {
          rollableAttrs.push({ attr: a, containerId: null, containerName: null });
        }
        if (a.isContainer && a.containerTraits && a.containerTraits.attributes) {
          a.containerTraits.attributes.forEach(ca => {
            if (BESM4ECharacter.isRollableAttribute(ca)) {
              rollableAttrs.push({ attr: ca, containerId: a.id, containerName: a.name });
            }
          });
        }
      });

      if (rollableAttrs.length === 0) {
        if (powersSection) powersSection.style.display = "none";
      } else {
        if (powersSection) powersSection.style.display = "block";
        rollableAttrs.forEach(item => {
          const rInfo = currentCharacter.getTraitRollInfo("attribute", item.attr.id, { containerId: item.containerId });
          const btn = document.createElement("button");
          btn.className = "btn btn-secondary btn-sm quick-roll-btn";
          const contTag = item.containerName ? ` [${item.containerName}]` : "";
          btn.innerHTML = `✨ ${escapeHtml(item.attr.name)}${contTag} (${formatMod(rInfo.totalModifier)})`;
          btn.title = `${rInfo.label}: ${rInfo.breakdown}`;
          btn.addEventListener("click", () => {
            triggerRoll(rInfo);
          });
          powersGrid.appendChild(btn);
        });
      }
    }

    // Quick Skill Groups & Individual Skills Roll Grid
    const skillsGrid = document.getElementById("play-skills-grid");
    skillsGrid.innerHTML = "";
    const hasAnyRollSkills = currentCharacter.skillGroups.length > 0 || (currentCharacter.skills && currentCharacter.skills.length > 0);
    if (!hasAnyRollSkills) {
      skillsGrid.innerHTML = `<div style="font-size: 12pt; color: var(--text-dim); grid-column: span 2;">No skills configured.</div>`;
    } else {
      const sortedSkillGroups = currentCharacter.getSortedSkillGroups ? currentCharacter.getSortedSkillGroups() : sortTraitsList(currentCharacter.skillGroups);
      sortedSkillGroups.forEach(sg => {
        const rInfo = currentCharacter.getTraitRollInfo("skill_group", sg.id);
        const constituentSkills = BESM4E_RULES.getConstituentSkills(sg.id);
        const skillList = constituentSkills.map(s => s.name).join(", ");
        const btn = document.createElement("button");
        btn.className = "btn btn-secondary btn-sm quick-roll-btn";
        btn.textContent = `${sg.name} (${formatMod(rInfo.totalModifier)})`;
        btn.title = `${rInfo.label}: ${rInfo.breakdown}${skillList ? `\nCovers: ${skillList}` : ""}`;
        btn.addEventListener("click", () => {
          triggerRoll(rInfo);
        });
        skillsGrid.appendChild(btn);
      });

      const sortedSkills = currentCharacter.getSortedSkills ? currentCharacter.getSortedSkills() : sortTraitsList(currentCharacter.skills || []);
      sortedSkills.forEach(sk => {
        const rInfo = currentCharacter.getTraitRollInfo("skill", sk.id);
        const btn = document.createElement("button");
        btn.className = "btn btn-secondary btn-sm quick-roll-btn";
        const spec = sk.specialization ? ` (${sk.specialization})` : "";
        btn.textContent = `${sk.name}${spec} (${formatMod(rInfo.totalModifier)})`;
        btn.title = `${rInfo.label}: ${rInfo.breakdown}`;
        btn.addEventListener("click", () => {
          triggerRoll(rInfo);
        });
        skillsGrid.appendChild(btn);
      });
    }

    // Also add container skills and skill groups if any (e.g. Companion skills)
    const sortedAttrs = currentCharacter.getSortedAttributes ? currentCharacter.getSortedAttributes() : sortTraitsList(currentCharacter.attributes);
    sortedAttrs.forEach(attr => {
      if (attr.isContainer && attr.containerTraits) {
        sortTraitsList(attr.containerTraits.skillGroups || []).forEach(cs => {
          const rInfo = currentCharacter.getTraitRollInfo("skill_group", cs.id, { containerId: attr.id });
          const constituentSkills = BESM4E_RULES.getConstituentSkills(cs.id);
          const skillList = constituentSkills.map(s => s.name).join(", ");
          const btn = document.createElement("button");
          btn.className = "btn btn-secondary btn-sm quick-roll-btn";
          btn.textContent = `${cs.name} [${attr.name}] (${formatMod(rInfo.totalModifier)})`;
          btn.title = `${rInfo.label}: ${rInfo.breakdown}${skillList ? `\nCovers: ${skillList}` : ""}`;
          btn.addEventListener("click", () => {
            triggerRoll(rInfo);
          });
          skillsGrid.appendChild(btn);
        });

        sortTraitsList(attr.containerTraits.skills || []).forEach(csk => {
          const rInfo = currentCharacter.getTraitRollInfo("skill", csk.id, { containerId: attr.id });
          const btn = document.createElement("button");
          btn.className = "btn btn-secondary btn-sm quick-roll-btn";
          const spec = csk.specialization ? ` (${csk.specialization})` : "";
          btn.textContent = `${csk.name}${spec} [${attr.name}] (${formatMod(rInfo.totalModifier)})`;
          btn.title = `${rInfo.label}: ${rInfo.breakdown}`;
          btn.addEventListener("click", () => {
            triggerRoll(rInfo);
          });
          skillsGrid.appendChild(btn);
        });
      }
    });

    // Quick Weapons & Attacks List (Character weapons + Container weapons)
    const weaponsListEl = document.getElementById("play-weapons-list");
    if (weaponsListEl) {
      weaponsListEl.innerHTML = "";
      const allWeapons = currentCharacter.getAllWeapons();
      if (allWeapons.length === 0) {
        weaponsListEl.innerHTML = `<div style="font-size: 12pt; color: var(--text-dim);">No weapons or custom attacks configured.</div>`;
      } else {
        allWeapons.forEach(w => {
          const isMelee = (w.range || "").toLowerCase().includes("melee");
          const dm = isMelee ? derived.meleeDamageMultiplier : derived.damageMultiplier;
          const dmg = w.level * dm;
          const sourceBadge = w.containerName ? `<span class="tag-pill" style="color: var(--accent-primary);">${escapeHtml(w.containerName)}</span>` : "";
          const enhText = w.enhancements && w.enhancements !== "None" ? `✨ ${w.enhancements}` : "";
          const limText = w.limiters && w.limiters !== "None" ? `⚠️ ${w.limiters}` : "";
          const tagsDesc = [enhText, limText].filter(Boolean).join(" | ") || "Standard Properties";

          const rInfo = currentCharacter.getTraitRollInfo("weapon", w.id, { containerId: w.containerId });

          const row = document.createElement("div");
          row.className = "item-row";
          row.style.padding = "0.4rem 0.6rem";
          row.innerHTML = `
            <div class="item-info">
              <div class="item-name" style="font-size: 12pt;">
                ${escapeHtml(w.name)}
                ${sourceBadge}
                <span class="tag-pill" style="color: var(--color-warning);">Base Dmg: ${dmg}</span>
                <span class="tag-pill">${escapeHtml(w.range)}</span>
              </div>
              <div class="item-sub" style="font-size: 12pt;">${escapeHtml(tagsDesc)}</div>
            </div>
            <div class="item-controls">
              <button type="button" class="btn btn-secondary btn-sm quick-roll-btn btn-roll-wpn" title="${escapeHtml(rInfo.label)}: ${escapeHtml(rInfo.breakdown)}">
                ⚔️ Roll Attack (${formatMod(rInfo.totalModifier)})
              </button>
            </div>
          `;
          row.querySelector(".btn-roll-wpn").addEventListener("click", () => {
            triggerRoll(rInfo);
          });
          weaponsListEl.appendChild(row);
        });
      }
    }

    // Render Live Play Roller Log
    renderPlayRollHistory();
  }

  // ========================================================================
  // Live Play Roller Log & History
  // ========================================================================
  function renderPlayRollHistory() {
    const lastRollDisplay = document.getElementById("play-last-roll-display");
    const historyList = document.getElementById("play-roll-history-list");
    const historyCount = document.getElementById("play-roll-history-count");
    if (!lastRollDisplay || !historyList) return;

    if (!currentCharacter) {
      lastRollDisplay.innerHTML = '<span style="color: var(--text-muted); font-size: 12pt; font-style: italic;">No character loaded.</span>';
      if (historyCount) historyCount.textContent = "0";
      historyList.innerHTML = '<div class="play-roll-history-empty" style="font-size: 12pt; color: var(--text-muted); padding: 0.6rem; text-align: center;">No character loaded.</div>';
      return;
    }

    const history = Array.isArray(currentCharacter.rollHistory) ? currentCharacter.rollHistory : [];
    if (historyCount) {
      historyCount.textContent = String(history.length);
    }

    // Render Last Roll banner (first row)
    const lastRoll = currentCharacter.getLastRoll();
    if (!lastRoll) {
      lastRollDisplay.innerHTML = '<span style="color: var(--text-muted); font-size: 12pt; font-style: italic;">No rolls logged yet for this character.</span>';
    } else {
      const modStr = lastRoll.modifier !== 0 ? (lastRoll.modifier > 0 ? ` + ${lastRoll.modifier}` : ` - ${Math.abs(lastRoll.modifier)}`) : "";
      const hasTarget = lastRoll.targetNumber !== null && lastRoll.targetNumber !== undefined;
      
      let evalBadge = "";
      if (hasTarget) {
        if (lastRoll.isCriticalSuccess) {
          evalBadge = '<span class="tag-pill" style="color: var(--color-success); border-color: var(--color-success); font-size: 12pt; font-weight: 700; flex-shrink: 0; white-space: nowrap;">★ TRIUMPH!</span>';
        } else if (lastRoll.isCriticalFumble) {
          evalBadge = '<span class="tag-pill" style="color: var(--color-danger); border-color: var(--color-danger); font-size: 12pt; font-weight: 700; flex-shrink: 0; white-space: nowrap;">💀 FUMBLE!</span>';
        } else if (lastRoll.success) {
          evalBadge = `<span class="tag-pill" style="color: var(--color-success); border-color: var(--color-success); font-size: 12pt; flex-shrink: 0; white-space: nowrap;">✓ SUCCESS (+${lastRoll.margin})</span>`;
        } else {
          evalBadge = `<span class="tag-pill" style="color: var(--color-danger); border-color: var(--color-danger); font-size: 12pt; flex-shrink: 0; white-space: nowrap;">✗ FAILED (${lastRoll.margin})</span>`;
        }
      }

      const dateTimeText = lastRoll.timestamp || ([lastRoll.date, lastRoll.time].filter(Boolean).join(", ") || "");

      lastRollDisplay.innerHTML = `
        <span style="font-weight: 600; color: var(--text-main); font-size: 12pt;">${escapeHtml(lastRoll.label || "Action Check")}</span>
        <span class="tag-pill" style="font-size: 12pt; font-weight: 700; color: var(--accent-primary); border-color: var(--accent-primary); flex-shrink: 0; white-space: nowrap;">Total: ${lastRoll.total}</span>
        <span style="color: var(--text-muted); font-size: 12pt; flex-shrink: 0; white-space: nowrap;">(${lastRoll.diceSum}${modStr})</span>
        ${evalBadge}
        ${dateTimeText ? `<span style="color: var(--text-muted); font-size: 12pt; margin-left: 2px; flex-shrink: 0; white-space: nowrap;">🕒 ${escapeHtml(dateTimeText)}</span>` : ""}
      `;
    }

    // Render scrollable 10-row history dropdown list (newest first)
    historyList.innerHTML = buildPlayRollHistoryRowsHtml(history);

    // Keep pop-out window synchronized if open
    syncPlayHistoryPopout();
  }

  function buildPlayRollHistoryRowsHtml(history) {
    if (!Array.isArray(history) || history.length === 0) {
      return '<div class="play-roll-history-empty" style="font-size: 12pt; color: var(--text-muted); padding: 0.6rem; text-align: center; font-style: italic;">No rolls recorded for this character yet. Use Quick Rolls or the Dice Roller to make rolls.</div>';
    }
    const reversed = history.slice().reverse();
    return reversed.map(r => {
      const modStr = r.modifier !== 0 ? (r.modifier > 0 ? ` + ${r.modifier}` : ` - ${Math.abs(r.modifier)}`) : "";
      const hasTarget = r.targetNumber !== null && r.targetNumber !== undefined;

      let evalBadge = "";
      if (hasTarget) {
        if (r.isCriticalSuccess) {
          evalBadge = '<span class="tag-pill" style="color: var(--color-success); border-color: var(--color-success); font-size: 12pt; font-weight: 700;">★ TRIUMPH!</span>';
        } else if (r.isCriticalFumble) {
          evalBadge = '<span class="tag-pill" style="color: var(--color-danger); border-color: var(--color-danger); font-size: 12pt; font-weight: 700;">💀 FUMBLE!</span>';
        } else if (r.success) {
          evalBadge = `<span class="tag-pill" style="color: var(--color-success); border-color: var(--color-success); font-size: 12pt;">✓ SUCCESS (+${r.margin})</span>`;
        } else {
          evalBadge = `<span class="tag-pill" style="color: var(--color-danger); border-color: var(--color-danger); font-size: 12pt;">✗ FAILED (${r.margin})</span>`;
        }
      }

      const dateStr = r.date || "";
      const timeStr = r.time || "";

      return `
        <div class="play-roll-history-row" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.4rem; padding: 0.45rem 0.6rem; background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); font-size: 12pt;">
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
            <span style="font-weight: 600; color: var(--text-main); font-size: 12pt;">${escapeHtml(r.label || "Action Check")}</span>
            <span class="tag-pill" style="font-size: 12pt; font-weight: 700; color: var(--accent-primary); border-color: var(--accent-primary);">Total: ${r.total}</span>
            <span style="color: var(--text-muted); font-size: 12pt;">(${r.diceSum}${modStr})</span>
            ${evalBadge}
          </div>
          <div style="display: flex; align-items: center; gap: 0.5rem; font-size: 12pt; color: var(--text-muted); white-space: nowrap;">
            ${dateStr ? `<span>📅 ${escapeHtml(dateStr)}</span>` : ""}
            ${timeStr ? `<span>🕒 ${escapeHtml(timeStr)}</span>` : ""}
          </div>
        </div>
      `;
    }).join("");
  }

  // ========================================================================
  // Live Play Roll History Pop-out Window (with Size & Position Memory)
  // ========================================================================
  var PLAY_HISTORY_POPOUT_BOUNDS_KEY = "besm4e_roll_history_popout_bounds";
  var playHistoryPopoutWindow = null;
  var playHistoryPopoutTracker = null;
  var lastSavedPopoutBoundsStr = "";

  function loadPlayHistoryPopoutBounds() {
    const defaultWidth = 640;
    const defaultHeight = 520;
    const defaultLeft = Math.max(40, Math.round((window.screenX || 100) + 60));
    const defaultTop = Math.max(40, Math.round((window.screenY || 80) + 60));
    const defaults = { left: defaultLeft, top: defaultTop, width: defaultWidth, height: defaultHeight };

    try {
      const raw = localStorage.getItem(PLAY_HISTORY_POPOUT_BOUNDS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      const width = Number.isFinite(parsed.width) ? Math.max(360, Math.round(parsed.width)) : defaultWidth;
      const height = Number.isFinite(parsed.height) ? Math.max(260, Math.round(parsed.height)) : defaultHeight;
      const left = Number.isFinite(parsed.left) ? Math.round(parsed.left) : defaultLeft;
      const top = Number.isFinite(parsed.top) ? Math.round(parsed.top) : defaultTop;
      return { left, top, width, height };
    } catch (e) {
      return defaults;
    }
  }

  function savePlayHistoryPopoutBounds(win) {
    if (!win || win.closed) return;
    try {
      const left = Number.isFinite(win.screenX) ? Math.round(win.screenX) : (Number.isFinite(win.screenLeft) ? Math.round(win.screenLeft) : 100);
      const top = Number.isFinite(win.screenY) ? Math.round(win.screenY) : (Number.isFinite(win.screenTop) ? Math.round(win.screenTop) : 100);
      const width = Number.isFinite(win.innerWidth) && win.innerWidth >= 240 ? Math.round(win.innerWidth) : 640;
      const height = Number.isFinite(win.innerHeight) && win.innerHeight >= 180 ? Math.round(win.innerHeight) : 520;
      const boundsStr = JSON.stringify({ left, top, width, height });
      if (boundsStr !== lastSavedPopoutBoundsStr) {
        localStorage.setItem(PLAY_HISTORY_POPOUT_BOUNDS_KEY, boundsStr);
        lastSavedPopoutBoundsStr = boundsStr;
      }
    } catch (e) {
      // Ignore cross-origin or closed window access errors
    }
  }

  function syncPlayHistoryPopout() {
    if (!playHistoryPopoutWindow || playHistoryPopoutWindow.closed) return;
    try {
      const doc = playHistoryPopoutWindow.document;
      const activeTheme = document.documentElement.getAttribute("data-theme") || "dark";
      doc.documentElement.setAttribute("data-theme", activeTheme);

      const charName = currentCharacter ? (currentCharacter.name || "Unnamed Character") : "No Character Loaded";
      const history = (currentCharacter && Array.isArray(currentCharacter.rollHistory)) ? currentCharacter.rollHistory : [];

      const titleEl = doc.getElementById("popout-char-name");
      if (titleEl) titleEl.textContent = charName;

      const countEl = doc.getElementById("popout-roll-count");
      if (countEl) countEl.textContent = String(history.length);

      const listEl = doc.getElementById("popout-roll-history-list");
      if (listEl) {
        listEl.innerHTML = buildPlayRollHistoryRowsHtml(history);
      }

      doc.title = `Roll History — ${charName} | BESM 4E`;
    } catch (e) {
      // Ignore if popout is closing
    }
  }

  function openPlayHistoryPopout() {
    closePlayHistoryPopover();

    if (playHistoryPopoutWindow && !playHistoryPopoutWindow.closed) {
      syncPlayHistoryPopout();
      playHistoryPopoutWindow.focus();
      return;
    }

    const bounds = loadPlayHistoryPopoutBounds();
    const features = `width=${bounds.width},height=${bounds.height},left=${bounds.left},top=${bounds.top},resizable=yes,scrollbars=yes`;
    const popout = window.open("", "besm4e_roll_history_popout", features);
    if (!popout) {
      showToast("Pop-up blocked by browser. Please allow pop-ups to use Pop Out.");
      return;
    }

    playHistoryPopoutWindow = popout;
    const activeTheme = document.documentElement.getAttribute("data-theme") || "dark";
    const charName = currentCharacter ? (currentCharacter.name || "Unnamed Character") : "No Character Loaded";

    popout.document.open();
    popout.document.write(`<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(activeTheme)}">
<head>
  <meta charset="UTF-8">
  <title>Roll History — ${escapeHtml(charName)} | BESM 4E</title>
  <style>
    :root {
      --bg-main: #0b0f19;
      --bg-surface: #111827;
      --bg-card: #1f2937;
      --border-subtle: #374151;
      --text-main: #f9fafb;
      --text-muted: #9ca3af;
      --accent-primary: #06b6d4;
      --color-danger: #ef4444;
      --color-success: #10b981;
      --radius-sm: 4px;
      --radius-md: 8px;
      --font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    [data-theme="light"] {
      --bg-main: #f3f4f6;
      --bg-surface: #ffffff;
      --bg-card: #f9fafb;
      --border-subtle: #e5e7eb;
      --text-main: #111827;
      --text-muted: #4b5563;
      --accent-primary: #0284c7;
      --color-danger: #b91c1c;
      --color-success: #047857;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      background: var(--bg-main);
      color: var(--text-main);
      font-family: var(--font-family);
      font-size: 12pt;
    }
    .popout-shell {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    .popout-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.65rem 0.85rem;
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border-subtle);
      flex-shrink: 0;
    }
    .popout-title {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-weight: 700;
      font-size: 12pt;
      color: var(--accent-primary);
    }
    .tag-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.1rem 0.5rem;
      border-radius: 999px;
      border: 1px solid var(--border-subtle);
      background: rgba(255, 255, 255, 0.04);
      font-size: 12pt;
      line-height: 1.3;
    }
    .btn {
      cursor: pointer;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-subtle);
      padding: 0.3rem 0.65rem;
      font-size: 12pt;
      font-family: inherit;
      font-weight: 600;
      background: var(--bg-card);
      color: var(--text-main);
    }
    .btn-danger {
      background: rgba(239, 68, 68, 0.15);
      border-color: var(--color-danger);
      color: var(--color-danger);
    }
    .btn-danger:hover {
      background: var(--color-danger);
      color: #ffffff;
    }
    .popout-confirm-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.55rem 0.85rem;
      background: rgba(239, 68, 68, 0.12);
      border-bottom: 1px solid var(--color-danger);
      font-size: 12pt;
    }
    .popout-body {
      flex: 1;
      overflow-y: auto;
      padding: 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .play-roll-history-row:hover {
      border-color: var(--accent-primary) !important;
    }
  </style>
</head>
<body>
  <div class="popout-shell">
    <div class="popout-header">
      <div class="popout-title">
        <span>📜 Roll History</span>
        <span style="color: var(--text-muted); font-weight: 500;">—</span>
        <span id="popout-char-name" style="color: var(--text-main);">${escapeHtml(charName)}</span>
        <span class="tag-pill" id="popout-roll-count">0</span>
      </div>
      <div style="display: flex; align-items: center; gap: 0.45rem;">
        <button type="button" class="btn btn-danger" id="btn-popout-clear">🗑️ Clear</button>
      </div>
    </div>
    <div class="popout-confirm-bar" id="popout-confirm-bar">
      <span id="popout-confirm-msg">Clear all roll history for this character?</span>
      <div style="display: flex; gap: 0.4rem;">
        <button type="button" class="btn" id="btn-popout-confirm-cancel">Cancel</button>
        <button type="button" class="btn btn-danger" id="btn-popout-confirm-yes">Clear History</button>
      </div>
    </div>
    <div class="popout-body" id="popout-roll-history-list"></div>
  </div>
</body>
</html>`);
    popout.document.close();

    // Wire clear controls inside the pop-out window
    const btnPopoutClear = popout.document.getElementById("btn-popout-clear");
    const confirmBar = popout.document.getElementById("popout-confirm-bar");
    const confirmMsg = popout.document.getElementById("popout-confirm-msg");
    const btnCancel = popout.document.getElementById("btn-popout-confirm-cancel");
    const btnYes = popout.document.getElementById("btn-popout-confirm-yes");

    if (btnPopoutClear && confirmBar) {
      btnPopoutClear.addEventListener("click", () => {
        if (!currentCharacter || !currentCharacter.rollHistory || currentCharacter.rollHistory.length === 0) {
          return;
        }
        if (confirmMsg) {
          confirmMsg.textContent = `Clear all ${currentCharacter.rollHistory.length} roll(s) for ${currentCharacter.name || "this character"}?`;
        }
        confirmBar.style.display = "flex";
      });
    }
    if (btnCancel && confirmBar) {
      btnCancel.addEventListener("click", () => {
        confirmBar.style.display = "none";
      });
    }
    if (btnYes && confirmBar) {
      btnYes.addEventListener("click", () => {
        if (currentCharacter) {
          currentCharacter.clearRollHistory();
          saveCurrentCharacter(true);
          renderPlayRollHistory();
          showToast("Roll history cleared.");
        }
        confirmBar.style.display = "none";
      });
    }

    syncPlayHistoryPopout();

    // Persist size and position on resize, move (polled), and close
    lastSavedPopoutBoundsStr = "";
    popout.addEventListener("resize", () => savePlayHistoryPopoutBounds(popout));
    popout.addEventListener("beforeunload", () => {
      savePlayHistoryPopoutBounds(popout);
      if (playHistoryPopoutTracker) {
        clearInterval(playHistoryPopoutTracker);
        playHistoryPopoutTracker = null;
      }
      playHistoryPopoutWindow = null;
    });

    if (playHistoryPopoutTracker) {
      clearInterval(playHistoryPopoutTracker);
    }
    playHistoryPopoutTracker = setInterval(() => {
      if (!playHistoryPopoutWindow || playHistoryPopoutWindow.closed) {
        clearInterval(playHistoryPopoutTracker);
        playHistoryPopoutTracker = null;
        playHistoryPopoutWindow = null;
        return;
      }
      savePlayHistoryPopoutBounds(playHistoryPopoutWindow);
    }, 500);
  }

  window.addEventListener("beforeunload", () => {
    if (playHistoryPopoutWindow && !playHistoryPopoutWindow.closed) {
      savePlayHistoryPopoutBounds(playHistoryPopoutWindow);
      playHistoryPopoutWindow.close();
    }
  });

  // Play Mode Roller Log Pop-over & Event Listeners
  function openPlayHistoryPopover() {
    const dropdown = document.getElementById("play-roll-history-dropdown");
    const caret = document.getElementById("play-history-caret");
    const btnToggle = document.getElementById("btn-toggle-play-history");
    if (!dropdown) return;
    dropdown.style.display = "block";
    if (btnToggle) btnToggle.setAttribute("aria-expanded", "true");
    if (caret) caret.style.transform = "rotate(180deg)";
  }

  function closePlayHistoryPopover() {
    const dropdown = document.getElementById("play-roll-history-dropdown");
    const caret = document.getElementById("play-history-caret");
    const btnToggle = document.getElementById("btn-toggle-play-history");
    if (!dropdown) return;
    dropdown.style.display = "none";
    if (btnToggle) btnToggle.setAttribute("aria-expanded", "false");
    if (caret) caret.style.transform = "rotate(0deg)";
  }

  function togglePlayHistoryPopover() {
    const dropdown = document.getElementById("play-roll-history-dropdown");
    if (!dropdown) return;
    const isHidden = dropdown.style.display === "none" || dropdown.style.display === "";
    if (isHidden) {
      openPlayHistoryPopover();
    } else {
      closePlayHistoryPopover();
    }
  }

  const btnTogglePlayHistory = document.getElementById("btn-toggle-play-history");
  if (btnTogglePlayHistory) {
    btnTogglePlayHistory.addEventListener("click", (e) => {
      e.stopPropagation();
      togglePlayHistoryPopover();
    });
  }

  const btnPopoutPlayHistory = document.getElementById("btn-popout-play-history");
  if (btnPopoutPlayHistory) {
    btnPopoutPlayHistory.addEventListener("click", (e) => {
      e.stopPropagation();
      openPlayHistoryPopout();
    });
  }

  const btnClosePlayHistory = document.getElementById("btn-close-play-history");
  if (btnClosePlayHistory) {
    btnClosePlayHistory.addEventListener("click", (e) => {
      e.stopPropagation();
      closePlayHistoryPopover();
    });
  }

  // Close popover when clicking outside of #play-roller-log-card
  document.addEventListener("click", (e) => {
    const card = document.getElementById("play-roller-log-card");
    if (card && !card.contains(e.target)) {
      closePlayHistoryPopover();
    }
  });

  // Close popover on Escape key
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closePlayHistoryPopover();
    }
  });

  const btnClearPlayHistory = document.getElementById("btn-clear-play-history");
  if (btnClearPlayHistory) {
    btnClearPlayHistory.addEventListener("click", () => {
      if (!currentCharacter) {
        showToast("No character loaded.");
        return;
      }
      const count = currentCharacter.rollHistory ? currentCharacter.rollHistory.length : 0;
      if (count === 0) {
        showToast("Roll history is already empty.");
        return;
      }
      showAppConfirm(
        `Clear all ${count} roll(s) from the roll history for ${currentCharacter.name || "this character"}?`,
        () => {
          currentCharacter.clearRollHistory();
          saveCurrentCharacter(true);
          renderPlayRollHistory();
          showToast("Roll history cleared.");
        },
        null,
        { title: "🗑️ Clear Roll History", confirmText: "Clear History", confirmClass: "btn-danger" }
      );
    });
  }

  // Health Quick Controls
  document.getElementById("btn-dmg-1").addEventListener("click", () => {
    currentCharacter.applyDamage(1, true);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-dmg-5").addEventListener("click", () => {
    currentCharacter.applyDamage(5, true);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-dmg-10").addEventListener("click", () => {
    currentCharacter.applyDamage(10, true);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-heal-1").addEventListener("click", () => {
    currentCharacter.applyHealing(1);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-heal-5").addEventListener("click", () => {
    currentCharacter.applyHealing(5);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-heal-10").addEventListener("click", () => {
    currentCharacter.applyHealing(10);
    saveCurrentCharacter(true);
    renderPlayMode();
  });

  // Incoming Attack Resolver
  document.getElementById("btn-resolve-damage").addEventListener("click", () => {
    const dmg = parseInt(document.getElementById("play-incoming-dmg").value, 10);
    if (isNaN(dmg) || dmg < 0) return;
    const res = currentCharacter.applyDamage(dmg, false);
    saveCurrentCharacter(true);
    renderPlayMode();

    let msg = `Incoming ${dmg} DMG. Armour absorbed ${res.absorbedByArmor}. ${res.damageDealt} dealt to Health.`;
    if (res.isShocked) msg += " ⚠️ SHOCK THRESHOLD EXCEEDED!";
    if (res.isIncapacitated) msg += " 💀 INCAPACITATED!";
    document.getElementById("play-dmg-feedback").textContent = msg;
    showToast(msg, 3500);
  });

  document.getElementById("btn-bypass-damage").addEventListener("click", () => {
    const dmg = parseInt(document.getElementById("play-incoming-dmg").value, 10);
    if (isNaN(dmg) || dmg < 0) return;
    const res = currentCharacter.applyDamage(dmg, true);
    saveCurrentCharacter(true);
    renderPlayMode();
    const msg = `Armour bypassed! ${res.damageDealt} dealt to Health.`;
    document.getElementById("play-dmg-feedback").textContent = msg;
    showToast(msg, 3000);
  });

  // Energy Controls
  document.getElementById("btn-ep-spend-1").addEventListener("click", () => {
    currentCharacter.spendEnergy(1);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-ep-spend-5").addEventListener("click", () => {
    currentCharacter.spendEnergy(5);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-ep-spend-10").addEventListener("click", () => {
    if (currentCharacter.spendEnergy(10)) {
      saveCurrentCharacter(true);
      renderPlayMode();
      showToast("⚡ Dramatic Feat: Spent 10 EP (+1 roll bonus)!");
    } else {
      showAppAlert("Not enough Energy Points to spend 10 EP.", "Insufficient Energy");
    }
  });
  document.getElementById("btn-ep-recover-5").addEventListener("click", () => {
    currentCharacter.restoreEnergy(5);
    saveCurrentCharacter(true);
    renderPlayMode();
  });
  document.getElementById("btn-ep-recover-max").addEventListener("click", () => {
    const derived = currentCharacter.getDerived();
    currentCharacter.currentEnergy = derived.maxEnergy;
    saveCurrentCharacter(true);
    renderPlayMode();
    showToast("Energy restored to maximum!");
  });

  const btnResetHp = document.getElementById("btn-reset-hp");
  if (btnResetHp) {
    btnResetHp.addEventListener("click", () => {
      if (!currentCharacter) return;
      const hp = currentCharacter.resetHealth();
      saveCurrentCharacter(true);
      renderPlayMode();
      showToast(`Health Points reset to maximum (${hp} HP)`);
    });
  }

  const btnResetEp = document.getElementById("btn-reset-ep");
  if (btnResetEp) {
    btnResetEp.addEventListener("click", () => {
      if (!currentCharacter) return;
      const ep = currentCharacter.resetEnergy();
      saveCurrentCharacter(true);
      renderPlayMode();
      showToast(`Energy Points reset to maximum (${ep} EP)`);
    });
  }

  document.getElementById("btn-play-full-rest").addEventListener("click", () => {
    showAppConfirm(
      "Take a Full Rest? This fully recovers Health, Energy, and clears conditions.",
      () => {
        currentCharacter.fullRest();
        saveCurrentCharacter(true);
        renderPlayMode();
        showToast("Full Rest: Health and Energy restored!");
      },
      null,
      { title: "🛌 Full Rest", confirmText: "Take Rest", confirmClass: "btn-primary" }
    );
  });

  document.getElementById("play-session-notes").addEventListener("input", (e) => {
    currentCharacter.sessionNotes = e.target.value;
    saveCurrentCharacter(true);
  });

  // Quick Roll Buttons in Play Mode
  document.getElementById("btn-roll-body").addEventListener("click", () => {
    triggerRoll(currentCharacter.getTraitRollInfo("stat", "body"));
  });
  document.getElementById("btn-roll-mind").addEventListener("click", () => {
    triggerRoll(currentCharacter.getTraitRollInfo("stat", "mind"));
  });
  document.getElementById("btn-roll-soul").addEventListener("click", () => {
    triggerRoll(currentCharacter.getTraitRollInfo("stat", "soul"));
  });
  document.getElementById("btn-roll-attack").addEventListener("click", () => {
    triggerRoll(currentCharacter.getTraitRollInfo("cv", "acv"));
  });
  const btnPlayMeleeAtk = document.getElementById("btn-roll-melee-attack");
  if (btnPlayMeleeAtk) {
    btnPlayMeleeAtk.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "melee_attack"));
    });
  }
  const btnPlayRangedAtk = document.getElementById("btn-roll-ranged-attack");
  if (btnPlayRangedAtk) {
    btnPlayRangedAtk.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "ranged_attack"));
    });
  }
  document.getElementById("btn-roll-defence").addEventListener("click", () => {
    triggerRoll(currentCharacter.getTraitRollInfo("cv", "dcv"));
  });
  const btnPlayMeleeDef = document.getElementById("btn-roll-melee-defence");
  if (btnPlayMeleeDef) {
    btnPlayMeleeDef.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "melee_defence"));
    });
  }
  const btnPlayInit = document.getElementById("btn-roll-initiative");
  if (btnPlayInit) {
    btnPlayInit.addEventListener("click", () => {
      triggerRoll(currentCharacter.getTraitRollInfo("cv", "initiative"));
    });
  }

  // ========================================================================
  // Advancement & XP Management (Character Updater)
  // ========================================================================
  let isAdvancementEditMode = false;

  function toggleAdvancementEditMode(forceState) {
    if (typeof forceState === "boolean") {
      isAdvancementEditMode = forceState;
    } else {
      isAdvancementEditMode = !isAdvancementEditMode;
    }

    const editPanel = document.getElementById("adv-edit-panel");
    const lockIcon = document.getElementById("adv-lock-icon");
    const lockText = document.getElementById("adv-lock-text");
    const toggleBtn = document.getElementById("btn-toggle-adv-edit");
    const thAction = document.getElementById("adv-log-th-action");

    if (isAdvancementEditMode) {
      if (editPanel) editPanel.style.display = "block";
      if (lockIcon) lockIcon.textContent = "🔒";
      if (lockText) lockText.textContent = "Lock Advancement";
      if (toggleBtn) {
        toggleBtn.classList.remove("btn-secondary");
        toggleBtn.classList.add("btn-warning");
      }
      if (thAction) thAction.style.display = "table-cell";
    } else {
      if (editPanel) editPanel.style.display = "none";
      if (lockIcon) lockIcon.textContent = "🔓";
      if (lockText) lockText.textContent = "Edit Advancement";
      if (toggleBtn) {
        toggleBtn.classList.remove("btn-warning");
        toggleBtn.classList.add("btn-secondary");
      }
      if (thAction) thAction.style.display = "table-cell";
    }

    renderAdvancement();
  }

  function renderAdvancement() {
    if (!currentCharacter) return;
    const pt = currentCharacter.getPointBreakdown();

    document.getElementById("adv-base-budget").textContent = `${pt.baseBudget} CP`;
    document.getElementById("adv-earned-xp").textContent = `${currentCharacter.earnedXP} XP`;
    document.getElementById("adv-available-xp").textContent = `${pt.remaining} XP`;

    const setTotalInput = document.getElementById("adv-set-total-xp");
    if (setTotalInput) {
      setTotalInput.value = currentCharacter.earnedXP || 0;
    }

    const thAction = document.getElementById("adv-log-th-action");
    if (thAction) {
      thAction.style.display = "table-cell";
    }

    const tbody = document.getElementById("adv-log-tbody");
    tbody.innerHTML = "";

    const colSpan = 5;
    if (currentCharacter.advancementLog.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" style="color: var(--text-dim); text-align: center; padding: 1rem;">No history log yet.</td></tr>`;
      return;
    }

    currentCharacter.advancementLog.forEach((log, idx) => {
      const tr = document.createElement("tr");
      tr.style.borderBottom = "1px solid rgba(255,255,255,0.05)";

      const rollbackBtn = `
        <button type="button" class="btn btn-secondary btn-sm btn-rollback-adv-log" data-log-index="${idx}" title="Rollback character state to this history milestone" style="font-size: 11pt; padding: 0.2rem 0.5rem; margin-right: 0.35rem;">
          ⏪ Rollback
        </button>
      `;

      const deleteBtn = isAdvancementEditMode ? `
        <button type="button" class="btn btn-danger btn-sm btn-delete-adv-log" data-log-index="${idx}" title="Delete this entry${log.xpChange ? ' and adjust ' + Math.abs(log.xpChange) + ' XP' : ''}" style="font-size: 11pt; padding: 0.2rem 0.5rem;">
          🗑️ Delete
        </button>
      ` : "";

      const actionColHtml = `
        <td style="padding: 0.4rem 0.5rem; text-align: center; white-space: nowrap;">
          ${rollbackBtn}
          ${deleteBtn}
        </td>
      `;

      tr.innerHTML = `
        <td style="padding: 0.4rem 0.5rem; color: var(--text-muted); font-size: 12pt;">${escapeHtml(log.date)}</td>
        <td style="padding: 0.4rem 0.5rem; font-weight: 600;">${escapeHtml(log.action)}</td>
        <td style="padding: 0.4rem 0.5rem; color: ${log.xpChange > 0 ? "var(--color-warning)" : (log.xpChange < 0 ? "var(--color-danger)" : "var(--text-muted)")};">
          ${log.xpChange !== 0 ? (log.xpChange > 0 ? `+${log.xpChange}` : `${log.xpChange}`) : "--"}
        </td>
        <td style="padding: 0.4rem 0.5rem; color: var(--text-muted);">${escapeHtml(log.notes)}</td>
        ${actionColHtml}
      `;
      tbody.appendChild(tr);
    });

    // Wire Rollback Buttons
    tbody.querySelectorAll(".btn-rollback-adv-log").forEach(btn => {
      btn.addEventListener("click", () => {
        const logIdx = parseInt(btn.getAttribute("data-log-index"), 10);
        if (isNaN(logIdx) || logIdx < 0 || logIdx >= currentCharacter.advancementLog.length) return;
        const entry = currentCharacter.advancementLog[logIdx];

        const confirmMsg = `Rollback character state to milestone "${entry.action}" (${entry.date})?\n\nAny character changes and advancement made after this point will be reverted.`;
        showAppConfirm(
          confirmMsg,
          () => {
            const success = currentCharacter.rollbackToHistory(logIdx);
            if (success) {
              saveCurrentCharacter(true);
              refreshAll();
              showToast(`Character state rolled back to "${entry.action}".`);
            } else {
              showToast("Rollback could not be completed.", "error");
            }
          },
          null,
          { title: "⏪ Rollback Milestone", confirmText: "Rollback", confirmClass: "btn-danger" }
        );
      });
    });

    // Wire Delete Buttons (in edit mode)
    if (isAdvancementEditMode) {
      tbody.querySelectorAll(".btn-delete-adv-log").forEach(btn => {
        btn.addEventListener("click", () => {
          const logIdx = parseInt(btn.getAttribute("data-log-index"), 10);
          if (isNaN(logIdx) || logIdx < 0 || logIdx >= currentCharacter.advancementLog.length) return;
          const entry = currentCharacter.advancementLog[logIdx];
          
          let confirmMsg = `Delete log entry "${entry.action}"?`;
          if (entry.xpChange > 0) {
            confirmMsg = `Delete "${entry.action}" and remove ${entry.xpChange} XP from Total Earned XP?`;
          } else if (entry.xpChange < 0) {
            confirmMsg = `Delete "${entry.action}" and restore ${Math.abs(entry.xpChange)} XP to Total Earned XP?`;
          }

          showAppConfirm(
            confirmMsg,
            () => {
              currentCharacter.deleteAdvancementLog(logIdx, true);
              saveCurrentCharacter(true);
              renderAdvancement();
              renderPointBreakdown();
              showToast(`Deleted log entry and updated XP.`);
            },
            null,
            { title: "🗑️ Delete Log Entry", confirmText: "Delete", confirmClass: "btn-danger" }
          );
        });
      });
    }
  }

  document.getElementById("btn-toggle-adv-edit").addEventListener("click", () => {
    toggleAdvancementEditMode();
  });

  document.getElementById("btn-deduct-xp").addEventListener("click", () => {
    if (!currentCharacter) return;
    const amount = parseInt(document.getElementById("adv-deduct-xp-amount").value, 10);
    const reason = document.getElementById("adv-deduct-xp-reason").value.trim() || "Correction";
    if (isNaN(amount) || amount <= 0) {
      showAppAlert("Please enter a positive XP amount to deduct.", "Invalid XP");
      return;
    }
    if ((currentCharacter.earnedXP || 0) <= 0) {
      showAppAlert("Character has no earned XP to deduct.", "No Earned XP");
      return;
    }
    const deducted = currentCharacter.removeXP(amount, reason);
    document.getElementById("adv-deduct-xp-reason").value = "";
    saveCurrentCharacter(true);
    renderAdvancement();
    renderPointBreakdown();
    showToast(`Deducted ${deducted} XP from ${currentCharacter.name || "character"}.`);
  });

  document.getElementById("btn-set-total-xp").addEventListener("click", () => {
    if (!currentCharacter) return;
    const val = parseInt(document.getElementById("adv-set-total-xp").value, 10);
    if (isNaN(val) || val < 0) {
      showAppAlert("Please enter a valid non-negative XP value.", "Invalid XP");
      return;
    }
    currentCharacter.setEarnedXP(val, "Manual adjustment");
    saveCurrentCharacter(true);
    renderAdvancement();
    renderPointBreakdown();
    showToast(`Updated Total Earned XP to ${val} XP.`);
  });

  document.getElementById("btn-reset-all-xp").addEventListener("click", () => {
    if (!currentCharacter) return;
    if ((currentCharacter.earnedXP || 0) === 0) {
      showAppAlert("Earned XP is already 0.", "Reset XP");
      return;
    }
    showAppConfirm(
      `Reset Total Earned XP from ${currentCharacter.earnedXP} to 0?`,
      () => {
        currentCharacter.setEarnedXP(0, "Reset all earned XP");
        saveCurrentCharacter(true);
        renderAdvancement();
        renderPointBreakdown();
        showToast(`Reset earned XP to 0.`);
      },
      null,
      { title: "⚠️ Reset Total XP", confirmText: "Reset to 0", confirmClass: "btn-danger" }
    );
  });

  document.getElementById("btn-award-xp").addEventListener("click", () => {
    const amount = parseInt(document.getElementById("adv-xp-amount").value, 10);
    const reason = document.getElementById("adv-xp-reason").value.trim() || "Session reward";
    if (isNaN(amount) || amount <= 0) {
      showAppAlert("Please enter a positive XP amount.", "Invalid XP");
      return;
    }
    currentCharacter.addXP(amount, reason);
    document.getElementById("adv-xp-reason").value = "";
    saveCurrentCharacter(true);
    renderAdvancement();
    renderPointBreakdown();
    showToast(`Awarded ${amount} XP to ${currentCharacter.name || "character"}!`);
  });

  document.getElementById("btn-add-log-entry").addEventListener("click", () => {
    showAppPrompt(
      "Enter a milestone or journal note for this character:",
      "",
      (note) => {
        if (note && note.trim()) {
          currentCharacter.recordAdvancement("Journal Milestone", 0, note.trim());
          saveCurrentCharacter(true);
          renderAdvancement();
        }
      },
      null,
      { title: "📝 Journal Milestone Note", placeholder: "e.g., Defeated the Cyber-Wyrm in Neo-Tokyo", confirmText: "Add Milestone" }
    );
  });

  // ========================================================================
  // Discord Webhook Roll Broadcast Settings & Quick Toggle
  // ========================================================================
  const DISCORD_STORAGE_KEYS = {
    ENABLED: "besm4e_discord_broadcast_enabled",
    WEBHOOK_URL: "besm4e_discord_webhook_url",
    BOT_NAME: "besm4e_discord_bot_name"
  };

  function getDiscordWebhookUrl() {
    return (localStorage.getItem(DISCORD_STORAGE_KEYS.WEBHOOK_URL) || "").trim();
  }

  function getDiscordBotName() {
    return (localStorage.getItem(DISCORD_STORAGE_KEYS.BOT_NAME) || "").trim();
  }

  function isDiscordBroadcastEnabled() {
    return localStorage.getItem(DISCORD_STORAGE_KEYS.ENABLED) === "true";
  }

  function setDiscordStatusPill(state, text) {
    const badge = document.getElementById("roller-discord-status-badge");
    if (!badge) return;
    badge.className = `discord-status-pill ${state}`;
    badge.textContent = text;
  }

  function syncDiscordSettingsUI() {
    const enabled = isDiscordBroadcastEnabled();
    const webhookUrl = getDiscordWebhookUrl();
    const botName = getDiscordBotName();
    const hasValidUrl = roller.isValidWebhookUrl(webhookUrl);

    const chkSettings = document.getElementById("chk-settings-discord-enabled");
    const chkRoller = document.getElementById("chk-roller-discord-toggle");
    const chkModal = document.getElementById("discord-modal-enabled");
    const inputUrl = document.getElementById("discord-webhook-url");
    const inputBot = document.getElementById("discord-bot-name");

    if (chkSettings) chkSettings.checked = enabled && hasValidUrl;
    if (chkRoller) chkRoller.checked = enabled && hasValidUrl;
    if (chkModal) chkModal.checked = enabled;
    if (inputUrl && document.activeElement !== inputUrl) inputUrl.value = webhookUrl;
    if (inputBot && document.activeElement !== inputBot) inputBot.value = botName;

    if (!webhookUrl) {
      setDiscordStatusPill("unconfigured", "NO URL");
    } else if (!hasValidUrl) {
      setDiscordStatusPill("error", "INVALID URL");
    } else if (enabled) {
      setDiscordStatusPill("live", "LIVE");
    } else {
      setDiscordStatusPill("off", "OFF");
    }
  }

  function openDiscordSettingsModal() {
    syncDiscordSettingsUI();
    const statusEl = document.getElementById("discord-webhook-status");
    if (statusEl) {
      const url = getDiscordWebhookUrl();
      if (url && roller.isValidWebhookUrl(url)) {
        statusEl.textContent = "✓ Webhook URL configured";
        statusEl.style.color = "var(--color-success)";
      } else {
        statusEl.textContent = "";
      }
    }
    openModal("modal-discord-settings");
  }

  function handleQuickToggleDiscord(enabledState) {
    const webhookUrl = getDiscordWebhookUrl();
    if (enabledState && !roller.isValidWebhookUrl(webhookUrl)) {
      localStorage.setItem(DISCORD_STORAGE_KEYS.ENABLED, "true");
      syncDiscordSettingsUI();
      openDiscordSettingsModal();
      showToast("Paste your Discord Channel Webhook URL to enable roll broadcasting.");
      return;
    }
    localStorage.setItem(DISCORD_STORAGE_KEYS.ENABLED, enabledState ? "true" : "false");
    syncDiscordSettingsUI();
    showToast(enabledState ? "📡 Discord roll broadcasting enabled!" : "Discord roll broadcasting paused.");
  }

  const chkSettingsDiscord = document.getElementById("chk-settings-discord-enabled");
  if (chkSettingsDiscord) {
    chkSettingsDiscord.addEventListener("change", (e) => {
      handleQuickToggleDiscord(Boolean(e.target.checked));
    });
  }

  const chkRollerDiscord = document.getElementById("chk-roller-discord-toggle");
  if (chkRollerDiscord) {
    chkRollerDiscord.addEventListener("change", (e) => {
      handleQuickToggleDiscord(Boolean(e.target.checked));
    });
  }

  const btnOpenDiscordSettings = document.getElementById("btn-open-discord-settings");
  if (btnOpenDiscordSettings) {
    btnOpenDiscordSettings.addEventListener("click", () => {
      openDiscordSettingsModal();
    });
  }

  const btnRollerDiscordConfig = document.getElementById("btn-roller-discord-config");
  if (btnRollerDiscordConfig) {
    btnRollerDiscordConfig.addEventListener("click", () => {
      openDiscordSettingsModal();
    });
  }

  const btnToggleWebhookVis = document.getElementById("btn-toggle-webhook-visibility");
  if (btnToggleWebhookVis) {
    btnToggleWebhookVis.addEventListener("click", () => {
      const inputUrl = document.getElementById("discord-webhook-url");
      if (!inputUrl) return;
      const isHidden = inputUrl.type === "password";
      inputUrl.type = isHidden ? "text" : "password";
      btnToggleWebhookVis.textContent = isHidden ? "🙈 Hide" : "👁️ Show";
    });
  }

  const btnSaveDiscordSettings = document.getElementById("btn-save-discord-settings");
  if (btnSaveDiscordSettings) {
    btnSaveDiscordSettings.addEventListener("click", () => {
      const inputUrl = document.getElementById("discord-webhook-url");
      const inputBot = document.getElementById("discord-bot-name");
      const chkModal = document.getElementById("discord-modal-enabled");
      const statusEl = document.getElementById("discord-webhook-status");

      const url = inputUrl ? inputUrl.value.trim() : "";
      const botName = inputBot ? inputBot.value.trim() : "";
      const wantEnabled = chkModal ? Boolean(chkModal.checked) : false;

      if (url && !roller.isValidWebhookUrl(url)) {
        if (statusEl) {
          statusEl.textContent = "⚠️ Please enter a valid Discord Webhook URL (https://discord.com/api/webhooks/...)";
          statusEl.style.color = "var(--color-danger)";
        }
        return;
      }

      localStorage.setItem(DISCORD_STORAGE_KEYS.WEBHOOK_URL, url);
      localStorage.setItem(DISCORD_STORAGE_KEYS.BOT_NAME, botName);
      localStorage.setItem(DISCORD_STORAGE_KEYS.ENABLED, (wantEnabled && Boolean(url)) ? "true" : "false");

      syncDiscordSettingsUI();
      closeModal("modal-discord-settings");
      showToast(url ? "💬 Discord Webhook settings saved!" : "Discord Webhook settings updated.");
    });
  }

  const btnClearDiscordSettings = document.getElementById("btn-clear-discord-settings");
  if (btnClearDiscordSettings) {
    btnClearDiscordSettings.addEventListener("click", () => {
      localStorage.removeItem(DISCORD_STORAGE_KEYS.WEBHOOK_URL);
      localStorage.removeItem(DISCORD_STORAGE_KEYS.BOT_NAME);
      localStorage.setItem(DISCORD_STORAGE_KEYS.ENABLED, "false");
      const inputUrl = document.getElementById("discord-webhook-url");
      const inputBot = document.getElementById("discord-bot-name");
      const chkModal = document.getElementById("discord-modal-enabled");
      const statusEl = document.getElementById("discord-webhook-status");
      if (inputUrl) inputUrl.value = "";
      if (inputBot) inputBot.value = "";
      if (chkModal) chkModal.checked = false;
      if (statusEl) statusEl.textContent = "Webhook cleared.";
      syncDiscordSettingsUI();
      showToast("Cleared Discord Webhook URL.");
    });
  }

  const btnTestDiscordWebhook = document.getElementById("btn-test-discord-webhook");
  if (btnTestDiscordWebhook) {
    btnTestDiscordWebhook.addEventListener("click", async () => {
      const inputUrl = document.getElementById("discord-webhook-url");
      const inputBot = document.getElementById("discord-bot-name");
      const statusEl = document.getElementById("discord-webhook-status");
      const url = inputUrl ? inputUrl.value.trim() : getDiscordWebhookUrl();
      const botName = inputBot ? inputBot.value.trim() : getDiscordBotName();

      if (!roller.isValidWebhookUrl(url)) {
        if (statusEl) {
          statusEl.textContent = "⚠️ Enter a valid Discord Webhook URL first.";
          statusEl.style.color = "var(--color-danger)";
        }
        return;
      }

      btnTestDiscordWebhook.disabled = true;
      if (statusEl) {
        statusEl.textContent = "Sending test roll to Discord...";
        statusEl.style.color = "var(--text-muted)";
      }

      const testRoll = roller.roll({
        label: "Webhook Connection Test",
        mode: "standard",
        modifier: 6,
        targetNumber: 12,
        breakdown: "Test Stat (6)"
      });

      const res = await roller.sendToDiscord(url, testRoll, {
        characterName: currentCharacter ? currentCharacter.name : "",
        campaign: currentCharacter ? currentCharacter.campaign : "",
        botName,
        breakdown: "Test Stat (6)"
      });

      btnTestDiscordWebhook.disabled = false;
      if (res.ok) {
        if (statusEl) {
          statusEl.textContent = "✅ Test roll delivered to Discord!";
          statusEl.style.color = "var(--color-success)";
        }
        showToast("✅ Test roll broadcast to Discord!");
      } else {
        if (statusEl) {
          statusEl.textContent = `❌ Failed: ${res.error || "Could not reach Discord"}`;
          statusEl.style.color = "var(--color-danger)";
        }
      }
    });
  }

  // Initialize Discord UI state on load
  syncDiscordSettingsUI();

  // ========================================================================
  // Interactive Dice Roller Drawer & Trigger
  // ========================================================================
  document.getElementById("btn-toggle-roller").addEventListener("click", () => {
    const labelInput = document.getElementById("roller-label");
    const targetSelect = document.getElementById("roller-target");
    if (labelInput && targetSelect) {
      const isInit = (labelInput.value || "").toLowerCase().includes("initiative");
      if (isInit) {
        targetSelect.value = "";
        targetSelect.disabled = true;
        targetSelect.title = "Initiative checks do not use a Target Number (BESM 4E comparative roll)";
      } else {
        targetSelect.disabled = false;
        targetSelect.title = "";
      }
    }
    syncDiscordSettingsUI();
    openModal("dice-roller-drawer");
  });
  document.getElementById("btn-close-roller").addEventListener("click", () => {
    closeModal("dice-roller-drawer");
  });

  // Dynamic lock of Target Number for Initiative if user types in the label input
  const rollerLabelInput = document.getElementById("roller-label");
  if (rollerLabelInput) {
    rollerLabelInput.addEventListener("input", (e) => {
      const isInit = (e.target.value || "").toLowerCase().includes("initiative");
      const targetSelect = document.getElementById("roller-target");
      if (targetSelect) {
        if (isInit) {
          targetSelect.value = "";
          targetSelect.disabled = true;
          targetSelect.title = "Initiative checks do not use a Target Number (BESM 4E comparative roll)";
        } else if (targetSelect.disabled) {
          targetSelect.disabled = false;
          targetSelect.title = "";
        }
      }
    });
  }

  // Mode Selection
  document.querySelectorAll(".roll-modes .mode-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".roll-modes .mode-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentRollMode = btn.getAttribute("data-mode");
    });
  });

  function triggerRoll(options = {}) {
    if (options.label) document.getElementById("roller-label").value = options.label;
    if (typeof options.modifier === "number") {
      document.getElementById("roller-modifier").value = options.modifier;
    } else if (typeof options.totalModifier === "number") {
      document.getElementById("roller-modifier").value = options.totalModifier;
    }
    const targetSelect = document.getElementById("roller-target");
    const isInit = Boolean(options.isInitiative || (options.label && options.label.toLowerCase().includes("initiative")));
    if (options.targetNumber === null || options.noTarget || options.isInitiative) {
      targetSelect.value = "";
    } else if (options.targetNumber) {
      targetSelect.value = options.targetNumber;
    }
    if (isInit) {
      targetSelect.value = "";
      targetSelect.disabled = true;
      targetSelect.title = "Initiative checks do not use a Target Number (BESM 4E comparative roll)";
    } else {
      targetSelect.disabled = false;
      targetSelect.title = "";
    }

    // Display breakdown calculation if present
    const breakdownEl = document.getElementById("roller-breakdown-display");
    if (breakdownEl) {
      breakdownEl.textContent = options.breakdown ? `Formula: ${options.breakdown}` : "";
    }

    // Set roll mode if specified (standard, minor_edge, minor_obstacle, etc.)
    if (options.mode) {
      currentRollMode = options.mode;
      document.querySelectorAll(".roll-modes .mode-btn").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-mode") === options.mode);
      });
    } else {
      currentRollMode = "standard";
      document.querySelectorAll(".roll-modes .mode-btn").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-mode") === "standard");
      });
    }

    document.getElementById("roller-dramatic-feat").value = "0";

    // Reset dice tray to pre-roll ready state without auto-rolling or broadcasting
    const diceGroup = document.getElementById("roller-dice-group");
    if (diceGroup) {
      diceGroup.innerHTML = '<div class="die-box kept">?</div><div class="die-box kept">?</div>';
    }
    const totalEl = document.getElementById("roller-total-display");
    if (totalEl) totalEl.textContent = "--";
    const evalBadge = document.getElementById("roller-eval-badge");
    if (evalBadge) {
      evalBadge.style.display = "none";
      evalBadge.textContent = "";
    }

    syncDiscordSettingsUI();
    openModal("dice-roller-drawer");
  }

  function executeDiceRoll() {
    const label = document.getElementById("roller-label").value || "Action Check";
    const modifier = parseInt(document.getElementById("roller-modifier").value, 10) || 0;
    const dramaticFeatBonus = parseInt(document.getElementById("roller-dramatic-feat").value, 10) || 0;
    const targetSelect = document.getElementById("roller-target");
    const isInit = (label || "").toLowerCase().includes("initiative") || (targetSelect && targetSelect.disabled);
    const targetVal = (!isInit && targetSelect) ? targetSelect.value : "";
    const targetNumber = targetVal ? parseInt(targetVal, 10) : null;
    const breakdownEl = document.getElementById("roller-breakdown-display");
    const rawBreakdown = breakdownEl && breakdownEl.textContent
      ? breakdownEl.textContent.replace(/^Formula:\s*/i, "").trim()
      : "";

    // Deduct EP if dramatic feat used
    if (dramaticFeatBonus > 0 && currentCharacter) {
      const epCost = dramaticFeatBonus * 10;
      if (currentCharacter.currentEnergy >= epCost) {
        currentCharacter.spendEnergy(epCost);
        saveCurrentCharacter(true);
        renderPlayMode();
        showToast(`Spent ${epCost} EP on Dramatic Feat (+${dramaticFeatBonus} bonus)`);
      } else {
        showAppAlert(`Not enough Energy Points! Requires ${epCost} EP.`, "Insufficient Energy");
        return;
      }
    }

    const result = roller.roll({
      label,
      mode: currentRollMode,
      modifier,
      dramaticFeatBonus,
      targetNumber,
      noTarget: targetNumber === null,
      breakdown: rawBreakdown
    });

    if (currentCharacter) {
      currentCharacter.addRollHistory(result);
      saveCurrentCharacter(true);
    }

    renderRollResult(result);
    renderPlayRollHistory();

    // Broadcast roll to Discord if enabled and webhook is configured
    const webhookUrl = getDiscordWebhookUrl();
    if (isDiscordBroadcastEnabled() && roller.isValidWebhookUrl(webhookUrl)) {
      roller.sendToDiscord(webhookUrl, result, {
        characterName: currentCharacter ? currentCharacter.name : "",
        campaign: currentCharacter ? currentCharacter.campaign : "",
        botName: getDiscordBotName(),
        breakdown: rawBreakdown
      }).then(res => {
        if (res.ok) {
          setDiscordStatusPill("sent", "SENT ✓");
        } else {
          setDiscordStatusPill("error", "ERR");
          showToast(`⚠️ Discord broadcast failed: ${res.error || "Webhook error"}`);
        }
      });
    }
  }

  document.getElementById("btn-execute-roll").addEventListener("click", executeDiceRoll);

  function renderRollResult(result) {
    const diceGroup = document.getElementById("roller-dice-group");
    diceGroup.innerHTML = "";
    const hasTarget = result.targetNumber !== null && result.targetNumber !== undefined;

    result.diceRolls.forEach(d => {
      const box = document.createElement("div");
      let classes = "die-box ";
      if (d.isKept) {
        classes += "kept ";
        if (hasTarget && result.isCriticalSuccess) classes += "crit-success ";
        if (hasTarget && result.isCriticalFumble) classes += "crit-fumble ";
      } else {
        classes += "discarded ";
      }
      box.className = classes;
      box.textContent = d.val;
      diceGroup.appendChild(box);
    });

    const totalEl = document.getElementById("roller-total-display");
    const modStr = result.modifier !== 0 ? (result.modifier > 0 ? ` + ${result.modifier}` : ` - ${Math.abs(result.modifier)}`) : "";
    totalEl.textContent = `${result.total} (${result.diceSum}${modStr})`;

    const evalBadge = document.getElementById("roller-eval-badge");
    if (!hasTarget) {
      evalBadge.style.display = "none";
      evalBadge.textContent = "";
    } else if (result.isCriticalSuccess) {
      evalBadge.style.display = "inline-block";
      evalBadge.className = "roll-eval-badge success";
      evalBadge.textContent = "CRITICAL TRIUMPH! (Natural 12)";
    } else if (result.isCriticalFumble) {
      evalBadge.style.display = "inline-block";
      evalBadge.className = "roll-eval-badge failure";
      evalBadge.textContent = "CRITICAL FUMBLE! (Natural 2)";
    } else {
      evalBadge.style.display = "inline-block";
      if (result.success) {
        evalBadge.className = "roll-eval-badge success";
        evalBadge.textContent = `SUCCESS vs ${result.difficultyLabel} (+${result.margin} margin)`;
      } else {
        evalBadge.className = "roll-eval-badge failure";
        evalBadge.textContent = `FAILED vs ${result.difficultyLabel} (${result.margin} margin)`;
      }
    }

    renderRollHistory();
  }

  function renderRollHistory() {
    const container = document.getElementById("roller-history-list");
    container.innerHTML = "";
    roller.history.forEach(h => {
      const row = document.createElement("div");
      row.style.display = "flex";
      row.style.justifyContent = "space-between";
      row.style.fontSize = "0.75rem";
      row.style.padding = "0.25rem 0.5rem";
      row.style.background = "var(--bg-card)";
      row.style.borderRadius = "var(--radius-sm)";

      let evalText = "";
      if (h.targetNumber !== null && h.targetNumber !== undefined) {
        if (h.isCriticalSuccess) evalText = ' <span class="roll-eval-history-success">[TRIUMPH]</span>';
        else if (h.isCriticalFumble) evalText = ' <span class="roll-eval-history-failure">[FUMBLE]</span>';
        else evalText = h.success ? ' <span class="roll-eval-history-success">[SUCCESS]</span>' : ' <span class="roll-eval-history-failure">[FAIL]</span>';
      }

      row.innerHTML = `
        <span style="color: var(--text-muted);">${escapeHtml(h.label)}</span>
        <strong>${h.total}${evalText}</strong>
      `;
      container.appendChild(row);
    });
  }

  document.getElementById("btn-clear-roll-history").addEventListener("click", () => {
    roller.clearHistory();
    renderRollHistory();
  });

  // ========================================================================
  // JSON Backup / Share Modal
  // ========================================================================
  const legacyExportImport = document.getElementById("btn-export-import");
  if (legacyExportImport) {
    legacyExportImport.addEventListener("click", () => {
      openSaveLoadDialog("tab-save-char");
    });
  }

  const legacyDownloadJson = document.getElementById("btn-download-json");
  if (legacyDownloadJson) {
    legacyDownloadJson.addEventListener("click", () => {
      saveCurrentCharacter(true);
      BESM4EStorage.downloadBESM4E(currentCharacter);
      showToast("Downloaded character .besm4e file");
    });
  }

  const legacyImportFile = document.getElementById("import-json-file");
  if (legacyImportFile) {
    legacyImportFile.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        importCharacterFromJSON(evt.target.result, file.name);
      };
      reader.readAsText(file);
    });
  }

  // ========================================================================
  // Delegated Auto Combo-Stepper Handler (.combo-stepper-auto)
  // ========================================================================
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".combo-stepper-auto");
    if (!btn) return;
    const stepper = btn.closest(".combo-stepper");
    if (!stepper) return;
    const input = stepper.querySelector(".combo-stepper-input");
    if (!input) return;

    const isMinus = btn.classList.contains("combo-stepper-minus");
    const isPlus = btn.classList.contains("combo-stepper-plus");
    if (!isMinus && !isPlus) return;

    const step = parseFloat(input.getAttribute("step")) || 1;
    let val = parseFloat(input.value);
    if (isNaN(val)) val = 0;

    const minAttr = input.getAttribute("min");
    const maxAttr = input.getAttribute("max");
    const min = minAttr !== null ? parseFloat(minAttr) : -Infinity;
    const max = maxAttr !== null ? parseFloat(maxAttr) : Infinity;

    if (isMinus) {
      val = Math.max(min, val - step);
    } else if (isPlus) {
      val = Math.min(max, val + step);
    }

    input.value = val;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

  // ========================================================================
  // Utility: HTML Sanitizer
  // ========================================================================
  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function stripRedundantTraitDesc(rawName, detail, customDesc, subTrait = "", baseDefName = "") {
    if (!rawName) return "";
    let clean = String(rawName).trim();
    if (customDesc) {
      const cd = String(customDesc).trim();
      if (cd) {
        if (clean.endsWith(` [${cd}]`)) clean = clean.slice(0, -(` [${cd}]`.length)).trim();
        else if (clean.endsWith(` (${cd})`)) clean = clean.slice(0, -(` (${cd})`.length)).trim();
      }
    }
    if (detail) {
      const dt = String(detail).trim();
      if (dt) {
        if (clean.endsWith(` [${dt}]`)) clean = clean.slice(0, -(` [${dt}]`.length)).trim();
        else if (clean.endsWith(` (${dt})`)) clean = clean.slice(0, -(` (${dt})`.length)).trim();
      }
    }
    if (subTrait) {
      const st = String(subTrait).trim();
      if (st) {
        if (clean.endsWith(`: ${st}`)) clean = clean.slice(0, -(`: ${st}`.length)).trim();
        else if (clean.endsWith(` (${st})`)) clean = clean.slice(0, -(` (${st})`.length)).trim();
      }
    }
    if (baseDefName && clean.includes("(") && clean.includes(")")) {
      const parenMatch = clean.match(/^([^(]+)\s*\(([^)]+)\)$/);
      if (parenMatch) {
        const prefix = parenMatch[1].trim();
        if (prefix.toLowerCase() === String(baseDefName).trim().toLowerCase() && clean.toLowerCase() !== String(baseDefName).trim().toLowerCase()) {
          clean = String(baseDefName).trim();
        } else if (String(baseDefName).trim().toLowerCase() === "ism (prejudice)" && prefix.toLowerCase() === "ism") {
          clean = String(baseDefName).trim();
        }
      }
    }
    return clean;
  }

  // ========================================================================
  // Refresh Application State
  // ========================================================================
  function refreshAll() {
    populateBuilderForm();
    renderPrintSheet();
    renderPlayMode();
    renderAdvancement();
  }

  // ========================================================================
  // Screen Resolution Minimum Width (1080px) Enforcement
  // ========================================================================
  function checkScreenResolution() {
    if (typeof document === "undefined") return;
    const barrier = document.getElementById("resolution-warning-barrier");
    const widthDisplay = document.getElementById("resolution-current-width");
    const currentWidth = (typeof window !== "undefined" && window.innerWidth)
      || (document.documentElement ? document.documentElement.clientWidth : 0)
      || (typeof window !== "undefined" && window.screen ? window.screen.width : 1920);

    if (widthDisplay) {
      widthDisplay.textContent = String(currentWidth);
    }

    if (barrier) {
      if (currentWidth < 1080) {
        barrier.style.display = "flex";
      } else {
        barrier.style.display = "none";
      }
    }
  }

  if (typeof window !== "undefined") {
    window.checkScreenResolution = checkScreenResolution;
    window.addEventListener("resize", checkScreenResolution);
  }

  // ========================================================================
  // Collapsible Character Builder Sections
  // ========================================================================
  const COLLAPSED_STORAGE_KEY = "besm4e_builder_collapsed_sections";

  function getCollapsedSections() {
    try {
      const data = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  function saveCollapsedSections(list) {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  function setSectionCollapsed(sectionCard, isCollapsed, persist = true) {
    if (!sectionCard) return;
    const sectionId = sectionCard.id;
    const toggleBtn = sectionCard.querySelector(".btn-collapse-toggle");
    
    if (isCollapsed) {
      sectionCard.classList.add("collapsed");
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", "false");
      }
    } else {
      sectionCard.classList.remove("collapsed");
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", "true");
      }
    }

    if (persist && sectionId) {
      const current = getCollapsedSections();
      const updated = isCollapsed
        ? Array.from(new Set([...current, sectionId]))
        : current.filter(id => id !== sectionId);
      saveCollapsedSections(updated);
    }
    updateToggleAllButton();
  }

  function updateToggleAllButton() {
    const btn = document.getElementById("btn-toggle-all-sections");
    if (!btn) return;
    const cards = Array.from(document.querySelectorAll("#builder-pane .builder-section-card"));
    const anyExpanded = cards.some(c => !c.classList.contains("collapsed"));
    if (anyExpanded) {
      btn.innerHTML = '<span class="toggle-all-icon">⇕</span> Collapse All';
      btn.setAttribute("title", "Collapse all character builder sections");
      btn.setAttribute("aria-label", "Collapse all character builder sections");
    } else {
      btn.innerHTML = '<span class="toggle-all-icon">⇕</span> Expand All';
      btn.setAttribute("title", "Expand all character builder sections");
      btn.setAttribute("aria-label", "Expand all character builder sections");
    }
  }

  function toggleAllBuilderSections() {
    const cards = Array.from(document.querySelectorAll("#builder-pane .builder-section-card"));
    const anyExpanded = cards.some(c => !c.classList.contains("collapsed"));
    const shouldCollapse = anyExpanded;
    cards.forEach(card => setSectionCollapsed(card, shouldCollapse, false));

    if (shouldCollapse) {
      saveCollapsedSections(cards.map(c => c.id).filter(Boolean));
    } else {
      saveCollapsedSections([]);
    }
    updateToggleAllButton();
  }

  function toggleSectionCollapsed(sectionCard) {
    if (!sectionCard) return;
    const isCurrentlyCollapsed = sectionCard.classList.contains("collapsed");
    setSectionCollapsed(sectionCard, !isCurrentlyCollapsed, true);
  }

  function initCollapsibleSections() {
    // Restore saved collapse states from localStorage
    const savedCollapsed = getCollapsedSections();
    document.querySelectorAll("#builder-pane .builder-section-card").forEach(card => {
      if (savedCollapsed.includes(card.id)) {
        setSectionCollapsed(card, true, false);
      }
    });

    // Wire click events on collapsible headers
    document.querySelectorAll("#builder-pane .collapsible-header").forEach(header => {
      header.addEventListener("click", (e) => {
        // Ignore clicks on buttons (except collapse toggle), links, inputs, selects, textareas, tags
        if (e.target.closest("button:not(.btn-collapse-toggle), a, input, select, textarea, .tag-pill")) {
          return;
        }
        const card = header.closest(".builder-section-card");
        toggleSectionCollapsed(card);
      });
    });

    // Wire click events on toggle buttons directly
    document.querySelectorAll("#builder-pane .btn-collapse-toggle").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const card = btn.closest(".builder-section-card");
        toggleSectionCollapsed(card);
      });
    });

    // Auto-expand section when user clicks action buttons inside it
    document.getElementById("btn-add-attribute")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-attributes"), false);
    });
    document.getElementById("btn-add-skill")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-skills"), false);
    });
    document.getElementById("btn-add-defect")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-defects"), false);
    });
    document.getElementById("btn-add-weapon")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-weapons"), false);
    });
    document.getElementById("btn-load-template")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-identity"), false);
    });
    document.getElementById("btn-set-human-avg")?.addEventListener("click", () => {
      setSectionCollapsed(document.getElementById("card-core-stats"), false);
    });

    const btnToggleAll = document.getElementById("btn-toggle-all-sections");
    if (btnToggleAll) {
      btnToggleAll.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleAllBuilderSections();
      });
    }
    updateToggleAllButton();
  }

  if (typeof window !== "undefined") {
    window.setBuilderSectionCollapsed = setSectionCollapsed;
    window.toggleBuilderSectionCollapsed = toggleSectionCollapsed;
    window.toggleAllBuilderSections = toggleAllBuilderSections;
    window.updateToggleAllButton = updateToggleAllButton;
    window.initCollapsibleSections = initCollapsibleSections;
  }
  if (typeof window !== "undefined") {
    window.showAppAlert = showAppAlert;
    window.showAppConfirm = showAppConfirm;
    window.showAppPrompt = showAppPrompt;
  }

  // Initial Boot
  initCollapsibleSections();
  initWeaponChips();
  populateCharacterDropdown();
  refreshAll();
  checkScreenResolution();
});
