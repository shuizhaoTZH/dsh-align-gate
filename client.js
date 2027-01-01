/**
 * dsh-align-gate client half.
 *
 * Hand-authored in the DSH client module-loader format (no build step). It
 * registers one entry in the composer's `conversation.input.right` list and
 * shows a two-segment status/toggle pill for alignment and the material gate,
 * plus two independent compact pickers: direction/area (grouped with hover
 * flyout submenus) and workflow. Only the current short value is rendered on
 * each trigger so the composer toolbar does not wrap.
 *
 * State comes from the host's read-only `/dsh-align-gate/state` route (no
 * conversation text, card contents or files are exposed). Clicks call the
 * host's authenticated toggle/template/workflow/presets routes; the composer
 * draft, reference chips and attachments are never read, replaced or submitted.
 */
window.__ModuleLoader__.load({
  id: "dsh-align-gate",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const React = react.default || react;
    let reactDom = null;
    try { reactDom = require("react-dom"); } catch { reactDom = null; }
    const ReactDOM = reactDom ? (reactDom.default || reactDom) : null;
    const createPortal = ReactDOM && typeof ReactDOM.createPortal === "function"
      ? ReactDOM.createPortal.bind(ReactDOM)
      : null;
    const STATE_ROUTE = "/dsh-align-gate/state";
    const TOGGLE_ROUTE = "/dsh-align-gate/toggle";
    const TEMPLATE_ROUTE = "/dsh-align-gate/template";
    const WORKFLOW_ROUTE = "/dsh-align-gate/workflow";
    const PRESET_SAVE_ROUTE = "/dsh-align-gate/presets/save";
    const PRESET_DELETE_ROUTE = "/dsh-align-gate/presets/delete";
    const PRESET_VISIBILITY_ROUTE = "/dsh-align-gate/presets/visibility";
    const POLL_MS = 2500;
    const CLICK_REFRESH_MS = [250, 800, 1600];
    const STYLE_ATTR = "dsh-align-gate";

    async function fetchState(sessionId, signal) {
      try {
        const res = await fetch(STATE_ROUTE + "?sessionId=" + encodeURIComponent(sessionId), {
          signal,
          cache: "no-store",
        });
        if (!res.ok) return null;
        const body = await res.json();
        return body && body.ok === true ? body : null;
      } catch {
        return null;
      }
    }

    async function toggleMode(sessionId, target) {
      try {
        const res = await fetch(TOGGLE_ROUTE, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dsh-align-gate": "1",
          },
          body: JSON.stringify({ sessionId, target }),
        });
        if (!res.ok) return null;
        const body = await res.json();
        return body && body.ok === true && body.state ? body.state : null;
      } catch {
        return null;
      }
    }

    async function setTemplateMode(sessionId, template) {
      try {
        const res = await fetch(TEMPLATE_ROUTE, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dsh-align-gate": "1",
          },
          body: JSON.stringify({ sessionId, template }),
        });
        if (!res.ok) return null;
        const body = await res.json();
        return body && body.ok === true && body.state ? body.state : null;
      } catch {
        return null;
      }
    }

    async function setWorkflowMode(sessionId, workflow) {
      try {
        const res = await fetch(WORKFLOW_ROUTE, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dsh-align-gate": "1",
          },
          body: JSON.stringify({ sessionId, workflow }),
        });
        if (!res.ok) return null;
        const body = await res.json();
        return body && body.ok === true && body.state ? body.state : null;
      } catch {
        return null;
      }
    }

    async function postPreset(route, sessionId, payload) {
      try {
        const res = await fetch(route, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dsh-align-gate": "1",
          },
          body: JSON.stringify({ sessionId, ...payload }),
        });
        let body = null;
        try { body = await res.json(); } catch { body = null; }
        if (!res.ok || !body || body.ok !== true || !body.state) {
          return { ok: false, reason: (body && (body.detail || body.reason)) || ("http-" + res.status) };
        }
        return { ok: true, state: body.state };
      } catch {
        return { ok: false, reason: "network" };
      }
    }

    function savePreset(sessionId, kind, preset) {
      return postPreset(PRESET_SAVE_ROUTE, sessionId, { kind, preset });
    }

    function deletePreset(sessionId, kind, id) {
      return postPreset(PRESET_DELETE_ROUTE, sessionId, { kind, id });
    }

    function setPresetVisibility(sessionId, kind, visible, reset) {
      return postPreset(
        PRESET_VISIBILITY_ROUTE,
        sessionId,
        reset ? { kind, reset: true } : { kind, visible }
      );
    }

    function alignStateText(state) {
      if (!state) return "—";
      if (state.scheduleExempt) return "自动";
      return state.mode === "on" ? "开" : "关";
    }

    function materialStateText(state) {
      if (!state) return "—";
      if (state.mode !== "on") return "—";
      if (state.pending) return "待补";
      return state.materialsMode === "on" ? "开" : "关";
    }

    function alignTitle(state) {
      if (!state) return "对齐状态读取中或不可用；点击仍会执行 /align 切换，失败时由宿主提示。";
      if (state.scheduleExempt) return "对齐：自动定时任务豁免中，不拦截工具（review 只读门禁仍有效）。点击关闭对齐模式。";
      if (state.mode !== "on") return "对齐：关。点击开启；新任务会先复述需求。";
      if (state.pending) {
        return state.pending === "mid"
          ? "对齐：开。当前任务中途缺材料，等待补充。点击关闭对齐。"
          : "对齐：开。开工前材料检查等待补充。点击关闭对齐。";
      }
      if (state.gateOpen) return "对齐：开。当前任务已放行。点击关闭对齐。";
      if (state.restated) return "对齐：开。复述已确认，待开工确认。点击关闭对齐。";
      return "对齐：开。新任务会先复述需求。点击关闭对齐。";
    }

    function materialTitle(state) {
      if (!state) return "材料门禁状态不可用；暂不能切换。";
      if (state.mode !== "on") return "对齐已关闭，材料门禁暂不可切换。先开启对齐。";
      if (state.materialsMode !== "on") return "材料门禁：关。点击开启；开工前会检查材料。";
      if (state.pending) return "材料门禁：开，正在等待补充材料。点击关闭。";
      return "材料门禁：开。点击关闭。";
    }

    function templateTitle(state) {
      if (!state) return "方向状态不可用；暂不能选择。";
      if (state.template === "auto") {
        if (state.mode === "on") {
          return "方向：由模型建议。模型会在下一次复述时选择方向模板并说明理由。";
        }
        return "方向：由模型建议。需开启对齐后才会在复述时选择方向；当前关闭对齐时不套用方向模板。";
      }
      const current = (state.templates || []).find((tpl) => tpl.id === state.template);
      const name = state.template ? (current ? current.label : state.template) : "不指定方向";
      const summary = current && current.summary ? " — " + current.summary : "";
      if (state.mode !== "on") {
        return "方向：" + name + summary + "。当前对齐关闭：方向会作为工作清单生效，但不会弹复述卡或材料检查。";
      }
      return "方向：" + name + summary + "。只影响下一次复述；模型可在 align_restate 里显式覆盖方向。";
    }

    function workflowTitle(state) {
      if (!state) return "工作方式状态不可用；暂不能选择。";
      const current = (state.workflows || []).find((wf) => wf.id === state.workflow);
      const name = current ? current.label : (state.workflow || "默认");
      const summary = current && current.summary ? " — " + current.summary : "";
      if (state.mode !== "on") {
        return "工作方式：" + name + summary + "。当前对齐关闭：非标准工作方式仍作为系统提示生效；只评审会拦截副作用工具。";
      }
      return "工作方式：" + name + summary + "。与方向独立；只评审会拦截副作用工具，需要实际修改时请切换方式。";
    }

    function segment(kind, label, stateText, opts) {
      return React.createElement(
        "button",
        {
          type: "button",
          className: "dag-seg dag-" + kind,
          "data-on": opts.on ? "true" : "false",
          "data-pending": opts.pending ? "true" : "false",
          "data-known": opts.known ? "true" : "false",
          "aria-label": opts.title,
          "aria-pressed": opts.known ? (opts.on ? "true" : "false") : undefined,
          title: opts.title,
          disabled: opts.disabled,
          onClick: opts.onClick,
        },
        React.createElement("span", { className: "dag-dot", "aria-hidden": "true" }),
        React.createElement("span", { className: "dag-label" }, label),
        React.createElement("span", { className: "dag-state" }, stateText)
      );
    }

    function shortWorkflowLabel(label) {
      const text = String(label || "");
      return text.replace(/（[^）]*）\s*$/, "").trim() || text;
    }

    /** Shared fixed-position popup anchored above its trigger button. */
    function usePopupMenu() {
      const [open, setOpen] = React.useState(false);
      const [submenu, setSubmenu] = React.useState("");
      const [side, setSide] = React.useState("left");
      const [pos, setPos] = React.useState({ left: 8, bottom: 8 });
      const wrapRef = React.useRef(null);
      const trigRef = React.useRef(null);
      const menuRef = React.useRef(null);

      const place = React.useCallback(() => {
        const el = trigRef.current;
        if (!el || typeof window === "undefined") return;
        const r = el.getBoundingClientRect();
        const vw = window.innerWidth || 1024;
        const vh = window.innerHeight || 768;
        const width = 236;
        setPos({
          left: Math.max(8, Math.min(r.left, vw - width - 8)),
          bottom: Math.max(8, vh - r.top + 6),
        });
      }, []);

      React.useEffect(() => {
        if (!open) return undefined;
        const onDown = (ev) => {
          const target = ev.target;
          if (target && wrapRef.current && wrapRef.current.contains(target)) return;
          // The menu is portaled to document.body, outside the trigger wrapper.
          if (target && menuRef.current && menuRef.current.contains(target)) return;
          setOpen(false);
          setSubmenu("");
        };
        const onKey = (ev) => {
          if (ev.key !== "Escape") return;
          if (submenu) {
            ev.stopPropagation();
            const active = document.activeElement;
            const group = active && typeof active.closest === "function" ? active.closest(".dag-mgroup") : null;
            const groupBtn = group ? group.querySelector("button.dag-mi-group") : null;
            setSubmenu("");
            if (groupBtn && typeof groupBtn.focus === "function") groupBtn.focus();
            return;
          }
          setOpen(false);
          if (trigRef.current && typeof trigRef.current.focus === "function") trigRef.current.focus();
        };
        const onDismiss = () => {
          setOpen(false);
          setSubmenu("");
        };
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("keydown", onKey);
        window.addEventListener("resize", onDismiss);
        window.addEventListener("scroll", onDismiss, true);
        return () => {
          document.removeEventListener("mousedown", onDown, true);
          document.removeEventListener("keydown", onKey);
          window.removeEventListener("resize", onDismiss);
          window.removeEventListener("scroll", onDismiss, true);
        };
      }, [open, submenu]);

      // Opening the menu moves focus into it (portaled menus are outside the
      // trigger's DOM order, so Tab alone would otherwise skip past them).
      React.useEffect(() => {
        if (!open) return;
        const menu = menuRef.current;
        if (!menu) return;
        const first = menu.querySelector("button.dag-mi");
        if (first && typeof first.focus === "function") first.focus();
      }, [open]);

      const onMenuKeyDown = React.useCallback((ev) => {
        if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
        const menu = menuRef.current;
        if (!menu) return;
        const items = Array.from(menu.querySelectorAll("button.dag-mi"));
        if (!items.length) return;
        const current = items.indexOf(document.activeElement);
        ev.preventDefault();
        const step = ev.key === "ArrowDown" ? 1 : -1;
        const index = current < 0
          ? (step > 0 ? 0 : items.length - 1)
          : (current + step + items.length) % items.length;
        const next = items[index];
        if (next && typeof next.focus === "function") next.focus();
      }, []);

      const close = React.useCallback(() => {
        setOpen(false);
        setSubmenu("");
      }, []);
      const toggle = React.useCallback(() => {
        if (open) {
          setOpen(false);
          setSubmenu("");
          return;
        }
        place();
        setSubmenu("");
        setOpen(true);
      }, [open, place]);
      const openGroup = React.useCallback((label) => {
        setSubmenu(label);
        const menu = menuRef.current;
        const vw = (typeof window !== "undefined" && window.innerWidth) || 1024;
        if (menu) {
          const r = menu.getBoundingClientRect();
          setSide(r.right + 204 > vw - 8 ? "left" : "right");
        } else {
          setSide("left");
        }
      }, []);
      return { open, submenu, setSubmenu, side, pos, wrapRef, trigRef, menuRef, close, toggle, openGroup, onMenuKeyDown };
    }

    /**
     * Direction picker: top-level rows plus hover/focus flyout submenus for
     * grouped areas (Logisim 数字电路, 实验, academic/data/engineering/...).
     * Only the current short label is shown on the trigger, so the composer
     * toolbar stays compact.
     */
    function DirectionMenu(props) {
      const menu = usePopupMenu();
      const selected = props.value || "none";
      const itemButton = (it, closeSub) => {
        const on = it.id === selected;
        return React.createElement(
          "button",
          {
            key: "dir-" + it.id,
            type: "button",
            role: "menuitemradio",
            "aria-checked": on ? "true" : "false",
            className: "dag-mi",
            "data-selected": on ? "true" : "false",
            title: it.summary || it.full || it.label,
            onMouseEnter: closeSub ? () => menu.setSubmenu("") : undefined,
            onFocus: closeSub ? () => menu.setSubmenu("") : undefined,
            onClick: () => {
              menu.close();
              if (typeof props.onSelect === "function") props.onSelect(it.id);
            },
          },
          React.createElement("span", { className: "dag-mi-label" }, it.label),
          React.createElement("span", { className: "dag-mi-check", "aria-hidden": "true" }, on ? "✓" : "")
        );
      };
      const rows = [];
      for (const row of props.rows || []) {
        if (row.kind === "sep") {
          rows.push(React.createElement("div", { key: "sep-" + rows.length, className: "dag-menu-sep", role: "separator" }));
        } else if (row.kind === "group") {
          const active = menu.submenu === row.label;
          rows.push(React.createElement(
            "div",
            { key: "group-" + row.label, className: "dag-mgroup" },
            React.createElement(
              "button",
              {
                type: "button",
                role: "menuitem",
                className: "dag-mi dag-mi-group",
                "aria-haspopup": "menu",
                "aria-expanded": active ? "true" : "false",
                onMouseEnter: () => menu.openGroup(row.label),
                onFocus: () => menu.openGroup(row.label),
                onClick: () => menu.openGroup(row.label),
                onKeyDown: (ev) => {
                  if (ev.key === "ArrowRight") menu.openGroup(row.label);
                  if (ev.key === "ArrowLeft") {
                    ev.stopPropagation();
                    menu.setSubmenu("");
                  }
                },
              },
              React.createElement("span", { className: "dag-mi-label" }, row.label),
              React.createElement("span", { className: "dag-mi-arrow", "aria-hidden": "true" }, "▸")
            ),
            active
              ? React.createElement(
                "div",
                {
                  className: "dag-submenu",
                  role: "menu",
                  "aria-label": row.label + " 子选项",
                  "data-side": menu.side,
                },
                row.items.map((it) => itemButton(it, false))
              )
              : null
          ));
        } else {
          rows.push(itemButton(row, true));
        }
      }
      if (typeof props.onManage === "function") {
        rows.push(React.createElement("div", { key: "sep-manage", className: "dag-menu-sep", role: "separator" }));
        rows.push(React.createElement(
          "button",
          {
            key: "manage-custom",
            type: "button",
            role: "menuitem",
            className: "dag-mi dag-mi-manage",
            onClick: () => {
              menu.close();
              props.onManage();
            },
          },
          React.createElement("span", { className: "dag-mi-label" }, "管理预设…")
        ));
      }
      const portalReady = !!createPortal && typeof document !== "undefined" && !!document.body;
      const menuNode = menu.open
        ? React.createElement(
          "div",
          {
            className: "dag-menu" + (portalReady ? "" : " dag-menu-inline"),
            role: "menu",
            ref: menu.menuRef,
            "aria-label": props.ariaLabel,
            style: portalReady ? { left: menu.pos.left + "px", bottom: menu.pos.bottom + "px" } : undefined,
            onKeyDown: menu.onMenuKeyDown,
          },
          rows
        )
        : null;
      return React.createElement(
        "div",
        { className: "dag-picker-wrap", ref: menu.wrapRef },
        React.createElement(
          "button",
          {
            type: "button",
            ref: menu.trigRef,
            className: "dag-picker" + (menu.open ? " dag-picker-open" : ""),
            disabled: !!props.disabled,
            "aria-haspopup": "menu",
            "aria-expanded": menu.open ? "true" : "false",
            "aria-label": props.ariaLabel,
            title: props.title + (props.failedSuffix || ""),
            onClick: menu.toggle,
          },
          React.createElement("span", { className: "dag-label" }, props.label),
          React.createElement("span", { className: "dag-picker-value" }, props.displayText),
          React.createElement("span", { className: "dag-caret", "aria-hidden": "true" }, "▾")
        ),
        menuNode && portalReady ? createPortal(menuNode, document.body) : menuNode
      );
    }

    /** Flat single-level picker for the workflow setting. */
    function FlatMenu(props) {
      const menu = usePopupMenu();
      const selected = props.value || "";
      const portalReady = !!createPortal && typeof document !== "undefined" && !!document.body;
      const optionNodes = (props.options || []).map((it) => {
        const on = it.id === selected;
        return React.createElement(
          "button",
          {
            key: "wf-" + it.id,
            type: "button",
            role: "menuitemradio",
            "aria-checked": on ? "true" : "false",
            className: "dag-mi",
            "data-selected": on ? "true" : "false",
            title: it.summary || it.label,
            onClick: () => {
              menu.close();
              if (typeof props.onSelect === "function") props.onSelect(it.id);
            },
          },
          React.createElement("span", { className: "dag-mi-label" }, it.label),
          React.createElement("span", { className: "dag-mi-check", "aria-hidden": "true" }, on ? "✓" : "")
        );
      });
      if (typeof props.onManage === "function") {
        optionNodes.push(React.createElement("div", { key: "sep-manage", className: "dag-menu-sep", role: "separator" }));
        optionNodes.push(React.createElement(
          "button",
          {
            key: "manage-custom",
            type: "button",
            role: "menuitem",
            className: "dag-mi dag-mi-manage",
            onClick: () => {
              menu.close();
              props.onManage();
            },
          },
          React.createElement("span", { className: "dag-mi-label" }, "管理预设…")
        ));
      }
      const menuNode = menu.open
        ? React.createElement(
          "div",
          {
            className: "dag-menu" + (portalReady ? "" : " dag-menu-inline"),
            role: "menu",
            ref: menu.menuRef,
            "aria-label": props.ariaLabel,
            style: portalReady ? { left: menu.pos.left + "px", bottom: menu.pos.bottom + "px" } : undefined,
            onKeyDown: menu.onMenuKeyDown,
          },
          optionNodes
        )
        : null;
      return React.createElement(
        "div",
        { className: "dag-picker-wrap", ref: menu.wrapRef },
        React.createElement(
          "button",
          {
            type: "button",
            ref: menu.trigRef,
            className: "dag-picker" + (menu.open ? " dag-picker-open" : ""),
            disabled: !!props.disabled,
            "aria-haspopup": "menu",
            "aria-expanded": menu.open ? "true" : "false",
            "aria-label": props.ariaLabel,
            title: props.title + (props.failedSuffix || ""),
            onClick: menu.toggle,
          },
          React.createElement("span", { className: "dag-label" }, props.label),
          React.createElement("span", { className: "dag-picker-value" }, props.displayText),
          React.createElement("span", { className: "dag-caret", "aria-hidden": "true" }, "▾")
        ),
        menuNode && portalReady ? createPortal(menuNode, document.body) : menuNode
      );
    }

    /** Build the grouped direction rows from the state payload. */
    function buildDirectionRows(templates, state) {
      const all = Array.isArray(templates) ? templates : [];
      const list = all.filter((tpl) => tpl.visible !== false);
      const modeOn = state && state.mode === "on";
      const rows = [
        { kind: "item", id: "none", label: "不指定方向", summary: "不套用方向/阶段模板" },
        {
          kind: "item",
          id: "auto",
          label: modeOn ? "不确定，由模型建议" : "不确定，由模型建议（需开启对齐）",
          summary: modeOn
            ? "模型会在下一次复述时选择方向并说明理由"
            : "需开启对齐；当前关闭对齐时不套用方向模板",
        },
        { kind: "sep" },
      ];
      const groupOrder = state && Array.isArray(state.templateGroupOrder) ? state.templateGroupOrder : [];
      const itemOrder = state && state.templateItemOrder && typeof state.templateItemOrder === "object"
        ? state.templateItemOrder
        : {};
      const groups = new Map();
      const flat = [];
      for (const tpl of list) {
        const group = tpl.group || "";
        const leaf = tpl.leaf || tpl.label;
        if (group) {
          let g = groups.get(group);
          if (!g) {
            g = { kind: "group", label: group, items: [] };
            groups.set(group, g);
          }
          g.items.push({ id: tpl.id, label: leaf, summary: tpl.summary, full: tpl.label });
        } else {
          flat.push({ kind: "item", id: tpl.id, label: tpl.label, summary: tpl.summary });
        }
      }
      const groupList = Array.from(groups.values()).sort((a, b) => {
        const ia = groupOrder.indexOf(a.label);
        const ib = groupOrder.indexOf(b.label);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      for (const g of groupList) {
        const order = itemOrder[g.label];
        if (order) {
          g.items.sort((a, b) => {
            const ia = order.indexOf(a.label);
            const ib = order.indexOf(b.label);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
          });
        }
      }
      rows.push(...groupList);
      if (flat.length) {
        rows.push({ kind: "sep" });
        rows.push(...flat);
      }
      if (
        state && typeof state.template === "string" && state.template
        && state.template !== "auto" && state.template !== "none"
        && !list.some((tpl) => tpl.id === state.template)
      ) {
        const current = all.find((tpl) => tpl.id === state.template);
        rows.push({
          kind: "item",
          id: state.template,
          label: current ? (current.leaf || current.label) : state.template,
          summary: current ? (current.summary || "当前方向") : "未知方向 id",
        });
      }
      return rows;
    }

    /** Workflow menu options: visible entries plus a hidden current selection. */
    function buildWorkflowOptions(workflows, state) {
      const all = Array.isArray(workflows) ? workflows : [];
      const visible = all.filter((wf) => wf.visible !== false);
      if (!state || !state.workflow || visible.some((wf) => wf.id === state.workflow)) return visible;
      const current = all.find((wf) => wf.id === state.workflow);
      return [...visible, current || { id: state.workflow, label: state.workflow, summary: "" }];
    }

    /** Built-in direction groups with checked/partial state for the manager. */
    function buildPresetGroups(kind, items) {
      const list = Array.isArray(items) ? items : [];
      if (kind !== "template") return [];
      const groups = [];
      const map = new Map();
      for (const item of list) {
        const group = item.group || "";
        const key = group || "__ungrouped__";
        let bucket = map.get(key);
        if (!bucket) {
          bucket = { key, group, items: [] };
          map.set(key, bucket);
          groups.push(bucket);
        }
        bucket.items.push(item);
      }
      return groups.map((bucket) => {
        const allVisible = bucket.items.every((x) => x.visible !== false);
        const someVisible = bucket.items.some((x) => x.visible !== false);
        return { ...bucket, allVisible, someVisible, indeterminate: someVisible && !allVisible };
      });
    }

    /** Next visible-id list after toggling one item or a group. */
    function nextVisibleIds(items, toggled, visible) {
      const next = (Array.isArray(items) ? items : [])
        .filter((x) => x.visible !== false)
        .map((x) => x.id);
      for (const item of Array.isArray(toggled) ? toggled : []) {
        const index = next.indexOf(item.id);
        if (visible && index < 0) next.push(item.id);
        if (!visible && index >= 0) next.splice(index, 1);
      }
      return next;
    }

    function emptyPresetForm(kind) {
      return kind === "workflow"
        ? { id: "", label: "", summary: "", line: "", reviewOnly: false }
        : { id: "", label: "", summary: "", cardLine: "", group: "", materialsText: "" };
    }

    function templateMaterialsToText(tpl) {
      return (tpl.defaultMaterials || [])
        .map((m) => [m.label || "", m.reason || "", m.status || "missing"].join(" | "))
        .join("\n");
    }

    function textToTemplateMaterials(text) {
      return String(text || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split("|").map((s) => s.trim());
          const label = parts[0] || "";
          const reason = parts[1] || "";
          const raw = (parts[2] || "").toLowerCase();
          const status = raw === "have" || raw === "optional" ? raw : "missing";
          return { label, ...(reason ? { reason } : {}), status };
        });
    }

    function presetErrorMessage(reason) {
      const map = {
        "invalid-preset": "预设内容不合法",
        "builtin-readonly": "内置项不可修改或删除",
        "limit-reached": "自定义数量已达上限",
        "no-live-session": "当前会话不可用，请刷新页面后重试",
        "not-found": "未找到该自定义项",
        network: "网络请求失败",
        "missing-sessionId": "缺少会话标识",
        "invalid-kind": "类型不合法",
        "invalid-visibility": "显示设置不合法",
      };
      return map[reason] || reason || "操作失败";
    }

    /** Custom direction/workflow CRUD dialog (portaled out of the composer). */
    function PresetManager(props) {
      const initialKind = props.initialKind === "workflow" ? "workflow" : "template";
      const [kind, setKind] = React.useState(initialKind);
      const [editingId, setEditingId] = React.useState("");
      const [form, setForm] = React.useState(() => emptyPresetForm(initialKind));
      const [error, setError] = React.useState("");
      const [busy, setBusy] = React.useState("");
      const portalReady = !!createPortal && typeof document !== "undefined" && !!document.body;

      React.useEffect(() => {
        const onKey = (ev) => {
          if (ev.key !== "Escape") return;
          if (busy) return;
          ev.stopPropagation();
          if (typeof props.onClose === "function") props.onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, [busy, props.onClose]);

      const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
      const switchKind = (next) => {
        if (busy || next === kind) return;
        setKind(next);
        setEditingId("");
        setForm(emptyPresetForm(next));
        setError("");
      };
      const resetForm = () => {
        setEditingId("");
        setForm(emptyPresetForm(kind));
        setError("");
      };
      const startEdit = (item) => {
        setEditingId(item.id);
        setError("");
        if (kind === "template") {
          setForm({
            id: item.id,
            label: item.label || "",
            summary: item.summary || "",
            cardLine: item.cardLine || "",
            group: item.group || "",
            materialsText: templateMaterialsToText(item),
          });
        } else {
          setForm({
            id: item.id,
            label: item.label || "",
            summary: item.summary || "",
            line: item.line || "",
            reviewOnly: item.reviewOnly === true,
          });
        }
      };
      const save = async () => {
        if (busy) return;
        setBusy("save");
        setError("");
        const preset = kind === "template"
          ? {
            id: form.id,
            label: form.label,
            summary: form.summary,
            cardLine: form.cardLine,
            group: form.group,
            defaultMaterials: textToTemplateMaterials(form.materialsText),
          }
          : {
            id: form.id,
            label: form.label,
            summary: form.summary,
            line: form.line,
            reviewOnly: form.reviewOnly === true,
          };
        const result = await savePreset(props.sessionId, kind, preset);
        setBusy("");
        if (!result.ok) {
          setError(presetErrorMessage(result.reason));
          return;
        }
        if (result.state && typeof props.onState === "function") props.onState(result.state);
        setEditingId(String(preset.id || "").trim().toLowerCase());
      };
      const remove = async (item) => {
        if (busy) return;
        if (typeof window !== "undefined" && typeof window.confirm === "function") {
          const ok = window.confirm("删除自定义" + (kind === "template" ? "方向" : "工作方式") + "“" + item.label + "”（" + item.id + "）？\n使用它作为默认值的会话会被清空该选择。");
          if (!ok) return;
        }
        setBusy("delete");
        setError("");
        const result = await deletePreset(props.sessionId, kind, item.id);
        setBusy("");
        if (!result.ok) {
          setError(presetErrorMessage(result.reason));
          return;
        }
        if (result.state && typeof props.onState === "function") props.onState(result.state);
        if (editingId === item.id) resetForm();
      };

      const source = kind === "template" ? (props.templates || []) : (props.workflows || []);
      const customItems = source.filter((item) => item.custom === true);
      const builtinItems = source.filter((item) => item.custom !== true);
      const visibleBuiltinCount = builtinItems.filter((item) => item.visible !== false).length;
      const visibleCustomCount = customItems.filter((item) => item.visible !== false).length;
      const noVisibleItems = visibleBuiltinCount === 0 && visibleCustomCount === 0;
      const changeVisibility = async (visibleIds, reset) => {
        if (busy) return;
        setBusy("visibility");
        setError("");
        const result = await setPresetVisibility(props.sessionId, kind, visibleIds, reset === true);
        setBusy("");
        if (!result.ok) {
          setError(presetErrorMessage(result.reason));
          return;
        }
        if (result.state && typeof props.onState === "function") props.onState(result.state);
      };
      const setItemsVisible = (items, visible) => changeVisibility(nextVisibleIds(source, items, visible), false);
      const setItemVisible = (item, visible) => setItemsVisible([item], visible);
      const renderBuiltinItem = (item) => {
        const leaf = kind === "template" ? (item.leaf || item.label) : item.label;
        return React.createElement(
          "label",
          { key: "builtin-" + item.id, className: "dag-builtin-item", title: item.summary || item.label },
          React.createElement("input", {
            type: "checkbox",
            checked: item.visible !== false,
            disabled: busy !== "",
            onChange: (ev) => setItemVisible(item, ev.target.checked),
          }),
          React.createElement(
            "span",
            { className: "dag-builtin-text" },
            React.createElement("span", { className: "dag-builtin-label" }, leaf),
            React.createElement("span", { className: "dag-builtin-id" }, item.id)
          )
        );
      };
      const builtinNodes = [];
      if (kind === "template") {
        for (const bucket of buildPresetGroups(kind, builtinItems)) {
          if (bucket.group) {
            builtinNodes.push(React.createElement(
              "label",
              {
                key: "builtin-group-" + bucket.group,
                className: "dag-builtin-group dag-builtin-group-toggle",
                title: "切换该分组全部预设的显示",
              },
              React.createElement("input", {
                type: "checkbox",
                checked: bucket.allVisible,
                ref: (el) => { if (el) el.indeterminate = bucket.indeterminate; },
                disabled: busy !== "",
                onChange: () => setItemsVisible(bucket.items, !bucket.allVisible),
              }),
              React.createElement("span", null, bucket.group)
            ));
          } else {
            builtinNodes.push(React.createElement("div", { key: "builtin-group-ungrouped", className: "dag-builtin-group" }, "未分组"));
          }
          for (const item of bucket.items) builtinNodes.push(renderBuiltinItem(item));
        }
      } else {
        for (const item of builtinItems) builtinNodes.push(renderBuiltinItem(item));
      }
      const builtinSection = React.createElement(
        "div",
        { className: "dag-builtin-list" },
        React.createElement(
          "div",
          { className: "dag-builtin-head" },
          React.createElement("div", { className: "dag-manage-section-title" }, "内置预设（勾选后显示在菜单）"),
          React.createElement(
            "div",
            { className: "dag-builtin-actions" },
            React.createElement("button", {
              type: "button",
              className: "dag-mini-btn",
              disabled: busy !== "" || (visibleBuiltinCount === builtinItems.length && visibleCustomCount === customItems.length),
              onClick: () => changeVisibility(source.map((x) => x.id), false),
            }, "全部显示"),
            React.createElement("button", {
              type: "button",
              className: "dag-mini-btn",
              disabled: busy !== "",
              onClick: () => changeVisibility(null, true),
            }, "恢复默认")
          )
        ),
        React.createElement(
          "div",
          { className: "dag-builtin-hint" },
          "已显示：内置 " + visibleBuiltinCount + " / " + builtinItems.length + "，自定义 " + visibleCustomCount + " / " + customItems.length + "；隐藏只影响菜单和模型可选清单，不删除预设，已有会话不受影响。" +
          (noVisibleItems ? " 当前没有可见项；菜单只保留“不指定”/当前已选项，建议至少勾选一项。" : "")
        ),
        builtinNodes.length > 0
          ? builtinNodes
          : React.createElement("div", { className: "dag-manage-empty" }, "没有内置预设")
      );
      const field = (label, control, hint) => React.createElement(
        "label",
        { className: "dag-field" },
        React.createElement("span", { className: "dag-field-label" }, label),
        control,
        hint ? React.createElement("span", { className: "dag-field-hint" }, hint) : null
      );
      const input = (key, placeholder, extra) => React.createElement("input", {
        className: "dag-input",
        type: "text",
        value: form[key] || "",
        placeholder: placeholder || "",
        disabled: busy !== "" || (extra && extra.disabled),
        onChange: (ev) => setField(key, ev.target.value),
      });
      const textarea = (key, rows, placeholder) => React.createElement("textarea", {
        className: "dag-textarea",
        rows,
        value: form[key] || "",
        placeholder: placeholder || "",
        disabled: busy !== "",
        onChange: (ev) => setField(key, ev.target.value),
      });

      const list = React.createElement(
        "div",
        { className: "dag-manage-list" },
        builtinSection,
        React.createElement("div", { className: "dag-manage-section-title" }, "我的自定义项"),
        customItems.length === 0
          ? React.createElement("div", { className: "dag-manage-empty" }, "还没有自定义项。填写右侧表单即可新增。")
          : customItems.map((item) => React.createElement(
            "div",
            { key: item.id, className: "dag-manage-item", "data-editing": editingId === item.id ? "true" : "false" },
            React.createElement("input", {
              type: "checkbox",
              className: "dag-manage-check",
              checked: item.visible !== false,
              disabled: busy !== "",
              "aria-label": "显示/隐藏 " + item.label,
              title: "勾选后显示在菜单；隐藏不会删除该项",
              onChange: (ev) => setItemVisible(item, ev.target.checked),
            }),
            React.createElement(
              "div",
              { className: "dag-manage-item-text" },
              React.createElement("span", { className: "dag-manage-item-label" }, item.label),
              React.createElement("span", { className: "dag-manage-item-id" }, item.id)
            ),
            React.createElement(
              "div",
              { className: "dag-manage-item-actions" },
              React.createElement("button", { type: "button", className: "dag-mini-btn", disabled: busy !== "", onClick: () => startEdit(item) }, "编辑"),
              React.createElement("button", { type: "button", className: "dag-mini-btn dag-mini-danger", disabled: busy !== "", onClick: () => remove(item) }, "删除")
            )
          ))
      );

      const formBlock = React.createElement(
        "div",
        { className: "dag-manage-form" },
        React.createElement("div", { className: "dag-manage-section-title" }, editingId ? "编辑自定义" + (kind === "template" ? "方向" : "工作方式") : "新增自定义" + (kind === "template" ? "方向" : "工作方式")),
        field("ID", input("id", "小写字母开头，如 my-lab", { disabled: editingId !== "" }), editingId ? "编辑时 ID 不可修改；如需换 ID 请新建后删除旧项。" : "2–32 位小写字母/数字/连字符，不能与内置项同名。"),
        field("名称", input("label", kind === "template" ? "例如：我的实验流程" : "例如：分阶段交付")),
        field("说明", input("summary", "一句话说明它适合什么任务")),
        kind === "template"
          ? field("检查点", textarea("cardLine", 3, "核对哪些内容；会出现在复述卡、验收标准和系统提示里"))
          : field("方式要求", textarea("line", 3, "模型应遵循的交付纪律；会写入系统提示和需求卡")),
        kind === "template"
          ? field("分组（可选）", input("group", "例如：实验 / 我的流程"), "填写后会在方向菜单里作为一级分组，悬停展开子项。")
          : null,
        kind === "template"
          ? field(
            "默认材料（每行一项）",
            textarea("materialsText", 4, "名称 | 原因 | have/missing/optional\n例如：课程评分标准 | 决定评分重点 | missing"),
            "缺少 status 时按 missing 处理；最多 5 项（以插件 maxMaterialItems 配置为准）。"
          )
          : React.createElement(
            "label",
            { className: "dag-check-line" },
            React.createElement("input", {
              type: "checkbox",
              checked: form.reviewOnly === true,
              disabled: busy !== "",
              onChange: (ev) => setField("reviewOnly", ev.target.checked),
            }),
            React.createElement("span", null, "只评审（不改文件）——开启后复用现有硬只读工具门禁")
          ),
        error ? React.createElement("div", { className: "dag-manage-error", role: "alert" }, error) : null,
        React.createElement(
          "div",
          { className: "dag-manage-actions" },
          React.createElement("button", { type: "button", className: "dag-btn dag-btn-primary", disabled: busy !== "", onClick: save }, busy === "save" ? "保存中…" : "保存"),
          React.createElement("button", { type: "button", className: "dag-btn", disabled: busy !== "", onClick: resetForm }, editingId ? "取消编辑" : "清空")
        )
      );

      const modal = React.createElement(
        "div",
        {
          className: "dag-modal-backdrop",
          onMouseDown: (ev) => {
            if (ev.target !== ev.currentTarget || busy !== "") return;
            if (typeof props.onClose === "function") props.onClose();
          },
        },
        React.createElement(
          "div",
          {
            className: "dag-modal",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": "管理方向与工作方式",
            onKeyDown: (ev) => {
              if (ev.key === "Escape") {
                ev.stopPropagation();
                if (busy === "" && typeof props.onClose === "function") props.onClose();
              } else if (!(ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName))) {
                ev.stopPropagation();
              }
            },
          },
          React.createElement(
            "div",
            { className: "dag-modal-head" },
            React.createElement("span", { className: "dag-modal-title" }, "管理方向与工作方式"),
            React.createElement("button", { type: "button", className: "dag-modal-close", disabled: busy !== "", onClick: () => { if (typeof props.onClose === "function") props.onClose(); }, "aria-label": "关闭" }, "×")
          ),
          React.createElement(
            "div",
            { className: "dag-tabs", role: "tablist" },
            React.createElement("button", { type: "button", role: "tab", "aria-selected": kind === "template" ? "true" : "false", className: "dag-tab" + (kind === "template" ? " dag-tab-active" : ""), disabled: busy !== "", onClick: () => switchKind("template") }, "方向"),
            React.createElement("button", { type: "button", role: "tab", "aria-selected": kind === "workflow" ? "true" : "false", className: "dag-tab" + (kind === "workflow" ? " dag-tab-active" : ""), disabled: busy !== "", onClick: () => switchKind("workflow") }, "工作方式")
          ),
          React.createElement(
            "div",
            { className: "dag-modal-body" },
            list,
            formBlock
          ),
          React.createElement("div", { className: "dag-modal-foot" }, "隐藏=不在菜单和模型可选清单显示，不删除预设，也不影响已有会话；内置预设不可编辑或删除；自定义项与显示设置保存在本地 presets.json，所有会话共享。")
        )
      );
      return portalReady ? createPortal(modal, document.body) : modal;
    }

    function AlignSwitch(props) {
      const [state, setState] = React.useState(null);
      const [busy, setBusy] = React.useState("");
      const [failed, setFailed] = React.useState(false);
      const [manager, setManager] = React.useState(null);
      const timers = React.useRef(new Set());
      const sessionId = props.sessionId;
      const sessionRef = React.useRef(sessionId);

      React.useEffect(() => () => {
        for (const id of timers.current) window.clearTimeout(id);
        timers.current.clear();
      }, []);

      React.useEffect(() => {
        sessionRef.current = sessionId;
        // Drop delayed refreshes/busy resets that belong to the previous session.
        for (const id of timers.current) window.clearTimeout(id);
        timers.current.clear();
        setBusy("");
        setFailed(false);
        setManager(null);
      }, [sessionId]);

      React.useEffect(() => {
        if (typeof sessionId !== "string" || sessionId === "") {
          setState(null);
          return undefined;
        }
        let alive = true;
        let timer = 0;
        let controller = null;
        const tick = async () => {
          controller = typeof AbortController !== "undefined" ? new AbortController() : null;
          const next = await fetchState(sessionId, controller ? controller.signal : undefined);
          if (!alive) return;
          setState(next);
          if (next) setFailed(false);
          timer = window.setTimeout(tick, POLL_MS);
        };
        tick();
        return () => {
          alive = false;
          window.clearTimeout(timer);
          try { if (controller) controller.abort(); } catch { /* ignore */ }
        };
      }, [sessionId]);

      const refreshSoon = React.useCallback((sid) => {
        for (const ms of CLICK_REFRESH_MS) {
          const id = window.setTimeout(() => {
            timers.current.delete(id);
            fetchState(sid).then((next) => {
              if (sessionRef.current !== sid) return;
              if (next) {
                setState(next);
                setFailed(false);
              }
            });
          }, ms);
          timers.current.add(id);
        }
      }, []);

      const inert = !sessionId;
      const stateKnown = state !== null;
      const alignOn = state ? state.mode === "on" : false;
      const materialOn = state ? state.mode === "on" && state.materialsMode === "on" : false;
      const pending = state ? state.pending : null;
      const materialDisabled = inert || busy !== "" || !stateKnown || !alignOn;
      const availableTemplates = state && Array.isArray(state.templates) ? state.templates : [];
      const availableWorkflows = state && Array.isArray(state.workflows) ? state.workflows : [];
      const templateRows = stateKnown ? buildDirectionRows(availableTemplates, state) : [];
      const templateValue = stateKnown && state.template ? state.template : "none";
      const templateDisabled = inert || busy !== "" || !stateKnown;
      const currentTemplate = availableTemplates.find((tpl) => tpl.id === state.template);
      let templateDisplay = "不指定";
      if (!stateKnown) templateDisplay = "—";
      else if (state.template === "auto") templateDisplay = "由模型建议";
      else if (state.template) {
        templateDisplay = currentTemplate ? (currentTemplate.leaf || currentTemplate.label) : state.template;
      }
      const workflowOptions = stateKnown ? buildWorkflowOptions(availableWorkflows, state) : [];
      const workflowValue = stateKnown && state.workflow ? state.workflow : "standard";
      const currentWorkflow = availableWorkflows.find((wf) => wf.id === workflowValue);
      const workflowDisplay = !stateKnown
        ? "—"
        : shortWorkflowLabel(currentWorkflow ? currentWorkflow.label : (state.workflow || "standard"));
      const workflowDisabled = inert || busy !== "" || !stateKnown;

      const toggle = React.useCallback(async (kind) => {
        if (busy || inert) return;
        if (kind === "materials" && materialDisabled) return;
        setBusy(kind);
        const next = await toggleMode(sessionId, kind);
        if (sessionRef.current !== sessionId) return;
        if (next) {
          setState(next);
          setFailed(false);
        } else {
          setFailed(true);
        }
        refreshSoon(sessionId);
        const id = window.setTimeout(() => {
          timers.current.delete(id);
          setBusy("");
        }, 650);
        timers.current.add(id);
      }, [busy, inert, materialDisabled, refreshSoon, sessionId]);

      const chooseTemplate = React.useCallback(async (template) => {
        if (busy || inert || !stateKnown) return;
        setBusy("template");
        const next = await setTemplateMode(sessionId, template);
        if (sessionRef.current !== sessionId) return;
        if (next) {
          setState(next);
          setFailed(false);
        } else {
          setFailed(true);
        }
        refreshSoon(sessionId);
        const id = window.setTimeout(() => {
          timers.current.delete(id);
          setBusy("");
        }, 650);
        timers.current.add(id);
      }, [busy, inert, refreshSoon, sessionId, stateKnown]);

      const chooseWorkflow = React.useCallback(async (workflow) => {
        if (busy || inert || !stateKnown) return;
        setBusy("workflow");
        const next = await setWorkflowMode(sessionId, workflow);
        if (sessionRef.current !== sessionId) return;
        if (next) {
          setState(next);
          setFailed(false);
        } else {
          setFailed(true);
        }
        refreshSoon(sessionId);
        const id = window.setTimeout(() => {
          timers.current.delete(id);
          setBusy("");
        }, 650);
        timers.current.add(id);
      }, [busy, inert, refreshSoon, sessionId, stateKnown]);

      const failedSuffix = failed ? "（上次操作失败，请重试）" : "";
      return React.createElement(
        "div",
        { className: "dag-controls" },
        React.createElement(
          DirectionMenu,
          {
            label: "方向",
            displayText: templateDisplay,
            ariaLabel: "会话方向/阶段（下一次复述生效）",
            title: templateTitle(state),
            failedSuffix,
            disabled: templateDisabled,
            value: templateValue,
            rows: templateRows,
            onSelect: chooseTemplate,
            onManage: () => setManager("template"),
          }
        ),
        React.createElement(
          FlatMenu,
          {
            label: "方式",
            displayText: workflowDisplay,
            ariaLabel: "工作方式（与方向独立）",
            title: workflowTitle(state),
            failedSuffix,
            disabled: workflowDisabled,
            value: workflowValue,
            options: workflowOptions,
            onSelect: chooseWorkflow,
            onManage: () => setManager("workflow"),
          }
        ),
        React.createElement(
          "div",
          { className: "dag-switch", role: "group", "aria-label": "对齐与材料门禁开关" },
          segment("align", "对齐", alignStateText(state), {
            on: alignOn,
            pending: !!pending,
            known: stateKnown,
            disabled: inert || busy !== "",
            title: alignTitle(state) + failedSuffix,
            onClick: () => toggle("align"),
          }),
          segment("materials", "材料", materialStateText(state), {
            on: materialOn,
            pending: !!pending && alignOn,
            known: stateKnown && alignOn,
            disabled: materialDisabled,
            title: materialTitle(state) + failedSuffix,
            onClick: () => toggle("materials"),
          })
        ),
        manager
          ? React.createElement(PresetManager, {
            initialKind: manager,
            sessionId,
            templates: availableTemplates,
            workflows: availableWorkflows,
            onClose: () => setManager(null),
            onState: (next) => {
              if (sessionRef.current !== sessionId) return;
              setState(next);
              setFailed(false);
            },
          })
          : null
      );
    }

    const STYLE_ATTR_NAME = STYLE_ATTR;
    const css = [
      ".dag-controls{order:1;display:inline-flex !important;align-items:center;gap:4px;flex:none !important;align-self:center;min-width:0;max-width:100%;color:var(--dsw-alias-label-primary,currentColor)}",
      ".dag-switch{display:inline-flex !important;align-items:center;gap:2px;padding:2px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.32));background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08));font:inherit;color:inherit;flex:none !important}",
      "button.dag-seg{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:4px;margin:0;padding:4px 7px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:max(11px,.78em);line-height:1;white-space:nowrap;cursor:pointer;opacity:1}",
      "button.dag-seg:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.16))}",
      "button.dag-seg:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,currentColor);outline-offset:1px}",
      "button.dag-seg:disabled{opacity:.45;cursor:default}",
      ".dag-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary,#8b8b8b);flex:none}",
      "button.dag-seg[data-on='true'] .dag-dot{background:var(--dsw-alias-state-success-primary,#3fb950)}",
      "button.dag-seg[data-pending='true'] .dag-dot{background:var(--dsw-alias-state-warn-primary,#e3a008)}",
      "button.dag-seg[data-known='false'] .dag-dot{background:var(--dsw-alias-state-idle-primary,#8b8b8b)}",
      ".dag-label{opacity:.78}",
      ".dag-state{font-variant-numeric:tabular-nums;font-weight:600}",
      "button.dag-seg[data-pending='true'] .dag-state{color:var(--dsw-alias-state-warn-primary,#b7791f)}",
      ".dag-picker-wrap{position:relative;display:inline-flex;align-items:center;flex:none}",
      "button.dag-picker{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:3px;margin:0;padding:3px 7px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.32));border-radius:999px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08));color:inherit;font:inherit;font-size:max(11px,.78em);line-height:1.2;white-space:nowrap;cursor:pointer;max-width:136px}",
      "button.dag-picker:hover:not(:disabled),button.dag-picker-open{background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.16))}",
      "button.dag-picker:disabled{opacity:.55;cursor:default}",
      "button.dag-picker:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,currentColor);outline-offset:1px}",
      ".dag-picker-value{font-weight:600;overflow:hidden;text-overflow:ellipsis;min-width:0}",
      ".dag-caret{opacity:.7;font-size:.85em;line-height:1;flex:none}",
      ".dag-menu{position:fixed;z-index:2147483000;min-width:196px;padding:5px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.35));border-radius:10px;background-color:var(--dsw-alias-bg-overlay,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 10px 30px rgba(0,0,0,.28);font-size:max(11px,.8em);line-height:1.25}",
      ".dag-menu-inline{position:absolute;left:0;right:auto;top:auto;bottom:calc(100% + 6px)}",
      ".dag-menu-sep{height:1px;margin:4px;background:var(--dsw-alias-border-l1,rgba(128,128,128,.28))}",
      ".dag-mgroup{position:relative;display:block}",
      "button.dag-mi{appearance:none;-webkit-appearance:none;display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin:0;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:inherit;text-align:left;white-space:nowrap;cursor:pointer}",
      "button.dag-mi:hover,button.dag-mi:focus-visible,button.dag-mi[aria-expanded='true']{background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.18));outline:none}",
      "button.dag-mi[data-selected='true']{font-weight:600}",
      ".dag-mi-check{width:1em;flex:none;opacity:.85;text-align:center}",
      ".dag-mi-arrow{opacity:.7;font-size:.9em;flex:none}",
      ".dag-submenu{position:absolute;top:-5px;min-width:184px;padding:5px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.35));border-radius:10px;background-color:var(--dsw-alias-bg-overlay,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 10px 30px rgba(0,0,0,.28);z-index:1;display:flex;flex-direction:column;gap:1px}",
      ".dag-submenu[data-side='right']{left:100%;margin-left:2px}",
      ".dag-submenu[data-side='left']{right:100%;margin-right:2px}",
      "button.dag-mi.dag-mi-manage{font-weight:600}",
      ".dag-modal-backdrop{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.48);box-sizing:border-box}",
      ".dag-modal{display:flex;flex-direction:column;width:min(760px,100%);max-height:min(86vh,720px);overflow:hidden;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.35));border-radius:14px;background-color:var(--dsw-alias-bg-overlay,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 18px 60px rgba(0,0,0,.42);font-size:max(12px,.82em);line-height:1.4}",
      ".dag-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28))}",
      ".dag-modal-title{font-weight:700;font-size:1.05em}",
      ".dag-modal-close{appearance:none;-webkit-appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:1.3em;line-height:1;padding:2px 6px;border-radius:6px;cursor:pointer;opacity:.75}",
      ".dag-modal-close:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.18));opacity:1}",
      ".dag-tabs{display:flex;gap:4px;padding:8px 14px 0}",
      ".dag-tab{appearance:none;-webkit-appearance:none;border:1px solid transparent;background:transparent;color:inherit;font:inherit;padding:5px 12px;border-radius:8px 8px 0 0;cursor:pointer;opacity:.7}",
      ".dag-tab:hover:not(:disabled){opacity:1;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08))}",
      ".dag-tab.dag-tab-active{opacity:1;font-weight:700;background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.16));border-color:var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-bottom-color:transparent}",
      ".dag-modal-body{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1.25fr);gap:14px;padding:12px 14px 14px;overflow-y:auto;min-height:0}",
      ".dag-manage-section-title{font-weight:700;opacity:.85;margin:0 0 6px;font-size:.95em}",
      ".dag-manage-list,.dag-manage-form{min-width:0}",
      ".dag-manage-empty{opacity:.65;line-height:1.5;padding:6px 0}",
      ".dag-builtin-list{margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28))}",
      ".dag-builtin-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".dag-builtin-head .dag-manage-section-title{margin-bottom:0}",
      ".dag-builtin-actions{display:flex;gap:4px;flex:none}",
      ".dag-builtin-hint{opacity:.62;font-size:.88em;line-height:1.4;margin:4px 0 6px}",
      ".dag-builtin-group{font-size:.88em;font-weight:700;opacity:.62;margin:7px 0 2px}",
      ".dag-builtin-group-toggle{display:flex;align-items:center;gap:6px;cursor:pointer}",
      ".dag-builtin-group-toggle:hover{opacity:.85}",
      ".dag-builtin-group-toggle input[type='checkbox']{margin:0;flex:none;accent-color:var(--dsw-alias-button-info-fill,#3b82f6)}",
      ".dag-builtin-item{display:flex;align-items:flex-start;gap:6px;padding:3px 4px;border-radius:6px;cursor:pointer}",
      ".dag-builtin-item:hover{background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08))}",
      ".dag-builtin-item input[type='checkbox']{margin:2px 0 0;flex:none;accent-color:var(--dsw-alias-button-info-fill,#3b82f6)}",
      ".dag-builtin-text{display:flex;flex-direction:column;min-width:0;gap:0}",
      ".dag-builtin-label{line-height:1.35;overflow-wrap:anywhere}",
      ".dag-builtin-id{opacity:.55;font-size:.86em;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dag-manage-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-radius:8px;margin-bottom:5px}",
      ".dag-manage-item[data-editing='true']{border-color:var(--dsw-alias-brand-primary,currentColor)}",
      ".dag-manage-check{flex:none;margin:0;accent-color:var(--dsw-alias-button-info-fill,#3b82f6)}",
      ".dag-manage-item-text{display:flex;flex-direction:column;min-width:0;gap:1px}",
      ".dag-manage-item-label{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dag-manage-item-id{opacity:.62;font-size:.88em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dag-manage-item-actions{display:flex;gap:4px;flex:none}",
      "button.dag-mini-btn{appearance:none;-webkit-appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.32));background:transparent;color:inherit;font:inherit;font-size:.92em;line-height:1.2;padding:3px 8px;border-radius:6px;cursor:pointer}",
      "button.dag-mini-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.18))}",
      "button.dag-mini-btn:disabled{opacity:.5;cursor:default}",
      "button.dag-mini-danger{color:var(--dsw-alias-state-error-primary,#d1242f)}",
      ".dag-manage-form{display:flex;flex-direction:column;gap:8px}",
      ".dag-field{display:flex;flex-direction:column;gap:3px;min-width:0}",
      ".dag-field-label{opacity:.8;font-size:.94em}",
      ".dag-field-hint{opacity:.6;font-size:.88em;line-height:1.35;white-space:pre-line}",
      ".dag-input,.dag-textarea{box-sizing:border-box;width:100%;margin:0;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.35));border-radius:8px;background-color:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08));color:var(--dsw-alias-label-primary,CanvasText);font:inherit;font-size:max(11px,.86em);line-height:1.35;outline:none}",
      ".dag-textarea{resize:vertical;min-height:56px}",
      ".dag-input::placeholder,.dag-textarea::placeholder{color:inherit;opacity:.42}",
      ".dag-input:focus-visible,.dag-textarea:focus-visible{border-color:var(--dsw-alias-brand-primary,currentColor);outline:1px solid var(--dsw-alias-brand-primary,currentColor);outline-offset:0}",
      ".dag-input:disabled,.dag-textarea:disabled{opacity:.55;cursor:not-allowed}",
      ".dag-check-line{display:flex;align-items:center;gap:6px;font-size:.95em;line-height:1.4}",
      ".dag-check-line input[type='checkbox']{accent-color:var(--dsw-alias-button-info-fill,#3b82f6)}",
      ".dag-manage-error{color:var(--dsw-alias-state-error-primary,#d1242f);font-size:.95em;line-height:1.4;white-space:pre-wrap;word-break:break-word}",
      ".dag-manage-actions{display:flex;gap:8px;margin-top:2px}",
      "button.dag-btn{appearance:none;-webkit-appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.35));background:transparent;color:inherit;font:inherit;font-size:.96em;line-height:1.2;padding:6px 12px;border-radius:8px;cursor:pointer}",
      "button.dag-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.18))}",
      "button.dag-btn:disabled{opacity:.55;cursor:default}",
      "button.dag-btn-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#3b82f6));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-label-primary-inverted,#fff));font-weight:600}",
      "button.dag-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#3b82f6)))}",
      ".dag-modal-foot{padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));opacity:.65;font-size:.9em;line-height:1.45}",
      "@media (max-width:720px){.dag-picker .dag-label{display:none}}",
      "@media (max-width:640px){.dag-modal-body{grid-template-columns:1fr}}",
      "@media (prefers-contrast: more){button.dag-seg:disabled,button.dag-picker:disabled{opacity:.7}.dag-label{opacity:1}button.dag-seg[data-known='false'] .dag-dot{outline:1px solid currentColor}}",
      "@supports selector(:has(*)){*:has(>[data-slot='conversation.input.right'])>:last-child:not(.dag-controls):not(.dsc-btn){order:2}}",
    ].join("\n");

    const inject = ["slots"];

    function apply(ctx) {
      ctx.effect(() => {
        if (typeof document === "undefined") return undefined;
        document.querySelectorAll('style[data-plugin="' + STYLE_ATTR_NAME + '"]').forEach((node) => node.remove());
        const style = document.createElement("style");
        style.dataset.plugin = STYLE_ATTR_NAME;
        style.textContent = css;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, "dsh-align-gate: styles");

      if (ctx.slots === undefined) {
        console.error("[dsh-align-gate] no slots service; composer switch not registered");
        return;
      }
      ctx.effect(() => {
        try {
          return ctx.slots.inject("conversation.input.right", function* () {
            yield ctx.slots.register({
              name: "conversation.input.right",
              id: "dsh-align-gate-switch",
              order: 88,
              inject: (sessionId) => ({ sessionId }),
            }, (slotProps) => React.createElement(AlignSwitch, slotProps));
          });
        } catch (error) {
          console.error("[dsh-align-gate] composer switch slot registration failed", error);
          return () => {};
        }
      }, "dsh-align-gate: composer switch");
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.__test = { buildDirectionRows, buildWorkflowOptions, buildPresetGroups, nextVisibleIds };
    return module.exports;
  },
});
