    // 外观动效以交互与状态反馈为主；动态小脸允许低频空闲微动，并统一尊重 reduced-motion。
    const CSS = `
.fm-root{--fm-radius:14px;--fm-ease:cubic-bezier(.22,.8,.26,1);--fm-ease-out:cubic-bezier(.22,1,.36,1);
  --fm-dur-fast:.18s;--fm-dur-base:.28s;--fm-dur-slow:.46s;--fm-spring-soft:cubic-bezier(.3,1.25,.5,1);--fm-spring-pop:cubic-bezier(.34,1.56,.64,1);
  /* 字体：宿主显式设置的字体变量优先；未设置时用用户在全局外观里选的角色字体（自带中文兜底）；都没有则保持原观感。 */
  --fm-font-ui:var(--dsh-font-family-ui,var(--fm-font-ui-user,inherit));
  --fm-font-body:var(--dsh-font-family-body,var(--dsh-font-family-ui,var(--fm-font-body-user,inherit)));
  --fm-font-code:var(--dsh-font-family-code,var(--dsh-font-family-mono,var(--fm-font-code-user,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)));
  --fm-accent:var(--dsw-alias-state-business-primary,#4f6bed);
  --fm-accent-soft:rgba(79,107,237,.10);
  --fm-accent-soft:color-mix(in srgb,var(--fm-accent) 11%,transparent);
  --fm-accent-line:rgba(79,107,237,.38);
  --fm-accent-line:color-mix(in srgb,var(--fm-accent) 42%,var(--dsw-alias-border-l2,rgba(0,0,0,.14)));
  height:100%;width:100%;min-width:0;overflow:auto;box-sizing:border-box;position:relative;container:fm / inline-size;
  background:radial-gradient(1100px 360px at 50% -140px,var(--fm-accent-soft),transparent 72%),var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  padding:var(--dsh-frame-top-clearance,20px) 0 36px;font-size:13px;line-height:1.55;font-family:var(--fm-font-ui);
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.fm-root[data-accent="violet"]{--fm-accent:#6558d9;--fm-accent-soft:rgba(101,88,217,.11);--fm-accent-line:rgba(101,88,217,.42)}
.fm-root[data-accent="amber"]{--fm-accent:#c07a12;--fm-accent-soft:rgba(192,122,18,.12);--fm-accent-line:rgba(192,122,18,.42)}
/* 图谱配色：参考 tercet-dsh 的克制状态色（蓝/紫/绿/玫红/灰），浅色用实色，深色用柔和亮色。 */
.fm-root{--fm-g-node:#4f6df5;--fm-g-neutral:#94a3b8;--fm-graph-arrow:#94a3b8;--fm-graph-reference:#4f6df5;--fm-graph-bg:#f8f9fc;--fm-graph-star:rgba(79,109,245,.26);--fm-graph-grid:rgba(100,116,139,.14)}
.fm-root[data-density="compact"]{font-size:12.5px}
.fm-root[data-density="compact"] .fm-card{padding:11px 13px;margin-bottom:9px}
.fm-root[data-density="compact"] .fm-hero{padding:12px 15px;margin-bottom:10px}
.fm-root[data-density="compact"] .fm-item{padding:7px 9px}
.fm-root[data-density="compact"] .fm-pre{padding:10px 11px;line-height:1.58}
.fm-wrap{max-width:1020px;margin:0 auto;padding:0 24px}
.fm-hero{position:relative;display:flex;align-items:center;gap:13px;padding:16px 18px;border-radius:18px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 48%,var(--dsw-alias-bg-layer-2,#f6f8fa));
  margin-bottom:14px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 12px 30px -24px rgba(0,0,0,.28);
  animation:fm-rise .26s var(--fm-ease) backwards}
.fm-hero-icon{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;
  color:var(--fm-accent);background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--fm-accent-line);box-shadow:0 2px 8px rgba(0,0,0,.04);
  transition:transform .22s var(--fm-ease),border-color .2s ease}
.fm-hero:hover .fm-hero-icon{transform:translateY(-1px)}
.fm-grow{flex:1;min-width:0}
.fm-hero-actions{display:flex;align-items:center;gap:6px;flex:none}
.fm-title{margin:0;font-size:17px;font-weight:650;letter-spacing:.2px;line-height:1.35}
.fm-sub{margin:2px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.5;word-break:break-word}
.fm-hero-meta{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;margin-top:7px;min-height:22px;min-width:0}
.fm-refresh-note{display:inline-flex;align-items:center;gap:4px;min-width:0;flex:0 1 auto;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-refresh-note .fm-icon{color:var(--fm-accent);flex:none}
.fm-refresh-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-chip-status{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;font-weight:600;white-space:nowrap}
.fm-orb{position:relative;width:8px;height:8px;flex:none;border-radius:50%;box-sizing:border-box;
  background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft)}
[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
[data-state="attention"] .fm-orb{background:var(--dsw-alias-label-primary,#1f2328);box-shadow:0 0 0 2px var(--dsw-alias-border-l2,rgba(0,0,0,.16))}
[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14)}
.fm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;box-sizing:border-box;
  padding:5px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12.5px;line-height:18px;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease),box-shadow .16s ease,opacity .16s ease}
.fm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.22));transform:translateY(-1px);box-shadow:0 2px 8px rgba(0,0,0,.07)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97);box-shadow:none}
.fm-btn:disabled{opacity:.58;cursor:default}
.fm-btn.fm-refresh{transform:none;transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.fm-btn.fm-refresh:hover:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:none;box-shadow:none}
.fm-btn.fm-refresh:hover:not(:disabled) .fm-icon-btn{transform:none}
.fm-btn.fm-refresh:disabled{opacity:1;cursor:progress}
.fm-btn-stack{display:inline-grid;align-items:center;justify-items:center;min-width:0}
.fm-btn-stack>span{grid-area:1/1;white-space:nowrap}
.fm-btn-stack>span.off{visibility:hidden}
.fm-btn.primary{border-color:transparent;background:var(--fm-accent);color:var(--dsw-alias-label-primary-foreground,#fff)}
.fm-btn.primary:hover:not(:disabled){background:var(--fm-accent);opacity:.9;border-color:transparent}
.fm-btn.ghost{border-color:transparent;background:transparent;min-height:26px;padding:2px 7px;font-size:12px;
  color:var(--dsw-alias-label-secondary,#57606a)}
.fm-btn.ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));
  color:var(--dsw-alias-label-primary,#1f2328);box-shadow:none}
.fm-btn.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-btn.done{background:var(--fm-accent-soft);color:var(--fm-accent);border-color:var(--fm-accent-line)}
.fm-btn.primary.done,.fm-btn.primary.done:hover:not(:disabled){background:var(--fm-accent-soft);color:var(--fm-accent);border-color:var(--fm-accent-line);opacity:1}
.fm-btn.subtle{background:transparent}
.fm-icon{display:inline-flex;align-items:center;justify-content:center;flex:none}
.fm-icon-btn{display:inline-flex;align-items:center;justify-content:center;transition:transform .28s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-spinning .fm-icon-btn{animation:fm-spin .8s linear infinite;transition:none}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:12px;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(0,0,0,.02)}
.fm-stat{border:0;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:0;
  padding:10px 14px;background:transparent;min-width:0;box-sizing:border-box;
  animation:fm-rise .24s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 35ms)}
.fm-stat:first-child{border-left:0}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px}
.fm-stat-top .fm-icon{opacity:.65}
.fm-stat .n{margin-top:3px;font-size:20px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:-.2px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12.5px;font-weight:600;padding-top:5px;letter-spacing:0}
.fm-health{display:flex;align-items:flex-start;gap:11px;margin-bottom:12px;padding:12px 14px;border-radius:14px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box}
.fm-health[data-tone="attention"]{border-color:var(--fm-accent-line)}
.fm-health-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-health[data-tone="ready"] .fm-health-icon{background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-health-body{min-width:0;flex:1}
.fm-health-title{font-size:13px;font-weight:650;line-height:1.45}
.fm-health-list{margin:5px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.65}
.fm-health-hint{margin-top:4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.55}
.fm-recipient{display:flex;align-items:center;gap:6px;margin-top:8px;padding:6px 9px;border-radius:9px;
  background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;line-height:1.45}
.fm-recipient .fm-icon{color:var(--fm-accent)}
.fm-health-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.fm-health-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
.fm-note{display:flex;align-items:center;gap:7px;margin-bottom:10px;padding:8px 11px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px}
.fm-tabs{position:relative;display:flex;gap:4px;margin:0 0 12px;padding:4px;border-radius:13px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-tab-ind{position:absolute;left:4px;top:4px;bottom:4px;width:var(--fm-tab-width,calc((100% - 20px) / 4));box-sizing:border-box;border-radius:9px;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 1px 4px rgba(0,0,0,.08);pointer-events:none;
  transform:translateX(calc(var(--fm-tab,0) * (100% + 3px)));transition:transform .32s cubic-bezier(.22,.86,.28,1.04),width .22s ease}
.fm-tab{position:relative;z-index:1;flex:1;min-width:0;min-height:31px;padding:6px 8px;border:0;border-radius:9px;background:transparent;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;
  transition:color .18s ease,transform .14s var(--fm-ease)}
.fm-tab .fm-icon{opacity:.7;transition:opacity .18s ease,color .18s ease}
.fm-tab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tab:active{transform:scale(.98)}
.fm-tab.on{color:var(--fm-accent);font-weight:650}
.fm-tab.on .fm-icon{opacity:1}
.fm-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.fm-layout.split{grid-template-columns:minmax(250px,.76fr) minmax(0,1.24fr)}
.fm-main{min-width:0}
.fm-side{min-width:0;position:sticky;top:56px;max-height:min(calc(72vh - 44px),700px);overflow:auto;box-sizing:border-box}
.fm-card{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;padding:14px 16px;
  margin-bottom:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  box-shadow:0 1px 2px rgba(0,0,0,.02);transition:border-color .18s ease,box-shadow .18s ease}
.fm-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.fm-card-title{display:flex;align-items:center;gap:7px;margin:0;font-size:13px;font-weight:650;min-width:0}
.fm-card-title .fm-icon{color:var(--fm-accent)}
.fm-card-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-detail-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-badge{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;box-sizing:border-box;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);
  font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-badge-state{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 11px}
.fm-recall-preview{margin:4px 0 16px;padding:12px;border-radius:12px;background:var(--fm-accent-soft)}
.fm-recall-controls{display:flex;flex-wrap:wrap;gap:8px}
.fm-recall-controls .fm-input{min-width:0;flex:1 1 200px}
.fm-recall-report{margin-top:12px;overflow-wrap:anywhere}
.fm-recall-result{padding:10px 0;border-top:1px solid var(--fm-accent-line);margin:8px 0}
.fm-recall-report summary{color:var(--fm-accent);cursor:pointer}
.fm-recall-report pre{white-space:pre-wrap;word-break:break-word;font:inherit}
.fm-search-mode .fm-select-trigger{width:100%;max-width:none;min-width:0}
.fm-search-mode .fm-select-menu{min-width:100%;width:100%;max-width:100%;box-sizing:border-box}
.fm-search-mode{position:relative;z-index:5;display:flex;gap:8px;align-items:center;margin:0 0 8px}
.fm-search-mode .fm-select-wrap{flex:1;min-width:0;max-width:100%}
.fm-search-note,.fm-search-source{display:block;font-size:11px;line-height:1.55;opacity:.78;overflow-wrap:anywhere}
.fm-search-note{margin-bottom:8px}
.fm-search-source{margin-top:4px;font-variant-numeric:tabular-nums}
.fm-filter{position:relative;flex:1 1 170px;min-width:120px}
.fm-filter>.fm-icon{position:absolute;left:9px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary,#8b949e);pointer-events:none}
.fm-filter .fm-input{padding-left:28px;padding-right:28px}
.fm-filter-clear{position:absolute;right:4px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;
  width:22px;height:22px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer}
.fm-filter-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-sel{flex:0 1 auto;max-width:100%}
.fm-input,.fm-select{height:31px;box-sizing:border-box;border-radius:9px;padding:0 9px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);
  font:inherit;font-size:12px;outline:none;transition:border-color .16s ease,box-shadow .16s ease}
.fm-input{width:100%}
.fm-select{max-width:190px;padding-right:6px;cursor:pointer}
.fm-input::placeholder{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-input:focus,.fm-select:focus{border-color:var(--fm-accent-line);box-shadow:0 0 0 2px var(--fm-accent-soft)}
.fm-chips{display:flex;gap:6px;overflow-x:auto;padding:1px 0 3px;margin-bottom:9px;scrollbar-width:none}
.fm-chips::-webkit-scrollbar{display:none}
.fm-chip{display:inline-flex;align-items:center;gap:5px;flex:none;height:26px;padding:0 9px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-chip:hover{color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}
.fm-chip:active{transform:scale(.97)}
.fm-chip.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-chip-n{font-variant-numeric:tabular-nums;opacity:.72}
.fm-meta{display:flex;flex-wrap:wrap;gap:6px 10px;margin-bottom:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-pre{margin:0;padding:13px 14px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);white-space:pre-wrap;word-break:break-word;
  font-family:var(--fm-font-code);font-size:12px;line-height:1.68;max-height:min(60vh,620px);overflow:auto}
.fm-list{display:flex;flex-direction:column;gap:4px}
.fm-outline-list{max-height:min(62vh,650px);overflow:auto;padding-right:3px;overscroll-behavior:contain}
.fm-item{position:relative;display:flex;flex-direction:column;gap:4px;width:100%;padding:9px 10px;box-sizing:border-box;
  border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;
  animation:fm-rise .22s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0) * 16ms);
  transition:background-color .16s ease,border-color .16s ease,transform .16s var(--fm-ease)}
.fm-item:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,#f6f8fa));transform:translateX(2px)}
.fm-item:active{transform:translateX(2px) scale(.995)}
.fm-item.on{background:var(--fm-accent-soft);border-color:var(--fm-accent-line)}
.fm-item.on::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:2px;background:var(--fm-accent)}
.fm-item-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.fm-item-main{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.fm-item-title{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-item-side{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-item-arrow{display:inline-flex;transition:transform .18s var(--fm-ease)}
.fm-item:hover .fm-item-arrow{transform:translateX(2px)}
.fm-excerpt{color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:16px}
.fm-group{padding:3px 0}
.fm-group+.fm-group{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));margin-top:4px;padding-top:7px}
.fm-group-head{display:flex;align-items:center;gap:7px;width:100%;padding:5px 6px;border:0;border-radius:8px;background:transparent;
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-align:left;
  transition:background-color .16s ease,color .16s ease}
.fm-group-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-group-head .fm-icon:first-child{color:var(--fm-accent)}
.fm-group-name{flex:1;min-width:0}
.fm-group-chevron{display:inline-flex;transition:transform .28s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-group.collapsed .fm-group-chevron{transform:rotate(-90deg)}
.fm-group-body{display:grid;grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;transition:grid-template-rows .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),opacity .22s ease,visibility 0s linear 0s}
.fm-group-body[data-open="false"]{grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;pointer-events:none;overflow:hidden;transition:grid-template-rows .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),opacity .22s ease,visibility 0s linear .34s}
.fm-group-body-inner{min-height:0;overflow:hidden}
.fm-group-items{display:flex;flex-direction:column;gap:3px;padding-top:2px}
.fm-cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px}
.fm-cat{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border-radius:12px;box-sizing:border-box;text-align:left;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  color:inherit;font:inherit;cursor:pointer;
  transition:border-color .18s ease,transform .16s var(--fm-ease),box-shadow .18s ease,background-color .18s ease}
.fm-cat:hover{border-color:var(--fm-accent-line);transform:translateY(-2px);box-shadow:0 6px 16px -12px rgba(0,0,0,.35);background:var(--fm-accent-soft)}
.fm-cat:active{transform:translateY(0) scale(.99)}
.fm-cat-icon{width:30px;height:30px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-cat-body{min-width:0;flex:1}
.fm-cat-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-cat-name{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-cat-count{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;font-variant-numeric:tabular-nums}
.fm-cat-titles{margin-top:2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.fm-project .fm-item-main{gap:8px;min-width:0}
.fm-project .fm-item-title{flex:1;font-weight:650}
.fm-project .fm-item-side{gap:4px}
.fm-project-path{padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-family:var(--fm-font-code);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-project-meta{display:flex;flex-wrap:wrap;gap:2px 8px;padding-left:16px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-project-meta>span{position:relative}
.fm-project-meta>span+span::before{content:'·';position:absolute;left:-5px;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.6}
.fm-project-issue{color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.fm-project-open{color:var(--fm-accent);font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:2px}
.fm-prefs-scope{margin-top:5px;display:flex;flex-wrap:wrap;gap:3px 5px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.45}
.fm-prefs-path{font-family:var(--fm-font-code);overflow-wrap:anywhere}
.fm-scene-desc{margin-top:6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-set-warn{color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-set-row.fm-set-row-col{flex-direction:column;align-items:stretch;gap:8px}
.fm-set-row.fm-set-row-col>.fm-seg{align-self:flex-start;max-width:100%}
.fm-set-row.fm-set-row-col.fm-set-field-row{gap:7px}
.fm-set-row.fm-set-row-col.fm-set-field-row>.fm-set-info{flex:none;width:100%;min-width:0}
.fm-set-row.fm-set-row-col.fm-set-field-row>.fm-input{display:block;width:100%;min-width:0;max-width:none;flex:none}
.fm-textarea{width:100%;min-height:56px;box-sizing:border-box;resize:vertical;font:inherit;font-size:12px;line-height:1.5}
.fm-scene-custom-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
.fm-rule-group{padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-rule-group:first-of-type{border-top:0;padding-top:2px}
.fm-rule-head{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.fm-rule-scope{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-rule-state{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:5px;padding:0 5px;line-height:16px}
.fm-rule-state.off{opacity:.72}
.fm-rule-path{font-family:var(--fm-font-code);font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-rule-body{margin-top:5px}
.fm-rule-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-rule-details{margin-top:5px}
.fm-rule-details>summary{cursor:pointer;font-size:11.5px;color:var(--fm-accent);font-weight:600;width:max-content}
.fm-rule-pre{margin:6px 0 0;padding:8px 9px;max-height:180px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-l2,transparent);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:var(--fm-font-code);font-size:11px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-empty{display:flex;flex-direction:column;align-items:center;gap:7px;padding:30px 16px;text-align:center;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-empty-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;margin-bottom:2px;
  background:var(--fm-accent-soft);border:1px solid var(--fm-accent-line);color:var(--fm-accent)}
.fm-empty-title{font-size:13px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-empty-hint{max-width:440px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-empty .fm-btn{margin-top:6px}
.fm-empty-guide{display:flex;flex-direction:column;align-items:center;gap:5px;padding:0 16px 16px;text-align:center}
.fm-empty-guide-hint{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-error{display:flex;align-items:center;justify-content:space-between;gap:10px;
  border-color:var(--dsw-alias-state-error-primary,#cf222e);color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-error-text{display:inline-flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere}
.fm-detail-actions{display:flex;align-items:center;gap:4px;flex:none}
.fm-detail-back{display:none}
.fm-skeleton{display:block;width:100%;height:12px;border-radius:6px;
  background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#f6f8fa) 25%,var(--dsw-alias-bg-layer-1,#fff) 37%,var(--dsw-alias-bg-layer-2,#f6f8fa) 63%);
  background-size:400% 100%;animation:fm-shimmer 1.3s ease infinite}
.fm-skeleton.block{height:76px;border-radius:12px;margin-bottom:12px}
.fm-skel-lines{display:flex;flex-direction:column;gap:8px}
.fm-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 12px;padding:8px 0 0;text-align:center;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-foot-hint{min-width:0}
.fm-foot-top{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;font-weight:550;cursor:pointer;
  transition:background-color .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-foot-top:hover{background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-foot-top:active{transform:translateY(1px)}
.fm-foot-top:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-root[data-motion-buttons="off"] .fm-foot-top{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-foot-top:active{transform:none!important}
.fm-toast{position:fixed;left:50%;bottom:28px;z-index:30;transform:translateX(-50%);display:inline-flex;align-items:center;gap:7px;
  max-width:min(86vw,520px);padding:7px 14px;border-radius:999px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);
  animation:fm-pop .2s var(--fm-ease) backwards}
.fm-toast .fm-icon{color:var(--fm-accent)}
.fm-toast.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-toast.bad .fm-icon{color:currentColor}
.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .24s var(--fm-ease) backwards}
.fm-detail.fm-anim{animation:fm-pop .22s var(--fm-ease) backwards}
.fm-settings .fm-card-head{margin-bottom:4px}
.fm-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-set-row:first-of-type{border-top:0}
.fm-set-info{min-width:0;flex:1}
.fm-set-label{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-set-hint{margin-top:1px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-set-group{margin:8px 0 0;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-set-group-hint{margin:2px 0 2px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;line-height:1.5}
.fm-seg{display:inline-flex;flex:none;padding:3px;gap:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-sizing:border-box}
.fm-seg button{min-height:25px;padding:3px 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-seg button:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-seg button:active{transform:scale(.97)}
.fm-seg button.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.fm-switch{position:relative;flex:none;width:38px;height:22px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);cursor:pointer;transition:background-color .18s ease,border-color .18s ease}
.fm-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;
  background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  box-shadow:0 1px 2px rgba(0,0,0,.12);transition:transform .2s var(--fm-ease),background-color .18s ease}
.fm-switch[aria-checked="true"]{background:var(--fm-accent);border-color:var(--fm-accent)}
.fm-switch[aria-checked="true"]::after{transform:translateX(16px);border-color:transparent}
.fm-switch:disabled{opacity:.45;cursor:not-allowed}
.fm-switch:disabled::after{opacity:.8}
.fm-budget{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px}
.fm-num{width:84px;text-align:right;font-variant-numeric:tabular-nums}
.fm-budget-unit{color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-preset-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}
.fm-preset{height:24px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;cursor:pointer;
  font-variant-numeric:tabular-nums;transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-preset:hover:not(:disabled){color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--fm-accent-line)}
.fm-preset.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:600}
.fm-preset:disabled,.fm-num:disabled{opacity:.55;cursor:not-allowed}
.fm-set-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:2px 0 6px}
.fm-setting-msg{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.5;margin-top:4px}
.fm-setting-msg.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
/* 全局设置：更新与公告栏 */
.fm-update-version{font-variant-numeric:tabular-nums}
.fm-update-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0 12px}
.fm-update-state.ok,.fm-update-install-state.ok{color:var(--fm-accent)}
.fm-update-state.bad,.fm-update-install-state.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-update-install-state.warn{color:var(--dsw-alias-state-warning-primary,#9a6700)}
.fm-update-command{margin:0;padding:8px 10px;overflow-x:auto;border:1px solid var(--dsw-alias-border-secondary,rgba(0,0,0,.12));border-radius:8px;background:var(--dsw-alias-bg-secondary,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;line-height:1.55;white-space:pre;user-select:text}
.fm-update-command-wrap{display:flex;align-items:flex-start;gap:6px;margin-top:6px;max-width:100%}
.fm-update-command-wrap .fm-update-command{flex:1 1 auto;min-width:0}
.fm-update-command-copy{flex:none;min-height:28px;padding:0 8px;font-size:11.5px;gap:4px}
.fm-update-progress{position:relative;width:min(100%,320px);height:5px;margin-top:7px;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-update-progress-bar{display:block;height:100%;min-width:8px;border-radius:inherit;background:linear-gradient(90deg,color-mix(in srgb,var(--fm-accent) 82%,#fff),var(--fm-accent));transition:width .28s var(--fm-ease,ease)}
.fm-update-progress.is-indeterminate .fm-update-progress-bar{width:38%;animation:fm-update-progress-slide 1.15s ease-in-out infinite}
.fm-update-progress-detail{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8b949e)}
@keyframes fm-update-progress-slide{0%{transform:translateX(-110%)}100%{transform:translateX(280%)}}
.fm-update-refresh-now{min-height:28px;padding:0 10px;font-size:12px;gap:4px}
.fm-update-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;flex:none}
.fm-update-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
.fm-update-last{font-variant-numeric:tabular-nums}
.fm-update-auto-row{padding:10px 0 12px}
.fm-update-auto-row .fm-select-wrap{flex:none}
.fm-update-auto-row .fm-select{min-width:168px;max-width:190px}
.fm-update-link{text-decoration:none}
.fm-announce-collapse{display:grid;grid-template-rows:minmax(0,1fr);opacity:1;transition:grid-template-rows .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),opacity .22s ease}
.fm-announce-collapse[data-open="false"]{grid-template-rows:minmax(0,0fr);opacity:0;pointer-events:none;overflow:hidden}
.fm-announce-collapse-inner{min-height:0;overflow:hidden}
.fm-announce-list{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-announce-collapse[data-open="false"] .fm-announce-list{visibility:hidden;transition:visibility 0s linear .34s}
.fm-announce-collapse[data-open="true"] .fm-announce-list{visibility:visible;transition:visibility 0s linear 0s}
.fm-announce-item{padding:10px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));animation:fm-rise .22s var(--fm-ease) backwards}
.fm-announce-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.fm-announce-title{font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}
.fm-announce-meta{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:10.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-announce-body{margin-top:4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.fm-announce-para{margin:0}
.fm-announce-para+.fm-announce-para,.fm-announce-para+.fm-announce-points,.fm-announce-points+.fm-announce-para,.fm-announce-points+.fm-announce-points{margin-top:5px}
.fm-announce-points{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.fm-announce-points>li{position:relative;padding-left:11px}
.fm-announce-points>li::before{content:"";position:absolute;left:1px;top:.66em;width:4px;height:4px;border-radius:50%;background:var(--fm-accent);opacity:.72}
.fm-announce-lead{color:var(--dsw-alias-label-primary,#1f2328);font-weight:650}
.fm-updates .fm-announce-item[data-current="true"]{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent-soft) 42%,var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-announce-count{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums}
.fm-announce-empty{padding:6px 0;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px}
.fm-announce-empty.bad{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-habit-line{display:flex;align-items:center;gap:7px;margin-top:8px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));
  color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.5}
.fm-habit-line .fm-icon{color:var(--fm-accent);flex:none}
.fm-swatches{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
.fm-swatch{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:9px;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:var(--dsw-alias-bg-layer-1,#fff);
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;
  transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-swatch:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-swatch.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-swatch-dot{width:10px;height:10px;border-radius:50%;background:var(--sw,var(--dsw-alias-state-business-primary,#4f6bed));box-shadow:0 0 0 1px rgba(0,0,0,.08) inset}
.fm-swatch[data-swatch="violet"] .fm-swatch-dot{--sw:#6558d9}
.fm-swatch[data-swatch="amber"] .fm-swatch-dot{--sw:#c07a12}
.fm-status-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.fm-status-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-size:12px}
.fm-status-value{display:inline-flex;align-items:center;gap:5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-status-value .fm-icon{color:var(--fm-accent)}
.fm-status-value.off{color:var(--dsw-alias-label-tertiary,#8b949e);font-weight:500}
.fm-status-value.off .fm-icon{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-path-box{display:flex;align-items:center;gap:8px;margin-top:7px;padding:7px 9px;border-radius:9px;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-path-text{min-width:0;flex:1;font-family:var(--fm-font-code);font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.fm-settings-foot{display:flex;justify-content:flex-end;padding:2px 0 6px}
.fm-btn:focus-visible,.fm-tab:focus-visible,.fm-item:focus-visible,.fm-chip:focus-visible,.fm-cat:focus-visible,
.fm-group-head:focus-visible,.fm-seg button:focus-visible,.fm-switch:focus-visible,.fm-swatch:focus-visible{
  outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border-radius:8px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;
  transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s var(--fm-ease)}
.fm-hbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.16));transform:translateY(-1px)}
.fm-hbtn:active{transform:scale(.97)}
.fm-hbtn:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-hbtn-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn-wrap{position:relative;display:inline-flex;align-items:center}
.fm-project-off{border-color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-badge-off{border-color:var(--dsw-alias-state-error-primary,#b42318);color:var(--dsw-alias-state-error-primary,#b42318)}
.fm-onboard{position:absolute;top:calc(100% + 8px);right:0;z-index:1200;width:min(292px,calc(100vw - 24px));padding:12px 13px;border-radius:12px;
  background:var(--dsw-alias-bg-layer-2,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));
  box-shadow:0 10px 28px rgba(0,0,0,.16);text-align:left;white-space:normal;color:var(--dsw-alias-label-primary,#1f2328);
  animation:fm-pop .18s ease}
.fm-onboard-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.fm-onboard-title{flex:1;min-width:0;font-size:13px;font-weight:650;line-height:1.4}
.fm-onboard-close{display:inline-grid;place-items:center;width:23px;height:23px;flex:none;margin:-2px -3px 0 0;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;transition:background-color .16s ease,color .16s ease,transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-onboard-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2328);transform:scale(1.06)}
.fm-onboard-close:active{transform:scale(.92)}
.fm-onboard-close:focus-visible{outline:2px solid var(--fm-hbtn-accent,var(--fm-accent));outline-offset:1px}
.fm-onboard-text{margin-top:5px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-onboard-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:10px}
.fm-onboard-actions .fm-btn{min-height:28px;padding:0 10px;font-size:12px}
@keyframes fm-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes fm-pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}
@keyframes fm-spin{to{transform:rotate(360deg)}}
@keyframes fm-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
.fm-root[data-motion="reduced"] *,.fm-root[data-motion="reduced"] *::before,.fm-root[data-motion="reduced"] *::after{animation:none!important;transition:none!important}
.fm-root[data-motion-cards="off"] .fm-anim,.fm-root[data-motion-cards="off"] .fm-hero,.fm-root[data-motion-cards="off"] .fm-stat{animation:none!important}
.fm-root[data-motion-tabs="off"] .fm-tab-ind{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn,.fm-root[data-motion-buttons="off"] .fm-tab,.fm-root[data-motion-buttons="off"] .fm-item,
.fm-root[data-motion-buttons="off"] .fm-chip,.fm-root[data-motion-buttons="off"] .fm-cat,.fm-root[data-motion-buttons="off"] .fm-seg button,
.fm-root[data-motion-buttons="off"] .fm-switch,.fm-root[data-motion-buttons="off"] .fm-switch::after,.fm-root[data-motion-buttons="off"] .fm-swatch,
.fm-root[data-motion-buttons="off"] .fm-icon-btn,.fm-root[data-motion-buttons="off"] .fm-item-arrow,.fm-root[data-motion-buttons="off"] .fm-group-chevron{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-btn:hover:not(:disabled),.fm-root[data-motion-buttons="off"] .fm-item:hover,
.fm-root[data-motion-buttons="off"] .fm-cat:hover,.fm-root[data-motion-buttons="off"] .fm-btn:active:not(:disabled){transform:none!important}
.fm-root[data-motion-loading="off"] .fm-spinning .fm-icon-btn,.fm-root[data-motion-loading="off"] .fm-skeleton{animation:none!important}
.fm-root[data-motion-toast="off"] .fm-toast{animation:none!important}
@media (prefers-reduced-motion:reduce){.fm-root *,.fm-hbtn,.fm-hbtn *{animation:none!important;transition:none!important}}
@container fm (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:0}
  .fm-stat:nth-child(n+3){border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-layout.split{grid-template-columns:minmax(0,1fr)}
  .fm-side{position:static;max-height:none}
  .fm-layout.split.has-detail .fm-main{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;justify-content:flex-end;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-update-row{flex-direction:column;align-items:flex-start}
  .fm-update-actions{justify-content:flex-start}
  .fm-seg,.fm-swatches{align-self:stretch}
  .fm-seg{width:100%}
  .fm-seg button{flex:1}
  .fm-swatches{justify-content:flex-start}
  .fm-status-grid{grid-template-columns:minmax(0,1fr)}
  .fm-budget{justify-content:flex-start;align-self:stretch}
  .fm-num{flex:1;min-width:0;width:auto}
  .fm-set-actions{justify-content:flex-start}
}
@container fm (max-width:420px){
  .fm-wrap{padding:0 12px}
  .fm-stat{padding:9px 11px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11.5px;padding-top:4px}
  .fm-hero-icon{width:36px;height:36px;border-radius:11px}
  .fm-title{font-size:16px}
  .fm-sub{font-size:11.5px}
  .fm-card{padding:12px 12px}
  .fm-tab{font-size:12px;padding:6px 4px;gap:4px}
  .fm-cat-grid{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:13px 14px;gap:6px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-detail-back{display:inline-flex}
}
/* 求 Star 卡片：轻量暖色渐变，不抢主设置区层级 */
.fm-star-card{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:13px 14px;border-color:rgba(230,161,92,.2);background:linear-gradient(135deg,rgba(230,161,92,.075),var(--dsw-alias-bg-layer-1,#fff) 54%,rgba(178,134,255,.045))}
.fm-star-main{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 190px}
.fm-star-icon{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(230,161,92,.13);color:#e6a15c;flex:none}
.fm-star-copy{min-width:0}
.fm-star-title{font-size:12.5px;font-weight:650;line-height:1.4;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}
.fm-star-desc{margin-top:3px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-star-btn{flex:none;min-height:28px;padding:0 11px;font-size:12px;text-decoration:none;white-space:nowrap}
@media (max-width:520px){
  .fm-star-card{padding:12px 12px}
  .fm-star-btn{width:100%}
}
/* 赞赏支持：默认折叠的一行，展开后是低饱和暖色卡片，不打扰主设置区 */
.fm-support{margin:2px 2px 6px}
.fm-support-summary{display:flex;align-items:center;justify-content:center;gap:6px;width:max-content;max-width:100%;margin:0 auto;padding:8px 12px;border-radius:999px;cursor:pointer;list-style:none;user-select:none;font-size:12px;line-height:1;color:var(--dsw-alias-label-tertiary,#8b949e);opacity:.82;transition:opacity .16s ease,color .16s ease,background .16s ease}
.fm-support-summary::-webkit-details-marker{display:none}
.fm-support-summary:hover{opacity:1;color:var(--dsw-alias-label-secondary,#c9d1d9);background:rgba(230,161,92,.07)}
.fm-support-summary:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#5aa7ff);outline-offset:2px}
.fm-support-heart{display:inline-flex;color:#e6a15c}
.fm-support-arrow{display:inline-flex;opacity:.65;transition:transform .18s ease}
.fm-support[open] .fm-support-arrow{transform:rotate(90deg)}
.fm-support[open] .fm-support-panel{animation:fm-rise .22s cubic-bezier(.2,.7,.2,1)}
.fm-support-panel{position:relative;display:flex;align-items:center;gap:16px;margin-top:8px;padding:14px 16px;border-radius:14px;border:1px solid rgba(230,161,92,.24);background:linear-gradient(135deg,rgba(230,161,92,.09),rgba(178,134,255,.055) 56%,rgba(86,190,255,.05));box-shadow:inset 0 1px 0 rgba(255,255,255,.04);overflow:hidden}
.fm-support-glow{position:absolute;right:-52px;top:-78px;width:170px;height:170px;border-radius:50%;background:radial-gradient(circle,rgba(230,161,92,.2),rgba(230,161,92,0) 70%);pointer-events:none}
.fm-support-text{position:relative;flex:1;min-width:0}
.fm-support-title{font-size:13px;font-weight:600;letter-spacing:.01em;color:var(--dsw-alias-label-primary,#e6edf3)}
.fm-support-desc{margin-top:5px;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-support-qrs{position:relative;flex:0 0 auto;display:flex;align-items:flex-start;gap:10px}
.fm-support-qr-box{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 6px 5px;border-radius:12px;background:#fff;box-shadow:0 8px 22px rgba(0,0,0,.22)}
.fm-support-qr{display:block;width:112px;height:112px;object-fit:contain;border-radius:6px;background:#fff}
.fm-support-qr-empty{display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box;border:1px dashed #c8ced8;color:#6b7280;font-size:11px;text-align:center;line-height:1.5}
.fm-support-qr-cap{display:flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.1;font-weight:500;color:#4b5563;letter-spacing:.04em}
.fm-support-qr-dot{display:inline-block;width:6px;height:6px;border-radius:50%}
.fm-support-qr-dot-wechat{background:#07c160}
.fm-support-qr-dot-alipay{background:#1677ff}
@media (max-width:520px){
  .fm-support-panel{flex-direction:column;align-items:stretch}
  .fm-support-qrs{align-self:center}
}
/* 右上角元记忆菜单与状态圆点 */
.fm-hbtn{gap:6px;padding:0 8px 0 9px}
.fm-hbtn-chevron{display:inline-flex;opacity:.6;transition:transform .18s cubic-bezier(.2,.8,.2,1)}
.fm-hbtn[aria-expanded="true"] .fm-hbtn-chevron{transform:rotate(180deg);opacity:.9}
.fm-hbtn-dot{transition:background-color .18s ease,box-shadow .18s ease,border-color .18s ease}
.fm-hbtn-dot[data-state="empty"],.fm-hbtn-dot[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hbtn-dot[data-state="ready"]{background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn-dot[data-state="writing"]{width:7px;height:7px;background:transparent;border:1.5px solid rgba(217,119,6,.24);border-top-color:#d97706;animation:fm-spin .72s linear infinite}
.fm-hbtn-dot[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px rgba(79,107,237,.16)}
.fm-hbtn-dot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 3px rgba(207,34,46,.12)}
.fm-hmenu{position:fixed;z-index:1200;box-sizing:border-box;width:262px;padding:6px;border-radius:14px;
  background:var(--dsw-alias-bg-layer-2,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  box-shadow:0 14px 38px rgba(0,0,0,.16),0 2px 8px rgba(0,0,0,.06);text-align:left;white-space:normal;
  color:var(--dsw-alias-label-primary,#1f2328);transform-origin:top right;opacity:0;transform:translateY(-6px) scale(.965);
  transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1);pointer-events:none}
.fm-hmenu[data-open="true"]{opacity:1;transform:translateY(0) scale(1);pointer-events:auto}
.fm-hmenu[data-open="closing"]{opacity:0;transform:translateY(-4px) scale(.975);transition-duration:.12s;pointer-events:none}
.fm-hmenu-status{display:flex;align-items:flex-start;gap:8px;padding:8px 9px 7px;font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hmenu-status-dot{width:7px;height:7px;flex:none;margin-top:4px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hmenu-status-dot[data-state="empty"],.fm-hmenu-status-dot[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hmenu-status-dot[data-state="writing"]{background:#d97706;box-shadow:0 0 0 3px rgba(217,119,6,.14)}
.fm-hmenu-status-dot[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hmenu-status-dot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-hmenu-status-text{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fm-hmenu-sep{height:1px;margin:3px 5px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-hmenu-item{display:flex;align-items:center;gap:9px;width:100%;min-height:34px;padding:7px 9px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12.5px;line-height:1.35;text-align:left;cursor:pointer;transition:background-color .14s ease,color .14s ease,transform .12s var(--fm-ease)}
.fm-hmenu-item:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.fm-hmenu-item:active:not(:disabled){transform:scale(.985)}
.fm-hmenu-item:disabled{opacity:.45;cursor:not-allowed}
.fm-hmenu-item .fm-icon{flex:none;opacity:.78}
.fm-hmenu-item-label{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-hmenu-item-sub{display:block;margin-top:1px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:normal;line-height:1.35}
.fm-hmenu-tidy{margin:4px 4px 3px;padding:8px 9px;border-radius:10px;background:rgba(217,119,6,.06);border:1px solid rgba(217,119,6,.16)}
.fm-hmenu-tidy-row{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hmenu-tidy-row .fm-icon{color:#b45309;flex:none}
.fm-hmenu-tidy-btn{margin-top:6px;width:100%;justify-content:center;min-height:28px;padding:0 9px;font-size:11.5px}
.fm-hmenu-form{display:flex;gap:6px;padding:4px 4px 2px}
.fm-hmenu-input{min-width:0;flex:1;height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12px;outline:none}
.fm-hmenu-input:focus{border-color:var(--fm-accent,#4f6bed);box-shadow:0 0 0 2px rgba(79,107,237,.12)}
.fm-hmenu-submit{height:30px;padding:0 9px;border:0;border-radius:8px;background:var(--fm-accent,#4f6bed);color:#fff;font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.fm-hmenu-submit:hover{filter:brightness(1.05)}
.fm-hmenu-copied{padding:5px 9px 6px;font-size:11px;color:var(--dsw-alias-state-business-primary,#4f6bed)}
.fm-hbtn:focus-visible,.fm-hmenu-item:focus-visible,.fm-hmenu-submit:focus-visible{outline:2px solid var(--fm-accent,#4f6bed);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.fm-hmenu,.fm-hbtn-chevron{transition:none!important}.fm-hmenu{transform:none!important}}
/* === 1.2.1 外观与动效升级：原风格精修、状态按钮、Q 弹提示 === */
.fm-root{--fm-spring:cubic-bezier(.2,1.16,.3,1)}
.fm-root ::-webkit-scrollbar{width:8px;height:8px}
.fm-root ::-webkit-scrollbar-thumb{border-radius:999px;border:2px solid transparent;background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 28%,transparent);background-clip:padding-box}
.fm-root ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 46%,transparent);background-clip:padding-box}
.fm-wrap{max-width:1060px;padding:0 26px}
.fm-hero{padding:19px 20px;border-radius:20px;gap:14px;overflow:visible;isolation:isolate;margin-bottom:14px;
  background:radial-gradient(120% 160% at 100% 0%,var(--fm-accent-soft),transparent 46%),linear-gradient(135deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f6f8fa) 88%);
  border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 1px 2px rgba(0,0,0,.025),0 22px 48px -36px rgba(0,0,0,.46)}
.fm-hero::before{content:'';position:absolute;inset:0 0 auto 0;height:2px;pointer-events:none;
  background:linear-gradient(90deg,transparent,var(--fm-accent) 22%,transparent 72%);opacity:.58}
.fm-hero::after{display:none}
.fm-hero-icon{width:46px;height:46px;border-radius:14px;background:linear-gradient(145deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 78%);
  box-shadow:0 8px 20px -12px var(--fm-accent),inset 0 1px 0 rgba(255,255,255,.2);
  transition:transform .26s var(--fm-spring),border-color .2s ease}
.fm-hero:hover .fm-hero-icon{transform:translateY(-2px) rotate(-2deg)}
.fm-title{font-size:19px;font-weight:700;letter-spacing:.15px}
.fm-sub{margin-top:3px;font-size:12.5px;max-width:68ch}
.fm-hero-meta{gap:6px 8px;flex-wrap:wrap}
.fm-chip-status{height:24px;padding:0 9px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 86%,transparent);box-shadow:0 1px 2px rgba(0,0,0,.03)}
.fm-chip-tone{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px 0 9px;border-radius:999px;white-space:nowrap;
  border:1px solid rgba(217,154,43,.26);background:rgba(217,154,43,.09);color:var(--dsw-alias-label-primary,#1f2328);font-size:11px;font-weight:600}
.fm-chip-tone>.fm-icon{color:#b7791f;flex:none}
.fm-chip-tone-n{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;border-radius:999px;
  background:rgba(217,154,43,.16);font-size:10.5px;font-variant-numeric:tabular-nums}
.fm-path-chip{display:inline-flex;align-items:center;gap:5px;max-width:min(46ch,52vw);height:24px;padding:0 9px;border-radius:8px;min-width:0;box-sizing:border-box;appearance:none;font:inherit;text-align:left;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 72%,transparent);
  color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;
  transition:border-color .18s ease,background-color .18s ease,color .18s ease,transform .2s var(--fm-spring),box-shadow .18s ease}
.fm-path-chip:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-path-chip:active{transform:scale(.985)}
.fm-path-chip:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-path-chip[data-copied="true"],.fm-path-chip[data-copied="true"]:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-path-chip[data-copied="true"] .fm-icon{opacity:1}
.fm-root[data-motion-buttons="off"] .fm-path-chip{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-path-chip:active{transform:none!important}
.fm-path-chip .fm-icon{flex:none;opacity:.8}
.fm-path-chip-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--fm-font-code)}
.fm-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px;overflow:visible;border:0;border-radius:0;background:transparent;box-shadow:none}
.fm-stat{display:flex;align-items:center;gap:11px;min-width:0;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;cursor:default;
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f6f8fa));
  box-shadow:0 1px 2px rgba(0,0,0,.02),0 12px 28px -26px rgba(0,0,0,.36);
  transition:transform .22s var(--fm-spring),border-color .2s ease,box-shadow .22s ease}
.fm-stat:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--fm-accent) 28%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 2px 4px rgba(0,0,0,.025),0 18px 34px -26px rgba(0,0,0,.4)}
.fm-stat-icon{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;background:var(--fm-accent-soft);color:var(--fm-accent);
  border:1px solid color-mix(in srgb,var(--fm-accent) 16%,transparent)}
.fm-stat[data-tone="ready"] .fm-stat-icon{background:rgba(48,164,108,.12);color:#2c9a68;border-color:rgba(48,164,108,.16)}
.fm-stat[data-tone="attention"] .fm-stat-icon{background:rgba(217,154,43,.13);color:#b7791f;border-color:rgba(217,154,43,.2)}
.fm-stat[data-tone="muted"] .fm-stat-icon{background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 11%,transparent);color:var(--dsw-alias-label-secondary,#57606a);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-stat-body{display:flex;flex-direction:column;min-width:0;flex:1;gap:2px}
.fm-stat-top{display:flex;align-items:center;justify-content:space-between;gap:4px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;font-weight:600;letter-spacing:.02em;line-height:1.4}
.fm-stat .n{font-size:21px;line-height:1.18;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-stat .n.small{font-size:12px;font-weight:600}
.fm-card{padding:16px 17px;margin-bottom:12px;border-radius:16px;background:var(--dsw-alias-bg-layer-1,#fff);
  border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-shadow:0 1px 2px rgba(0,0,0,.02),0 14px 34px -30px rgba(0,0,0,.36);
  transition:border-color .2s ease,box-shadow .22s ease}
.fm-card:hover{border-color:color-mix(in srgb,var(--fm-accent) 17%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 1px 2px rgba(0,0,0,.025),0 18px 38px -30px rgba(0,0,0,.4)}
.fm-card-head{align-items:flex-start;gap:10px;margin-bottom:10px}
.fm-card-title{font-size:13.5px;gap:8px;font-weight:700;letter-spacing:.01em}
.fm-card-title .fm-icon{width:26px;height:26px;padding:6px;box-sizing:border-box;border-radius:8px;background:var(--fm-accent-soft);color:var(--fm-accent);flex:none}
.fm-card-sub{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-card-head>.fm-badge,.fm-card-head>.fm-btn{flex:none;margin-top:1px}
.fm-tabs{gap:3px;padding:4px;margin-bottom:13px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 90%,var(--dsw-alias-bg-base,#fff));box-shadow:inset 0 1px 2px rgba(0,0,0,.035)}
.fm-tab-ind{top:4px;bottom:4px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  box-shadow:0 2px 8px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04);transition:transform .36s var(--fm-spring)}
.fm-tab{min-height:34px;padding:6px 10px;font-size:12.5px;font-weight:550;gap:6px;border-radius:10px}
.fm-tab.on{font-weight:650}
.fm-projects-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:2px 3px 2px 1px;max-height:min(70vh,720px);overflow:auto}
.fm-projects-grid>.fm-project{display:flex;flex-direction:column;align-items:stretch;gap:4px;width:100%;padding:12px 13px 11px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,var(--dsw-alias-bg-layer-1,#fff)));
  box-shadow:0 1px 2px rgba(0,0,0,.015);animation:fm-rise .3s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*16ms);
  transition:transform .22s var(--fm-spring),border-color .18s ease,box-shadow .22s ease,background-color .18s ease}
.fm-projects-grid>.fm-project:hover{transform:translateY(-2px);border-color:var(--fm-accent-line);box-shadow:0 12px 26px -20px rgba(0,0,0,.48);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-projects-grid>.fm-project:active{transform:translateY(0) scale(.994)}
.fm-projects-grid>.fm-project[data-state="attention"]{border-color:rgba(217,154,43,.32);background:linear-gradient(155deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 52%)}
.fm-projects-grid>.fm-project .fm-item-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%}
.fm-projects-grid>.fm-project .fm-item-main{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;flex:1}
.fm-projects-grid>.fm-project .fm-item-title{font-size:13px;font-weight:650;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
.fm-projects-grid>.fm-project .fm-item-side{display:inline-flex;align-items:center;gap:4px;flex:none;margin-top:1px}
.fm-projects-grid>.fm-project .fm-project-open{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-projects-grid>.fm-project .fm-item-arrow{opacity:.5;transition:transform .22s var(--fm-spring),opacity .18s ease}
.fm-projects-grid>.fm-project:hover .fm-item-arrow{transform:translateX(2px);opacity:1}
.fm-projects-grid>.fm-project .fm-project-path{display:block;padding:0 0 0 15px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-projects-grid>.fm-project .fm-project-meta{display:flex;flex-wrap:wrap;gap:3px 8px;padding:2px 0 0 15px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-projects-grid>.fm-project .fm-project-issue{padding:1px 5px;border-radius:5px;background:rgba(217,154,43,.12);color:var(--dsw-alias-label-primary,#1f2328);font-weight:550}
.fm-projects-grid>.fm-project[data-state="ready"] .fm-orb{background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-projects-grid>.fm-project[data-state="attention"] .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18);border:0}
.fm-projects-grid>.fm-project[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project[data-state="disabled"] .fm-orb,.fm-projects-grid>.fm-project[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14);border:0}
.fm-chip-status .fm-orb{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-root[data-state="attention"] .fm-chip-status .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18)}
.fm-root[data-state="empty"] .fm-chip-status .fm-orb,.fm-root[data-state="disabled"] .fm-chip-status .fm-orb{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root[data-state="missing"] .fm-chip-status .fm-orb{background:transparent;box-shadow:none;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root[data-state="error"] .fm-chip-status .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14)}
.fm-settings{display:flex;flex-direction:column}
.fm-settings-grid{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:14px;align-items:start;margin-bottom:12px}
.fm-settings-col{min-width:0;display:flex;flex-direction:column;gap:12px}
.fm-settings-col>.fm-card{margin-bottom:0}
/* 项目设置：双栏瀑布流由脚本按实测卡片高度放入当前更短的一栏 */
.fm-settings-masonry{display:flex;align-items:flex-start;gap:14px;margin-bottom:12px}
.fm-settings-masonry[data-probe="true"]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;height:0;min-height:0;overflow:hidden;visibility:hidden;margin:0;padding:0;pointer-events:none}
.fm-settings-masonry-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:12px}
.fm-masonry-item{min-width:0}
.fm-settings-masonry .fm-card{display:block;width:100%;margin:0;box-sizing:border-box}
.fm-settings .fm-card-head{margin-bottom:8px}
.fm-set-row{padding:12px 0;gap:18px}
.fm-set-label{font-size:12.5px;font-weight:650}
.fm-set-hint{font-size:11.5px;margin-top:2px}
.fm-seg{padding:3px;border-radius:11px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 88%,var(--dsw-alias-bg-base,#fff))}
.fm-seg button{min-height:27px;border-radius:8px;font-weight:500}
.fm-seg button.on{box-shadow:0 2px 7px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04)}
.fm-switch{width:40px;height:23px}
.fm-switch::after{width:17px;height:17px}
.fm-switch[aria-checked="true"]::after{transform:translateX(17px)}
.fm-btn{border-radius:9px;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .2s var(--fm-spring),box-shadow .2s ease}
.fm-btn:hover:not(:disabled){transform:translateY(-1px)}
.fm-btn:active:not(:disabled){transform:translateY(0) scale(.97)}
.fm-input,.fm-select,.fm-textarea{border-radius:10px;transition:border-color .18s ease,box-shadow .18s ease,background-color .18s ease}
.fm-input:focus,.fm-select:focus,.fm-textarea:focus{outline:none;border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-status-card .fm-card-head{margin-bottom:10px;flex-wrap:nowrap}
.fm-status-card .fm-card-head>div:first-child{min-width:0;flex:1}
.fm-status-showcase{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:2px;padding:12px 13px;border-radius:12px;
  border:1px solid color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 76%,transparent) 72%)}
.fm-status-preview-pill{display:inline-flex;align-items:center;gap:7px;height:33px;padding:0 10px 0 11px;border-radius:10px;white-space:nowrap;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);
  font-size:12px;box-shadow:0 3px 10px -5px rgba(0,0,0,.28)}
.fm-status-switches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px}
.fm-status-switch-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;padding:9px 10px;border-radius:11px;
  border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.07));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-status-switch-row .fm-set-info{min-width:0}
.fm-status-switch-row .fm-set-label{font-size:12px;font-weight:650}
.fm-status-switch-row .fm-set-hint{font-size:10.5px;line-height:1.45;margin-top:2px}
.fm-status-switch-row.is-disabled{opacity:.48}
.fm-status-switch-row .fm-switch{flex:none}
.fm-status-showcase[data-mode="both"] .fm-status-preview-label{display:inline-flex;align-items:center;gap:5px;min-width:0;width:auto;overflow:visible}
.fm-status-showcase[data-mode="kaomoji"] .fm-status-preview-label{display:inline-flex;align-items:center;justify-content:center;min-width:32px;width:auto;overflow:visible}
.fm-status-showcase[data-mode="none"] .fm-status-preview-label{display:none}
.fm-status-showcase[data-mode="none"] .fm-status-preview-pill{min-width:0;width:auto}
.fm-status-showcase{margin-top:8px}
@media (max-width:640px){.fm-status-switches{grid-template-columns:1fr}}
.fm-status-preview-pill .fm-bot-face{width:22px;height:22px}
.fm-status-preview-pill .fm-icon{opacity:.55}
.fm-status-preview-label{min-width:54px;text-align:center;color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-status-showcase[data-mode="kaomoji"] .fm-status-preview-label{font-variant-ligatures:none;letter-spacing:.02em}
.fm-status-preview-copy{flex:1;min-width:170px}
.fm-status-preview-title{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);line-height:1.5}
.fm-status-preview-sub{margin-top:2px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-status-scope-note{margin:9px 0 0}
.fm-status-dot-legend{display:flex;flex-wrap:wrap;gap:6px 13px;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-dot-legend-item{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.4}
.fm-status-dot-legend .fm-hbtn-dot{width:8px;height:8px}
.fm-status-dot-legend .fm-hbtn-dot[data-state="writing"]{width:9px;height:9px}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot){position:relative;box-sizing:border-box;flex:none;border-radius:50%;
  transition:background-color .2s ease,box-shadow .2s ease,border-color .2s ease,transform .2s var(--fm-spring)}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="empty"],:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="disabled"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-label-tertiary,#8b949e);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="missing"]{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="ready"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px var(--fm-accent-soft);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="writing"]{background:transparent;border:2px solid rgba(217,154,43,.24);border-top-color:#d99a2b;box-shadow:none;animation:fm-spin .72s linear infinite}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{background:var(--dsw-alias-state-business-primary,#4f6bed);box-shadow:0 0 0 3px var(--fm-accent-soft);border:0;animation:fm-dot-pop .42s var(--fm-spring) both}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="failed"]{background:#c26b6b;box-shadow:0 0 0 3px rgba(194,107,107,.16);border:0}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:2.2px;
  border-left:1.4px solid #fff;border-bottom:1.4px solid #fff;border-radius:.5px;transform:translate(-52%,-58%) rotate(-45deg)}
.fm-hbtn-dot{width:7px;height:7px}
.fm-hbtn-dot[data-state="writing"]{width:7px;height:7px;border-width:1.5px}
.fm-hmenu-status-dot{width:7px;height:7px;margin-top:4px}
.fm-hmenu-status-dot[data-state="writing"]{width:9px;height:9px;margin-top:3px}
.fm-hbtn-wrap,.fm-hmenu,.fm-onboard{--fm-hbtn-accent:var(--dsw-alias-state-business-primary,#4f6bed);--fm-hbtn-soft:color-mix(in srgb,var(--fm-hbtn-accent) 11%,transparent);--fm-hbtn-line:color-mix(in srgb,var(--fm-hbtn-accent) 42%,var(--dsw-alias-border-l2,rgba(0,0,0,.14)));--fm-spring:cubic-bezier(.2,1.16,.3,1)}
.fm-hbtn{height:30px;padding:0 9px;border-radius:9px;gap:7px;border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 45%,transparent);font-weight:550;
  transition:background-color .18s ease,color .18s ease,border-color .18s ease,transform .2s var(--fm-spring),box-shadow .2s ease}
.fm-hbtn:hover{transform:translateY(-1px);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));box-shadow:0 5px 14px -10px rgba(0,0,0,.45)}
.fm-hbtn:active{transform:scale(.955)}
.fm-hbtn[aria-expanded="true"]{border-color:var(--fm-hbtn-line);background:var(--fm-hbtn-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hbtn:focus-visible{outline:2px solid var(--fm-hbtn-accent);outline-offset:2px}
.fm-hbtn-label{display:inline-flex;align-items:center;justify-content:center;min-width:48px;max-width:118px;overflow:hidden;line-height:1.2;white-space:nowrap}
.fm-hbtn-label-in{display:inline-block;white-space:nowrap;animation:fm-hbtn-label-in .36s var(--fm-spring) both}
.fm-hbtn[data-display="kaomoji"]{padding:0 8px;gap:6px}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{width:68px;min-width:68px;max-width:68px;flex:none;font-variant-ligatures:none;letter-spacing:.02em}
.fm-hbtn[data-display="status"] .fm-hbtn-label{display:inline-grid;place-items:center;min-width:48px;max-width:none;overflow:visible}
.fm-hbtn[data-display="status"] .fm-hbtn-label>*{grid-area:1/1}
.fm-hbtn[data-display="status"] .fm-hbtn-label-text{display:inline-block;animation:none;white-space:nowrap;opacity:1;transform:none;transition:opacity .32s ease .18s,transform .4s var(--fm-spring) .06s}
.fm-hbtn[data-display="status"] .fm-hbtn-label-text[data-on="false"]{opacity:0;visibility:hidden;transform:translateY(-3px) scale(.92);transition:opacity .2s ease,transform .3s ease,visibility .2s}
.fm-hbtn[data-display="both"]{padding:0 9px;gap:6px}
.fm-hbtn[data-display="both"] .fm-hbtn-label{display:inline-flex;align-items:center;justify-content:flex-start;gap:5px;width:auto;min-width:0;max-width:none;overflow:visible}
.fm-hbtn[data-display="both"] .fm-hbtn-label-text{display:inline-block;animation:none;opacity:1}
.fm-hbtn[data-display="both"] .fm-hbtn-face-slot{display:inline-flex;align-items:center;justify-content:center;width:24px;height:26px;flex:none;opacity:1}
.fm-hbtn[data-display="both"] .fm-hbtn-face{width:24px;min-width:24px;max-width:24px;height:26px}
.fm-hbtn[data-display="none"]{padding:0 7px;gap:5px}
.fm-hbtn[data-display="none"] .fm-hbtn-label{display:none}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot{display:inline-flex;align-items:center;justify-content:center;width:0;height:28px;opacity:0;transform:translateY(3px) scale(.62);pointer-events:none;overflow:visible;transition:width .34s var(--fm-spring),opacity .26s ease,transform .34s var(--fm-spring)}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot[data-on="true"]{width:44px;opacity:1;transform:none}
.fm-hbtn[data-display="status"] .fm-hbtn-face{width:44px;min-width:44px;max-width:44px;height:28px;flex:none}
.fm-hbtn[data-display="status"] .fm-hbtn-face .fm-bot-face{width:24px;height:24px}
.fm-hbtn-chevron{transition:transform .24s var(--fm-spring),opacity .18s ease}
.fm-hbtn[aria-expanded="true"] .fm-hbtn-chevron{transform:rotate(180deg)}
.fm-hmenu{width:286px;padding:7px;border-radius:16px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 88%,transparent);
  -webkit-backdrop-filter:blur(18px) saturate(1.15);backdrop-filter:blur(18px) saturate(1.15);
  border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 24px 54px -16px rgba(0,0,0,.32),0 3px 10px rgba(0,0,0,.06);
  opacity:0;transform:translateY(-8px) scale(.94);transition:opacity .18s ease,transform .3s var(--fm-spring);transform-origin:top right}
.fm-hmenu[data-open="true"]{opacity:1;transform:translateY(0) scale(1)}
.fm-hmenu[data-open="closing"]{opacity:0;transform:translateY(-5px) scale(.965);transition-duration:.13s}
.fm-hmenu[data-open="true"]>*{animation:fm-menu-row-in .3s var(--fm-spring) both}
.fm-hmenu[data-open="true"]>*:nth-child(1){animation-delay:0ms}
.fm-hmenu[data-open="true"]>*:nth-child(2){animation-delay:26ms}
.fm-hmenu[data-open="true"]>*:nth-child(3){animation-delay:52ms}
.fm-hmenu[data-open="true"]>*:nth-child(4){animation-delay:78ms}
.fm-hmenu[data-open="true"]>*:nth-child(5){animation-delay:104ms}
.fm-hmenu[data-open="true"]>*:nth-child(6){animation-delay:130ms}
.fm-hmenu[data-open="true"]>*:nth-child(7){animation-delay:156ms}
.fm-hmenu[data-open="true"]>*:nth-child(8){animation-delay:182ms}
.fm-hmenu-status{padding:10px 10px 9px;margin-bottom:4px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 64%,transparent);font-size:12px}
.fm-hmenu-item{min-height:38px;padding:8px 10px;border-radius:10px;gap:10px;font-size:12.5px;transition:background-color .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-item:hover:not(:disabled){background:var(--fm-hbtn-soft);transform:translateX(1px)}
.fm-hmenu-item:active:not(:disabled){transform:scale(.985)}
.fm-hmenu-item .fm-icon{opacity:.72;transition:opacity .16s ease,color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-item:hover:not(:disabled) .fm-icon{opacity:1;color:var(--fm-hbtn-accent);transform:scale(1.06)}
.fm-hmenu-sep{margin:5px 7px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-hmenu-tidy{padding:10px;border-radius:12px;border:1px solid rgba(217,154,43,.2);background:rgba(217,154,43,.065)}
.fm-hmenu-tidy-btn{border-radius:9px;transition:background-color .16s ease,transform .2s var(--fm-spring)}
.fm-hmenu-tidy-btn:hover:not(:disabled){background:rgba(217,154,43,.12)}
.fm-hmenu-tidy-btn:active:not(:disabled){transform:scale(.97)}
.fm-onboard{border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 92%,transparent);
  -webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  box-shadow:0 22px 48px -16px rgba(0,0,0,.28),0 3px 10px rgba(0,0,0,.06);animation:fm-pop-spring .42s var(--fm-spring) both}
.fm-anim{animation:fm-view-in .3s var(--fm-ease) backwards}
.fm-card.fm-anim{animation:fm-rise .3s var(--fm-ease) backwards}
.fm-icon-btn{transition:transform .28s var(--fm-spring),color .16s ease}
.fm-toast{bottom:32px;padding:9px 16px;gap:8px;border-radius:999px;font-weight:550;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 92%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
  box-shadow:0 16px 38px -12px rgba(0,0,0,.32),0 3px 10px rgba(0,0,0,.07);animation:fm-toast-boing .58s var(--fm-spring) both}
.fm-toast .fm-icon{animation:fm-toast-icon-pop .52s var(--fm-spring) both}
@keyframes fm-view-in{from{opacity:0;transform:translateY(8px) scale(.996)}to{opacity:1;transform:none}}
@keyframes fm-hbtn-label-in{0%{opacity:0;transform:translateY(6px) scale(.86)}55%{opacity:1;transform:translateY(-1px) scale(1.035)}100%{opacity:1;transform:none}}
@keyframes fm-dot-pop{0%{transform:scale(.7)}55%{transform:scale(1.22)}100%{transform:scale(1)}}
@keyframes fm-menu-row-in{from{opacity:0;transform:translateY(-6px) scale(.975)}to{opacity:1;transform:none}}
@keyframes fm-pop-spring{0%{opacity:0;transform:translateY(-8px) scale(.94)}60%{opacity:1;transform:translateY(2px) scale(1.015)}100%{opacity:1;transform:none}}
@keyframes fm-toast-boing{0%{opacity:0;transform:translate(-50%,16px) scale(.78)}38%{opacity:1;transform:translate(-50%,-8px) scale(1.08)}58%{transform:translate(-50%,3px) scale(.965)}74%{transform:translate(-50%,-3px) scale(1.025)}87%{transform:translate(-50%,1px) scale(.992)}100%{opacity:1;transform:translate(-50%,0) scale(1)}}
@keyframes fm-toast-icon-pop{0%{opacity:0;transform:scale(.4) rotate(-22deg)}48%{opacity:1;transform:scale(1.22) rotate(7deg)}72%{transform:scale(.93) rotate(-2deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:hover,.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:active,
.fm-root[data-motion-buttons="off"] .fm-stat:hover,
.fm-root[data-motion-buttons="off"] .fm-btn:hover:not(:disabled),.fm-root[data-motion-buttons="off"] .fm-btn:active:not(:disabled){transform:none!important}
.fm-root[data-motion-cards="off"] .fm-projects-grid>.fm-project,.fm-root[data-motion-cards="off"] .fm-card.fm-anim{animation:none!important}
/* === 1.2.2 未启用引导、创建提示与多整理模板 === */
.fm-hmenu-create{margin:4px 4px 3px;padding:10px;border-radius:12px;border:1px solid var(--fm-hbtn-line);background:var(--fm-hbtn-soft)}
.fm-hmenu-create-row{display:flex;align-items:center;gap:7px;font-size:11.5px;font-weight:650;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hmenu-create-row .fm-icon{color:var(--fm-hbtn-accent);flex:none}
.fm-hmenu-create-hint{margin-top:4px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hmenu-create-actions{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.fm-hmenu-create-btn{width:100%;justify-content:center;min-height:29px;padding:0 9px;font-size:11.5px;border-radius:9px;transition:transform .2s var(--fm-spring),background-color .16s ease}
.fm-hmenu-create-btn:hover:not(:disabled){transform:translateY(-1px)}
.fm-hmenu-create-btn:active:not(:disabled){transform:scale(.97)}
.fm-tidy-card .fm-card-head{margin-bottom:8px}
.fm-tidy-flow{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:0 0 9px;font-size:10.5px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-flow span{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 78%,transparent)}
.fm-tidy-flow i{font-style:normal;opacity:.42;font-size:10px}
.fm-tidy-primary{display:flex;align-items:center;gap:12px;padding:12px;border-radius:13px;border:1px solid var(--fm-accent-line);background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent-soft) 35%,transparent) 58%,transparent),var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 10px 24px -20px var(--fm-accent)}
.fm-tidy-primary-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:12.5px;font-weight:700;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-primary-title .fm-icon{color:var(--fm-accent);flex:none}
.fm-tidy-recommend{display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:5px;font-size:9.5px;font-weight:650;letter-spacing:.06em;color:var(--fm-accent);background:var(--fm-accent-soft);border:1px solid var(--fm-accent-line)}
.fm-tidy-primary .fm-tidy-hint{margin-top:3px;font-size:11.5px;line-height:1.55}
.fm-tidy-smart-btn{min-height:31px;padding:0 11px;font-size:11.5px;font-weight:650}
.fm-tidy-manual{margin-top:10px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-tidy-manual-sum{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 6px;list-style:none;cursor:pointer;padding:2px 0;border-radius:7px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-tidy-manual-sum::-webkit-details-marker{display:none}
.fm-tidy-manual-sum:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-manual-sum:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-tidy-manual-sum>.fm-icon{grid-row:1 / span 2;color:var(--fm-accent);opacity:.8;transition:transform .2s var(--fm-spring)}
.fm-tidy-manual[open] .fm-tidy-manual-sum>.fm-icon{transform:rotate(180deg)}
.fm-tidy-manual-title{font-size:11.5px;font-weight:650;line-height:1.45}
.fm-tidy-manual-count{font-size:10.5px;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 78%,transparent);color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-manual-sub{grid-column:2 / -1;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-manual .fm-tidy-list{margin-top:8px}
.fm-tidy-list{display:flex;flex-direction:column;gap:6px}
.fm-tidy-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 70%,transparent);transition:border-color .18s ease,background-color .18s ease}
.fm-tidy-row:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-tidy-info{min-width:0;flex:1}
.fm-tidy-title{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:650;line-height:1.45;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-title .fm-icon{color:var(--fm-accent);opacity:.85;flex:none}
.fm-tidy-hint{margin-top:2px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-tidy-btn{flex:none;min-height:28px;padding:0 9px;font-size:11.5px;border-radius:8px}
@container fm (max-width:440px){
  .fm-tidy-row{flex-direction:column;align-items:stretch;gap:7px}
  .fm-tidy-btn{width:100%;justify-content:center}
  .fm-tidy-primary{flex-direction:column;align-items:stretch;gap:9px}
}
@container fm (max-width:860px){
  .fm-settings-grid,.fm-projects-grid{grid-template-columns:minmax(0,1fr)}
}
@container fm (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:14px 14px;gap:7px 8px}
  .fm-hero::after{width:130px;height:130px;right:-42px;top:-58px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;justify-content:flex-end;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-hero-actions .fm-btn{padding:5px 8px}
  .fm-path-chip{max-width:100%}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .fm-stat{padding:10px 11px}
  .fm-stat:nth-child(odd){border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-toolbar{align-items:stretch}
  .fm-filter{flex:1 1 100%}
  .fm-sel{flex:1 1 calc(50% - 4px);max-width:none;min-width:0}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-seg{width:100%;align-self:stretch}
  .fm-seg button{flex:1}
  .fm-update-row{flex-direction:column;align-items:flex-start}
  .fm-update-actions{justify-content:flex-start}
  .fm-status-grid{grid-template-columns:minmax(0,1fr)}
  .fm-budget{justify-content:flex-start;align-self:stretch}
  .fm-num{flex:1;min-width:0;width:100%}
  .fm-set-actions{justify-content:flex-start}
  .fm-status-showcase{align-items:flex-start}
}
@container fm (max-width:440px){
  .fm-wrap{padding:0 12px}
  .fm-hero{padding:13px 13px;border-radius:16px}
  .fm-title{font-size:17px}
  .fm-sub{font-size:11.5px}
  .fm-stats{gap:7px}
  .fm-stat{padding:9px 10px;gap:8px;border-radius:12px}
  .fm-stat-icon{width:29px;height:29px;border-radius:9px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11px;line-height:1.35;white-space:normal}
  .fm-card{padding:13px 13px;border-radius:14px}
  .fm-tab{font-size:12px;padding:6px 4px;gap:4px}
  .fm-cat-grid{grid-template-columns:minmax(0,1fr)}
  .fm-status-preview-pill{width:100%;justify-content:center}
  .fm-status-preview-label{flex:1}
}
@media (max-width:720px){
  .fm-wrap{padding:0 14px}
  .fm-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;padding:14px 14px;gap:7px 8px}
  .fm-hero-icon{display:none}
  .fm-grow{grid-column:1;grid-row:1;min-width:0}
  .fm-hero-actions{grid-column:2;grid-row:1;align-self:start;margin-left:0}
  .fm-hero-actions .fm-btn-label{display:none}
  .fm-detail-back{display:inline-flex}
  .fm-settings-grid,.fm-projects-grid{grid-template-columns:minmax(0,1fr)}
  .fm-settings-masonry{flex-direction:column}
  .fm-settings-masonry-col{width:100%}
  .fm-settings-masonry[data-probe="true"]{grid-template-columns:minmax(0,1fr)}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-stat:nth-child(odd){border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-set-row{flex-direction:column;align-items:flex-start;gap:8px}
  .fm-seg{width:100%}
  .fm-seg button{flex:1}
}
/* === 动态小脸（02-bot-face.js）：内置小脸模块统一渲染全部位置 === */
.fm-bot-face{display:block;flex:none;overflow:visible;color:var(--fm-face-color,var(--fm-accent,#4f6bed))}
.fm-bot-face.fm-face-host{line-height:0}
.fm-face-host .bwface{display:block;width:100%;height:100%;overflow:visible;transform-origin:50% 56%;transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg));transition:transform .62s cubic-bezier(.34,1.56,.64,1)}
.fm-bot-face[data-bot-morph="off"] .bwface{transform:none!important;transition:none!important}
.fm-bot-face[data-bot-react] .bwface{animation:fm-bot-react-squish .82s cubic-bezier(.34,1.56,.64,1)}
.fm-bot-face[data-bot-react="shake"] .bwface{animation:fm-bot-react-shake .62s ease}
.fm-bot-face[data-bot-react="jitter"] .bwface{animation:fm-bot-react-jitter .5s linear}
.fm-bot-face[data-bot-react="pop"] .bwface{animation:fm-bot-react-pop .56s cubic-bezier(.34,1.56,.64,1)}
.fm-bot-face[data-bot-react="wink"] .bwface{animation:fm-bot-react-wink .66s cubic-bezier(.34,1.56,.64,1)}
.fm-bot-face[data-bot-react="nod"] .bwface{animation:fm-bot-react-nod .72s ease}
@keyframes fm-bot-react-squish{0%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}24%{transform:scaleX(calc(var(--fm-bot-sx,1) * 1.12)) scaleY(calc(var(--fm-bot-sy,1) * .84)) rotate(var(--fm-bot-rot,0deg))}48%{transform:scaleX(calc(var(--fm-bot-sx,1) * .93)) scaleY(calc(var(--fm-bot-sy,1) * 1.1)) rotate(calc(var(--fm-bot-rot,0deg) - 3deg))}72%{transform:scaleX(calc(var(--fm-bot-sx,1) * 1.03)) scaleY(calc(var(--fm-bot-sy,1) * .97)) rotate(calc(var(--fm-bot-rot,0deg) + 1.5deg))}100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}}
@keyframes fm-bot-react-pop{0%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1))}38%{transform:scaleX(calc(var(--fm-bot-sx,1) * .86)) scaleY(calc(var(--fm-bot-sy,1) * 1.2)) rotate(-4deg)}68%{transform:scaleX(calc(var(--fm-bot-sx,1) * 1.08)) scaleY(calc(var(--fm-bot-sy,1) * .92)) rotate(3deg)}100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}}
@keyframes fm-bot-react-wink{0%,100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}34%{transform:scaleX(calc(var(--fm-bot-sx,1) * 1.1)) scaleY(calc(var(--fm-bot-sy,1) * .9)) rotate(calc(var(--fm-bot-rot,0deg) + 6deg))}62%{transform:scaleX(calc(var(--fm-bot-sx,1) * .96)) scaleY(calc(var(--fm-bot-sy,1) * 1.05)) rotate(calc(var(--fm-bot-rot,0deg) - 3deg))}}
@keyframes fm-bot-react-nod{0%,100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}30%{transform:scaleX(calc(var(--fm-bot-sx,1) * 1.04)) scaleY(calc(var(--fm-bot-sy,1) * .9)) rotate(calc(var(--fm-bot-rot,0deg) - 4deg))}62%{transform:scaleX(calc(var(--fm-bot-sx,1) * .98)) scaleY(calc(var(--fm-bot-sy,1) * 1.05)) rotate(calc(var(--fm-bot-rot,0deg) + 2deg))}}
@keyframes fm-bot-react-shake{0%,100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}20%{transform:translateX(-2px) rotate(calc(var(--fm-bot-rot,0deg) - 5deg)) scaleY(calc(var(--fm-bot-sy,1) * 1.04))}45%{transform:translateX(2px) rotate(calc(var(--fm-bot-rot,0deg) + 5deg))}70%{transform:translateX(-1px) rotate(calc(var(--fm-bot-rot,0deg) - 2deg))}}
@keyframes fm-bot-react-jitter{0%,100%{transform:scaleX(var(--fm-bot-sx,1)) scaleY(var(--fm-bot-sy,1)) rotate(var(--fm-bot-rot,0deg))}25%{transform:translateX(-1.5px) rotate(-4deg) scaleY(calc(var(--fm-bot-sy,1) * .98))}50%{transform:translateX(1.5px) rotate(3deg)}75%{transform:translateX(-1px) rotate(-2deg)}}
@media (prefers-reduced-motion:reduce){.fm-face-host .bwface{animation:none!important;transition:none!important;transform:none!important}}
.fm-bot-face[data-botcolor="blue"]{--fm-face-color:#5574f2}
.fm-bot-face[data-botcolor="violet"]{--fm-face-color:#806ef0}
.fm-bot-face[data-botcolor="teal"]{--fm-face-color:#19a394}
.fm-bot-face[data-botcolor="amber"]{--fm-face-color:#d3932b}
.fm-bot-face[data-botcolor="rose"]{--fm-face-color:#dd5f88}
.fm-bot-face[data-botcolor="ink"]{--fm-face-color:#5f6b7d}
.fm-bot-face[data-botcolor="obsidian"]{--fm-face-color:#14161b;filter:drop-shadow(0 1px 0 rgba(255,255,255,.14))}
.fm-bot-face[data-botcolor="emerald"]{--fm-face-color:#1b9a70}
.fm-bot-face[data-botcolor="indigo"]{--fm-face-color:#4f5ed6}
.fm-bot-face[data-botcolor="crimson"]{--fm-face-color:#d2435f}
.fm-bot-face[data-botcolor="lime"]{--fm-face-color:#69a53b}
.fm-bot-face[data-botcolor="plum"]{--fm-face-color:#9a4bcf}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="blue"]{--fm-face-color:#7f99ff}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="violet"]{--fm-face-color:#a695ff}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="teal"]{--fm-face-color:#45c9b9}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="amber"]{--fm-face-color:#e8b45e}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="rose"]{--fm-face-color:#f081a6}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="ink"]{--fm-face-color:#a7b2c3}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="obsidian"]{--fm-face-color:#30343f;filter:drop-shadow(0 0 .7px rgba(255,255,255,.72)) drop-shadow(0 0 5px rgba(160,190,255,.3))}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="emerald"]{--fm-face-color:#49c99c}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="indigo"]{--fm-face-color:#8e9cff}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="crimson"]{--fm-face-color:#ff7b93}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="lime"]{--fm-face-color:#9bd26a}
.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="plum"]{--fm-face-color:#c68cf0}
.fm-bot-face[data-variant="hero"],.fm-bot-face[data-variant="preview"],.fm-bot-face[data-variant="empty"]{cursor:pointer}
/* 聊天气泡：独立跟随小脸；向上（主视觉/预览）或向下（右上角按钮）弹出，带小尾巴与进出场动画 */
.fm-bot-wrap{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}
.fm-bot-bubble{--fm-bubble-bg:var(--dsw-alias-bg-layer-1,#fff);--fm-bubble-border:var(--fm-accent-line,rgba(79,107,237,.38));--fm-bubble-ink:var(--dsw-alias-label-primary,#1f2328);--fm-bubble-tail-bg:var(--fm-bubble-bg);--fm-bubble-tail-border:var(--fm-bubble-border);--fm-bubble-border-w:1px;--fm-bubble-radius:12px;--fm-bubble-pad-y:5px;--fm-bubble-pad-x:11px;--fm-bubble-font:12px;--fm-bubble-max:236px;--fm-bubble-tail-x:23px;--fm-bubble-anim:fm-bubble-in;--fm-bubble-anim-out:fm-bubble-out;--fm-bubble-dodge-x:0px;--fm-bubble-dodge-y:0px;position:absolute;z-index:40;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;max-width:var(--fm-bubble-max);padding:var(--fm-bubble-pad-y) var(--fm-bubble-pad-x);border-radius:var(--fm-bubble-radius);border:var(--fm-bubble-border-w) solid var(--fm-bubble-border);background:var(--fm-bubble-bg);color:var(--fm-bubble-ink);font-size:var(--fm-bubble-font);font-weight:600;line-height:1.35;letter-spacing:.1px;white-space:nowrap;cursor:pointer;user-select:none;-webkit-user-select:none;transform-origin:50% 100%;animation:var(--fm-bubble-anim) .34s var(--fm-spring-pop,cubic-bezier(.34,1.56,.64,1)) both;transition:border-color .18s ease,background-color .25s ease,color .25s ease,transform .2s ease,filter .18s ease}
.fm-bot-bubble:hover{border-color:var(--fm-accent);filter:brightness(1.04)}
.fm-bot-bubble.is-out{animation:var(--fm-bubble-anim-out) .23s ease-in both;pointer-events:none}
.fm-bot-bubble::after{content:'';position:absolute;width:8px;height:8px;background:var(--fm-bubble-tail-bg);border-right:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-bottom:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-radius:0 0 2px 0;transform:rotate(45deg);pointer-events:none}
.fm-bot-bubble[data-bubble-pos="top"]{transform-origin:50% 100%;--fm-bubble-anim:fm-bubble-in;--fm-bubble-anim-out:fm-bubble-out}
.fm-bot-bubble[data-bubble-pos="top"]::after{left:var(--fm-bubble-tail-x,23px);bottom:-5px;margin-left:-4px}
.fm-bot-bubble[data-bubble-pos="bottom"]{transform-origin:50% 0;--fm-bubble-anim:fm-bubble-in-down;--fm-bubble-anim-out:fm-bubble-out-down}
.fm-bot-bubble[data-bubble-pos="bottom"]::after{left:var(--fm-bubble-tail-x,23px);top:-5px;margin-left:-4px;border-right:0;border-bottom:0;border-left:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-top:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-radius:2px 0 0 0}
.fm-bot-bubble[data-bubble-pos="left"]{transform-origin:100% 50%;--fm-bubble-anim:fm-bubble-in-side;--fm-bubble-anim-out:fm-bubble-out-side}
.fm-bot-bubble[data-bubble-pos="left"]::after{right:-5px;top:50%;margin-top:-4px;border-right:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-top:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-bottom:0;border-left:0;border-radius:0 2px 0 0}
.fm-bot-bubble[data-bubble-pos="right"]{transform-origin:0 50%;--fm-bubble-anim:fm-bubble-in-side-r;--fm-bubble-anim-out:fm-bubble-out-side-r}
.fm-bot-bubble[data-bubble-pos="right"]::after{left:-5px;top:50%;margin-top:-4px;border-left:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-bottom:var(--fm-bubble-border-w) solid var(--fm-bubble-tail-border);border-right:0;border-top:0;border-radius:0 0 0 2px}
.fm-bot-bubble[data-mood="warm"]{--fm-bubble-bg:color-mix(in srgb,#ff708d 9%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#ff708d 50%,transparent)}
.fm-bot-bubble[data-mood="gentle"]{--fm-bubble-bg:color-mix(in srgb,#58b7a6 8%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#58b7a6 48%,transparent)}
.fm-bot-bubble[data-mood="lively"]{--fm-bubble-bg:color-mix(in srgb,#e8a23a 8%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#e8a23a 48%,transparent)}
.fm-bot-bubble[data-mood="cool"]{--fm-bubble-bg:color-mix(in srgb,#7d8fb3 7%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#7d8fb3 46%,transparent)}
.fm-bot-bubble[data-mood="tsundere"]{--fm-bubble-bg:color-mix(in srgb,#e8749d 9%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#e8749d 48%,transparent)}
.fm-bot-bubble[data-mood="shy"]{--fm-bubble-bg:color-mix(in srgb,#f0a3c2 10%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#f0a3c2 50%,transparent)}
.fm-bot-bubble[data-mood="sassy"]{--fm-bubble-bg:color-mix(in srgb,#e0604d 8%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#e0604d 48%,transparent)}
.fm-bot-bubble[data-mood="chuuni"]{--fm-bubble-bg:color-mix(in srgb,#7c5cff 10%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#7c5cff 48%,transparent)}
.fm-bot-bubble[data-mood="zen"]{--fm-bubble-bg:color-mix(in srgb,#4fa88b 8%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#4fa88b 46%,transparent)}
.fm-bot-bubble[data-mood="aloof"]{--fm-bubble-bg:color-mix(in srgb,#9a7be0 8%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#9a7be0 46%,transparent)}
.fm-bot-bubble[data-mood="silent"]{--fm-bubble-bg:color-mix(in srgb,#98a2b3 5%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,#98a2b3 42%,transparent)}
.fm-bot-bubble[data-tone="success"]{--fm-bubble-bg:color-mix(in srgb,var(--fm-fresh,#2f9d78) 10%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,var(--fm-fresh,#2f9d78) 55%,transparent)}
.fm-bot-bubble[data-tone="error"]{--fm-bubble-bg:color-mix(in srgb,var(--dsw-alias-state-error-primary,#cf222e) 9%,var(--dsw-alias-bg-layer-1,#fff));--fm-bubble-border:color-mix(in srgb,var(--dsw-alias-state-error-primary,#cf222e) 50%,transparent)}
.fm-bot-bubble[data-tone="ai"]{--fm-bubble-border:var(--fm-accent);border-color:var(--fm-accent)}
.fm-bot-bubble-text{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}
/* 气泡尺寸 */
.fm-bot-bubble[data-bubble-size="compact"]{--fm-bubble-font:11px;--fm-bubble-pad-y:4px;--fm-bubble-pad-x:9px;--fm-bubble-max:190px}
.fm-bot-bubble[data-bubble-size="roomy"]{--fm-bubble-font:13px;--fm-bubble-pad-y:7px;--fm-bubble-pad-x:14px;--fm-bubble-max:280px;letter-spacing:.2px}
/* 整体样式：经典 / 极简胶囊 / 毛玻璃 / 终端代码 / 像素；同时驱动气泡、语言腔调与小脸质感，全部无阴影 */
.fm-bot-bubble[data-bubble-style="minimal"]{--fm-bubble-border:color-mix(in srgb,var(--fm-accent) 24%,transparent);--fm-bubble-tail-border:color-mix(in srgb,var(--fm-accent) 24%,transparent);--fm-bubble-radius:999px;--fm-bubble-pad-y:6px;--fm-bubble-pad-x:13px}
.fm-bot-bubble[data-bubble-style="minimal"]::after{width:6px;height:6px;border:1px solid var(--fm-bubble-tail-border);border-radius:50%;background:var(--fm-bubble-tail-bg);transform:none}
.fm-bot-bubble[data-bubble-style="glass"]{--fm-bubble-radius:16px;--fm-bubble-border:color-mix(in srgb,var(--fm-accent) 34%,rgba(255,255,255,.72));--fm-bubble-tail-border:var(--fm-bubble-border);--fm-bubble-tail-bg:color-mix(in srgb,var(--fm-bubble-bg) 58%,rgba(255,255,255,.34));background:linear-gradient(135deg,color-mix(in srgb,var(--fm-bubble-bg) 66%,rgba(255,255,255,.55)),color-mix(in srgb,var(--fm-bubble-bg) 42%,rgba(255,255,255,.2)));backdrop-filter:blur(14px) saturate(1.45);-webkit-backdrop-filter:blur(14px) saturate(1.45);outline:1px solid rgba(255,255,255,.45);outline-offset:-1px}
.fm-bot-bubble[data-bubble-style="glass"]::after{backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.fm-bot-bubble[data-bubble-style="terminal"]{--fm-bubble-bg:#0d1520;--fm-bubble-border:rgba(124,255,178,.48);--fm-bubble-ink:#a8ffc4;--fm-bubble-tail-bg:#0d1520;--fm-bubble-tail-border:rgba(124,255,178,.48);--fm-bubble-radius:6px;--fm-bubble-pad-x:12px;font-family:var(--fm-font-code);letter-spacing:.2px}
.fm-bot-bubble[data-bubble-style="terminal"] .fm-bot-bubble-text::before{content:'> ';color:#7cffb2;opacity:.85}
.fm-bot-bubble[data-bubble-style="pixel"]{--fm-bubble-border-w:2px;--fm-bubble-radius:3px;--fm-bubble-pad-y:5px;--fm-bubble-pad-x:10px;font-family:var(--fm-font-code);font-weight:700;letter-spacing:.4px}
.fm-bot-bubble[data-bubble-style="pixel"]::after{border-radius:0}
/* 主视觉 / 预览台：默认向上；左右与下方可选 */
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble,
.fm-bot-wrap[data-bot-variant="preview"] .fm-bot-bubble{--fm-bubble-tail-x:50%}
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble{max-width:min(var(--fm-bubble-max),220px)}
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble[data-bubble-pos="top"]{left:0;right:auto;top:auto;bottom:calc(100% + 6px);translate:var(--fm-bubble-dodge-x) var(--fm-bubble-dodge-y);--fm-bubble-tail-x:23px}
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble[data-bubble-pos="bottom"]{left:0;right:auto;top:calc(100% + 6px);bottom:auto;translate:var(--fm-bubble-dodge-x) var(--fm-bubble-dodge-y);--fm-bubble-tail-x:23px}
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble[data-bubble-pos="left"]{left:auto;right:calc(100% + 8px);top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y))}
.fm-bot-wrap[data-bot-variant="hero"] .fm-bot-bubble[data-bubble-pos="right"]{left:calc(100% + 8px);right:auto;top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y))}
.fm-bot-wrap[data-bot-variant="preview"] .fm-bot-bubble[data-bubble-pos="top"]{left:50%;right:auto;top:auto;bottom:calc(100% + 7px);translate:calc(-50% + var(--fm-bubble-dodge-x)) var(--fm-bubble-dodge-y);width:max-content;max-width:min(var(--fm-bubble-max),220px);padding:var(--fm-bubble-pad-y) var(--fm-bubble-pad-x);font-size:var(--fm-bubble-font);white-space:normal;text-align:center;--fm-bubble-tail-x:50%}
.fm-bot-wrap[data-bot-variant="preview"] .fm-bot-bubble[data-bubble-pos="bottom"]{left:50%;right:auto;top:calc(100% + 7px);bottom:auto;translate:calc(-50% + var(--fm-bubble-dodge-x)) var(--fm-bubble-dodge-y);width:max-content;max-width:min(var(--fm-bubble-max),220px);padding:var(--fm-bubble-pad-y) var(--fm-bubble-pad-x);font-size:var(--fm-bubble-font);white-space:normal;text-align:center;--fm-bubble-tail-x:50%}
.fm-bot-wrap[data-bot-variant="preview"] .fm-bot-bubble[data-bubble-pos="left"]{left:auto;right:calc(100% + 8px);top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y));width:max-content;max-width:min(var(--fm-bubble-max),92px);white-space:normal;text-align:right}
.fm-bot-wrap[data-bot-variant="preview"] .fm-bot-bubble[data-bubble-pos="right"]{left:calc(100% + 8px);right:auto;top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y));width:max-content;max-width:min(var(--fm-bubble-max),92px);white-space:normal;text-align:left}
/* 顶部状态按钮兜底（无 Portal 时） */
.fm-bot-wrap[data-bot-variant="header"] .fm-bot-bubble,
.fm-bot-wrap[data-bot-variant="header-bar"] .fm-bot-bubble{--fm-bubble-tail-x:50%;width:max-content;max-width:min(var(--fm-bubble-max),220px)}
.fm-bot-wrap[data-bot-variant="header"] .fm-bot-bubble[data-bubble-pos="bottom"],
.fm-bot-wrap[data-bot-variant="header-bar"] .fm-bot-bubble[data-bubble-pos="bottom"]{left:50%;right:auto;top:calc(100% + 9px);bottom:auto;translate:calc(-50% + var(--fm-bubble-dodge-x)) var(--fm-bubble-dodge-y)}
.fm-bot-wrap[data-bot-variant="header"] .fm-bot-bubble[data-bubble-pos="top"],
.fm-bot-wrap[data-bot-variant="header-bar"] .fm-bot-bubble[data-bubble-pos="top"]{left:50%;right:auto;top:auto;bottom:calc(100% + 9px);translate:calc(-50% + var(--fm-bubble-dodge-x)) var(--fm-bubble-dodge-y)}
.fm-bot-wrap[data-bot-variant="header"] .fm-bot-bubble[data-bubble-pos="left"],
.fm-bot-wrap[data-bot-variant="header-bar"] .fm-bot-bubble[data-bubble-pos="left"]{left:auto;right:calc(100% + 8px);top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y))}
.fm-bot-wrap[data-bot-variant="header"] .fm-bot-bubble[data-bubble-pos="right"],
.fm-bot-wrap[data-bot-variant="header-bar"] .fm-bot-bubble[data-bubble-pos="right"]{left:calc(100% + 8px);right:auto;top:50%;bottom:auto;translate:var(--fm-bubble-dodge-x) calc(-50% + var(--fm-bubble-dodge-y))}
@keyframes fm-bubble-in{from{opacity:0;transform:translateY(5px) scale(.72)}60%{opacity:1;transform:translateY(0) scale(1.04)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes fm-bubble-out{from{opacity:1;transform:translateY(0) scale(1)}to{opacity:0;transform:translateY(-4px) scale(.86)}}
@keyframes fm-bubble-in-down{from{opacity:0;transform:translateY(-5px) scale(.74)}60%{opacity:1;transform:translateY(0) scale(1.04)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes fm-bubble-out-down{from{opacity:1;transform:translateY(0) scale(1)}to{opacity:0;transform:translateY(-4px) scale(.88)}}
@keyframes fm-bubble-in-side{from{opacity:0;transform:translateX(8px) scale(.78)}60%{opacity:1;transform:translateX(-1px) scale(1.04)}to{opacity:1;transform:translateX(0) scale(1)}}
@keyframes fm-bubble-out-side{from{opacity:1;transform:translateX(0) scale(1)}to{opacity:0;transform:translateX(6px) scale(.88)}}
@keyframes fm-bubble-in-side-r{from{opacity:0;transform:translateX(-8px) scale(.78)}60%{opacity:1;transform:translateX(1px) scale(1.04)}to{opacity:1;transform:translateX(0) scale(1)}}
@keyframes fm-bubble-out-side-r{from{opacity:1;transform:translateX(0) scale(1)}to{opacity:0;transform:translateX(-6px) scale(.88)}}
/* 右上角按钮气泡走文档 Portal：不受顶栏裁剪，按位置配置贴在小脸四周，不挡下拉菜单 */
.fm-bot-bubble.fm-bot-bubble-portal{position:fixed;z-index:1300;width:max-content;max-width:min(var(--fm-bubble-max),calc(100vw - 24px))}
.fm-bot-face[data-state="failed"],.fm-bot-face[data-state="error"]{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-bot-face[data-state="disabled"]{color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-bot-face[data-state="missing"]{color:color-mix(in srgb,var(--fm-face-color,var(--fm-accent)) 72%,var(--dsw-alias-label-tertiary,#8b949e))}
.fm-hbtn .fm-bot-face{width:24px;height:24px;color:var(--fm-face-color,var(--fm-hbtn-accent))}
.fm-hbtn .fm-bot-face[data-state="failed"],.fm-hbtn .fm-bot-face[data-state="error"]{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-hbtn .fm-bot-face[data-state="disabled"]{color:var(--dsw-alias-label-tertiary,#8b949e)}
/* 整体样式联动小脸：终端=机械荧光绿扫描线；像素=硬边方块格纹（保留用户选择的配色） */
.fm-bot-face[data-bubble-style="terminal"] .bwface{--face-skin:#0e1a14!important;--face-ink:#8dffc0!important;--face-pupil:#0e1a14!important;--face-ring:#2a6a4a!important;filter:drop-shadow(0 0 3px rgba(77,255,150,.35))}
.fm-bot-face[data-bubble-style="terminal"] .bwface .bwf-head{fill:#0e1a14}
.bwface .fm-pupil-deco .fm-pupil-main{fill:var(--face-pupil,var(--face-skin,#17191c))}
.bwface .fm-pupil-deco .fm-pupil-glint{fill:#fff}
.fm-bot-face[data-bubble-style="terminal"] .bwface .fm-pupil-deco .fm-pupil-main{fill:#0e1a14!important;stroke:none!important}
.fm-bot-face[data-bubble-style="terminal"] .bwface .bwf-mouth{stroke:#8dffc0}
.fm-bot-face[data-bubble-style="pixel"] .bwface{filter:drop-shadow(1px 1px 0 rgba(0,0,0,.28))}
.fm-bot-face[data-bubble-style="glass"] .bwface{--face-ring:color-mix(in srgb,var(--fm-accent) 45%,#fff)!important}
.fm-bot-face[data-bubble-style="pixel"] .bwface .bwf-eye,.fm-bot-face[data-bubble-style="pixel"] .bwface .bwf-mouth{stroke-width:2.6}
.fm-hbtn .fm-bot-face[data-state="missing"]{color:color-mix(in srgb,var(--fm-face-color,var(--fm-hbtn-accent)) 72%,var(--dsw-alias-label-tertiary,#8b949e))}
.fm-hero-icon.fm-hero-bot{width:62px;height:62px;border-radius:0;border:0;background:transparent;box-shadow:none;color:var(--fm-accent);overflow:visible}
.fm-hero-icon.fm-hero-bot::after{inset:4px;border-radius:22px}
.fm-hero-icon.fm-hero-bot .fm-bot-face{width:56px;height:56px}
.fm-tree-card{position:relative;overflow:hidden;isolation:isolate}
.fm-tree-card>*:not(.fm-tree-watermark){position:relative;z-index:1}
.fm-tree-watermark{position:absolute;right:-34px;bottom:-52px;z-index:0;width:238px;height:238px;opacity:.078;color:var(--fm-accent);pointer-events:none;transform:rotate(-8deg)}
.fm-tree-watermark .fm-bot-face{width:100%;height:100%;cursor:default}
.fm-root[data-bot-watermark="off"] .fm-tree-watermark{display:none}
/* 空状态里的小脸：替换旧图标，可在「小脸定制」中关闭并回退为线性图标 */
.fm-empty-bot{width:62px;height:62px;display:grid;place-items:center;margin-bottom:4px;border-radius:19px;border:1px solid var(--fm-accent-line);background:radial-gradient(circle at 32% 24%,rgba(255,255,255,.72),transparent 62%),var(--fm-accent-soft);box-shadow:0 12px 24px -20px var(--fm-accent-line);animation:fm-empty-bot-in .42s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both;transition:transform .28s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),box-shadow .28s ease}
.fm-empty:hover .fm-empty-bot{transform:translateY(-2px) rotate(-1.5deg);box-shadow:0 16px 28px -18px var(--fm-accent-line)}
.fm-empty-bot .fm-bot-face{width:54px;height:54px}
.fm-empty-icon-fallback{display:none}
.fm-root[data-bot-empty="off"] .fm-empty-bot{display:none}
.fm-root[data-bot-empty="off"] .fm-empty-icon-fallback{display:grid}
@keyframes fm-empty-bot-in{from{opacity:0;transform:translateY(6px) scale(.92)}to{opacity:1;transform:none}}
.fm-root[data-theme="dark"] .fm-empty-bot{background:radial-gradient(circle at 32% 24%,rgba(255,255,255,.1),transparent 62%),var(--fm-accent-soft)}
/* 小脸定制工作台（全局设置） */
.fm-bot-studio-card .fm-card-head{flex-wrap:nowrap;align-items:flex-start}
.fm-bot-studio-card .fm-card-head>div:first-child{min-width:0;flex:1}
.fm-bot-reset{flex:none;height:30px;padding:0 10px;font-size:11.5px}
.fm-bot-studio{display:grid;grid-template-columns:minmax(168px,196px) minmax(0,1fr);gap:16px;align-items:stretch;margin-top:2px}
.fm-bot-stage{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:270px;padding:38px 14px 16px;border-radius:18px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.08));background:radial-gradient(120% 100% at 50% 0%,var(--fm-accent-soft),transparent 68%),var(--dsw-alias-bg-layer-1,#fff);overflow:visible;z-index:2;isolation:isolate}
.fm-bot-stage::before{content:'';position:absolute;left:0;right:0;bottom:0;height:65%;z-index:-1;border-radius:50%;background:radial-gradient(closest-side,var(--fm-accent-soft),transparent 72%);pointer-events:none}
.fm-bot-stage-face{position:relative;display:grid;place-items:center;width:112px;height:112px;flex:none;padding:0;border-radius:32px;border:1px solid var(--fm-accent-line);background:linear-gradient(145deg,rgba(255,255,255,.72),transparent 70%),var(--fm-accent-soft);color:inherit;font:inherit;cursor:pointer;box-shadow:0 16px 32px -24px var(--fm-accent-line),inset 0 1px 0 rgba(255,255,255,.45);transition:transform .32s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),box-shadow .32s ease,border-color .24s ease}
.fm-bot-stage-face:not(:disabled):hover{transform:translateY(-2px) rotate(-1.2deg);box-shadow:0 20px 36px -22px var(--fm-accent-line),inset 0 1px 0 rgba(255,255,255,.5)}
.fm-bot-stage-face:disabled{cursor:default}
.fm-bot-stage-face:focus-visible{outline:2px solid var(--fm-accent);outline-offset:3px}
.fm-bot-stage-face .fm-bot-face{width:96px;height:96px;filter:drop-shadow(0 8px 10px rgba(0,0,0,.08))}
.fm-bot-stage-info{position:relative;display:flex;flex-direction:column;align-items:center;gap:10px;min-width:0}
.fm-bot-stage-copy{position:relative;text-align:center;min-width:0}
.fm-bot-stage-name{font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-stage-cap{margin-top:3px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-bot-stage-states{display:flex;align-items:center;justify-content:center;gap:6px}
.fm-bot-stage-state{display:grid;place-items:center;width:34px;height:34px;border-radius:11px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 4px 10px -8px rgba(0,0,0,.2)}
.fm-bot-stage-state .fm-bot-face{width:22px;height:22px}
.fm-root[data-theme="dark"] .fm-bot-stage-face{background:linear-gradient(145deg,rgba(255,255,255,.08),transparent 70%),var(--fm-accent-soft);box-shadow:0 16px 32px -24px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.08)}
.fm-root[data-theme="dark"] .fm-bot-stage-state{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.09)}
.fm-bot-controls{display:flex;flex-direction:column;gap:16px;min-width:0}
.fm-bot-section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;min-width:0;padding-top:14px;border-top:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.07))}
.fm-bot-section:first-child{padding-top:0;border-top:0}
.fm-bot-section-head{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}
.fm-bot-section-title{display:inline-flex;align-items:center;gap:6px;flex:none;font-size:12px;font-weight:750;letter-spacing:.02em;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-section-title::before{content:'';width:4px;height:12px;border-radius:2px;background:var(--fm-accent);opacity:.75}
.fm-bot-section-hint{min-width:0;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);text-align:right}
.fm-bot-field.is-wide{grid-column:1/-1}
.fm-bot-field{display:flex;flex-direction:column;gap:7px;min-width:0}
.fm-bot-field-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}
.fm-bot-field-label{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);flex:none}
.fm-bot-field-hint{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);text-align:right}
.fm-bot-colors{display:flex;flex-wrap:wrap;gap:7px}
.fm-bot-color{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;transition:transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),border-color .2s ease,background-color .2s ease,color .2s ease}
.fm-bot-color:hover{transform:translateY(-1px);border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-color:active{transform:scale(.96)}
.fm-bot-color[aria-checked="true"]{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-color-dot{width:14px;height:14px;border-radius:5px;flex:none;background:#5574f2;box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 0 0 1px rgba(0,0,0,.06)}
.fm-bot-color-dot[data-botcolor="auto"]{background:linear-gradient(135deg,#5574f2,#806ef0 52%,#19a394)}
.fm-bot-color-dot[data-botcolor="blue"]{background:#5574f2}
.fm-bot-color-dot[data-botcolor="violet"]{background:#806ef0}
.fm-bot-color-dot[data-botcolor="teal"]{background:#19a394}
.fm-bot-color-dot[data-botcolor="amber"]{background:#d3932b}
.fm-bot-color-dot[data-botcolor="rose"]{background:#dd5f88}
.fm-bot-color-dot[data-botcolor="ink"]{background:#5f6b7d}
.fm-bot-color-dot[data-botcolor="obsidian"]{background:#14161b}
.fm-bot-color-dot[data-botcolor="emerald"]{background:#1b9a70}
.fm-bot-color-dot[data-botcolor="indigo"]{background:#4f5ed6}
.fm-bot-color-dot[data-botcolor="crimson"]{background:#d2435f}
.fm-bot-color-dot[data-botcolor="lime"]{background:#69a53b}
.fm-bot-color-dot[data-botcolor="plum"]{background:#9a4bcf}
.fm-bot-behavior-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.fm-bot-behavior-item{display:flex;flex-direction:column;gap:4px;min-width:0;padding:9px 11px 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-1,#fff);transition:transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),border-color .2s ease,background-color .2s ease,opacity .2s ease}
.fm-bot-behavior-item:hover{transform:translateY(-1px);border-color:var(--fm-accent-line)}
.fm-bot-behavior-item .fm-bot-field-head{align-items:center}
.fm-bot-behavior-item .fm-bot-field-hint{text-align:left}
.fm-bot-behavior-item[data-disabled="true"]{opacity:.6}
.fm-bot-behavior-item[data-disabled="true"]:hover{transform:none;border-color:var(--dsw-alias-border-subtle,rgba(0,0,0,.09))}
.fm-bot-placement-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.fm-bot-placement{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:38px;padding:0 9px 0 11px;border-radius:11px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-align:left;transition:transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),border-color .2s ease,background-color .2s ease,color .2s ease}
.fm-bot-placement:hover{transform:translateY(-1px);border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-placement:active{transform:scale(.98)}
.fm-bot-placement[aria-checked="true"]{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-placement-mark{width:18px;height:18px;flex:none;display:grid;place-items:center;border-radius:6px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.16));background:var(--dsw-alias-bg-layer-1,#fff);color:transparent;transition:background-color .2s ease,border-color .2s ease,color .2s ease,transform .24s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-bot-placement[aria-checked="true"] .fm-bot-placement-mark{background:var(--fm-accent);border-color:var(--fm-accent);color:#fff;transform:scale(1.04)}
.fm-root[data-theme="dark"] .fm-bot-placement-mark{border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.04)}
.fm-root[data-theme="dark"] .fm-bot-placement[aria-checked="true"] .fm-bot-placement-mark{background:var(--fm-accent);border-color:var(--fm-accent);color:#fff}
.fm-bot-bubble-switch{display:flex;align-items:center;gap:10px;min-height:34px;padding:0 11px;border-radius:11px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-bot-bubble-state{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-bot-mood-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px}
.fm-bot-mood{display:flex;align-items:center;gap:7px;height:34px;padding:0 10px;border-radius:11px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;text-align:left;transition:transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),border-color .2s ease,background-color .2s ease,color .2s ease}
.fm-bot-mood:hover:not(:disabled){transform:translateY(-1px);border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-mood:active:not(:disabled){transform:scale(.97)}
.fm-bot-mood[aria-checked="true"]{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-mood:disabled{opacity:.5;cursor:default}
.fm-bot-bubble-switch[data-disabled="true"]{opacity:.55}
.fm-bot-bubble-switch[data-disabled="true"] .fm-switch{cursor:default}
.fm-select-wrap.is-disabled .fm-select-trigger,.fm-select-trigger:disabled{opacity:.55;cursor:default}
.fm-select-wrap.is-disabled>.fm-icon{opacity:.45}
.fm-bot-mood-dot{width:8px;height:8px;flex:none;border-radius:50%;background:var(--fm-accent)}
.fm-bot-mood-dot[data-mood="warm"]{background:#f45d74}
.fm-bot-mood-dot[data-mood="gentle"]{background:#e59ab6}
.fm-bot-mood-dot[data-mood="lively"]{background:#f0aa38}
.fm-bot-mood-dot[data-mood="cool"]{background:#5f8fbf}
.fm-bot-mood-dot[data-mood="tsundere"]{background:#e8749d}
.fm-bot-mood-dot[data-mood="shy"]{background:#f0a3c2}
.fm-bot-mood-dot[data-mood="sassy"]{background:#e0604d}
.fm-bot-mood-dot[data-mood="chuuni"]{background:#7c5cff}
.fm-bot-mood-dot[data-mood="zen"]{background:#4fa88b}
.fm-bot-mood-dot[data-mood="aloof"]{background:#7c6bd6}
.fm-bot-mood-dot[data-mood="silent"]{background:#98a2b3}
.fm-bot-select-box{display:flex;min-width:0}
.fm-bot-select-box .fm-select-wrap{display:flex;width:100%;min-width:0}
.fm-bot-select-box .fm-select{width:100%;max-width:none;min-width:0;height:34px;padding:0 26px 0 10px;border-radius:10px;font-size:12px;cursor:pointer}
.fm-bot-select-box .fm-select-menu{width:100%;max-height:250px;overflow:auto}
.fm-bot-model-box{display:flex;flex-direction:column;gap:6px;min-width:0}
.fm-bot-model-box .fm-select-wrap{display:flex;width:100%;min-width:0}
.fm-bot-model-box .fm-select{width:100%;max-width:none;height:34px;padding:0 26px 0 10px;border-radius:10px;font-size:12px;cursor:pointer}
.fm-bot-model-box .fm-select-menu{width:100%;max-height:250px;overflow:auto}
.fm-bot-model-status{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);word-break:break-word}
.fm-bot-model-status[data-ok="true"]{color:color-mix(in srgb,var(--fm-fresh,#2f9d78) 82%,var(--dsw-alias-label-secondary,#57606a))}
.fm-bot-color:focus-visible,.fm-bot-placement:focus-visible,.fm-bot-mood:focus-visible,.fm-bot-reset:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-root[data-motion-buttons="off"] .fm-bot-color,.fm-root[data-motion-buttons="off"] .fm-bot-behavior-item,.fm-root[data-motion-buttons="off"] .fm-bot-placement,.fm-root[data-motion-buttons="off"] .fm-bot-stage-face,.fm-root[data-motion-buttons="off"] .fm-bot-placement-mark,.fm-root[data-motion-buttons="off"] .fm-empty-bot{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-bot-color:hover,.fm-root[data-motion-buttons="off"] .fm-bot-behavior-item:hover,.fm-root[data-motion-buttons="off"] .fm-bot-placement:hover,.fm-root[data-motion-buttons="off"] .fm-bot-stage-face:hover,.fm-root[data-motion-buttons="off"] .fm-empty:hover .fm-empty-bot{transform:none!important}
.fm-root[data-motion-cards="off"] .fm-empty-bot{animation:none!important}
@media (max-width:980px){
  .fm-bot-studio{grid-template-columns:1fr}
  .fm-bot-stage{align-self:start;min-height:188px;flex-direction:row;justify-content:flex-start;gap:14px;padding:36px 16px 14px}
  .fm-bot-stage-face{width:92px;height:92px;border-radius:26px}
  .fm-bot-stage-face .fm-bot-face{width:68px;height:68px}
  .fm-bot-stage-info{align-items:flex-start;gap:8px}
  .fm-bot-stage-copy{text-align:left}
}
@media (max-width:560px){
  .fm-bot-studio-card .fm-card-head{flex-wrap:wrap}
  .fm-bot-section{grid-template-columns:1fr}
  .fm-bot-section-head{flex-direction:column;align-items:flex-start;gap:2px}
  .fm-bot-section-hint{text-align:left}
  .fm-bot-placement-grid{grid-template-columns:1fr}
  .fm-bot-behavior-grid{grid-template-columns:1fr}
  .fm-bot-mood-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .fm-bot-field-head{flex-direction:column;align-items:flex-start;gap:2px}
  .fm-bot-behavior-item .fm-bot-field-head{flex-direction:row;align-items:center}
  .fm-bot-field-hint{text-align:left}
}
.fm-status-showcase[data-mode="kaomoji"] .fm-status-preview-label{display:inline-flex;align-items:center;justify-content:center;min-width:60px}
.fm-queue-toggle{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;width:100%;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:10px}
.fm-queue-toggle:focus-visible{outline:2px solid var(--fm-accent);outline-offset:4px}
  color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;line-height:1;white-space:nowrap;cursor:pointer;
  transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .16s var(--fm-spring)}
.fm-updates .fm-card-head{flex-wrap:wrap}
.fm-updates-head-side{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;flex:none}
.fm-announce-toggle{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:7px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap;transition:background-color .18s ease,border-color .18s ease,color .18s ease}
.fm-announce-toggle:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-announce-caret{display:inline-grid;place-items:center;transition:transform .24s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-updates[data-open="false"] .fm-announce-caret{transform:rotate(-90deg)}
.fm-updates[data-open="false"] .fm-update-row{padding-bottom:8px}
.fm-updates[data-open="false"] .fm-update-auto-row{padding-bottom:2px}
.fm-announce-root{position:fixed;inset:0;z-index:1400;display:grid;place-items:center;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:20px;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);box-sizing:border-box;overflow:auto;font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit)}
.fm-announce-root[open]{display:grid}
.fm-announce-root::backdrop{background:transparent}
.fm-announce-scrim{position:absolute;inset:0;background:rgba(15,23,42,.30);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:fm-announce-fade .2s ease both}
.fm-announce-modal{position:relative;z-index:1;display:flex;flex-direction:column;width:min(520px,100%);max-height:min(76vh,620px);box-sizing:border-box;border-radius:18px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);box-shadow:0 24px 70px -24px rgba(0,0,0,.38),0 2px 8px rgba(0,0,0,.06);font-size:13px;line-height:1.55;font-family:var(--dsh-font-family-ui,inherit);animation:fm-announce-in .34s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both;overflow:hidden}
.fm-announce-modal-head{display:flex;align-items:flex-start;gap:11px;padding:16px 16px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:linear-gradient(135deg,var(--fm-accent-soft),transparent 58%)}
.fm-announce-modal-mark{flex:none;display:inline-grid;place-items:center;width:34px;height:34px;border-radius:11px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--fm-accent-line);color:var(--fm-accent)}
.fm-announce-modal-title-wrap{min-width:0;flex:1}
.fm-announce-eyebrow{font-size:10.5px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:var(--fm-accent)}
.fm-announce-modal-title{margin:2px 0 0;font-size:15.5px;font-weight:650;line-height:1.35;overflow-wrap:anywhere}
.fm-announce-modal-hint{margin:4px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.55}
.fm-announce-close{flex:none;display:inline-grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;transition:background-color .16s ease,color .16s ease,transform .14s var(--fm-ease)}
.fm-announce-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-announce-close:active{transform:scale(.94)}
.fm-announce-modal-body{display:flex;flex-direction:column;gap:8px;padding:13px 16px;overflow-y:auto;overscroll-behavior:contain;min-height:0;flex:1 1 auto;scrollbar-gutter:stable;-webkit-overflow-scrolling:touch;outline:none}
.fm-announce-modal-body:focus-visible{outline:2px solid var(--fm-accent);outline-offset:-2px}
.fm-announce-modal-body .fm-announce-item{padding:11px 12px;flex:none}
.fm-announce-modal-body .fm-announce-item[data-current="true"]{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent-soft) 52%,var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-announce-modal-foot{display:flex;justify-content:flex-end;padding:10px 16px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-announce-modal-foot .fm-btn{min-height:30px;padding:0 14px}
@keyframes fm-announce-fade{from{opacity:0}to{opacity:1}}
@keyframes fm-announce-in{0%{opacity:0;transform:translateY(8px) scale(.96)}62%{opacity:1;transform:translateY(-1px) scale(1.012)}100%{opacity:1;transform:none}}
@media (max-width:520px){
  .fm-updates-head-side{flex-wrap:wrap;justify-content:flex-end}
  .fm-announce-toggle span:first-child{display:none}
  .fm-announce-root{padding:12px}
  .fm-announce-modal{max-height:84vh;border-radius:16px}
}
/* === 1.2.3 反馈修复：公告折叠双向动画、弹窗全量滚动、全局设置双栏平衡与按钮果冻反馈 === */
.fm-root .fm-btn,.fm-root .fm-tab,.fm-root .fm-seg button,.fm-root .fm-preset,.fm-root .fm-swatch,.fm-root .fm-announce-toggle,.fm-root .fm-switch,.fm-root .fm-queue-toggle,.fm-root .fm-hmenu-item,.fm-root .fm-hmenu-submit{-webkit-appearance:none;appearance:none}
.fm-btn,.fm-btn.fm-refresh{transform-origin:center;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .42s cubic-bezier(.34,1.56,.64,1),box-shadow .28s ease}
.fm-btn:hover:not(:disabled),.fm-btn.fm-refresh:hover:not(:disabled){transform:translateY(-2px) scale(1.025);box-shadow:0 7px 16px -10px rgba(0,0,0,.38)}
.fm-btn:active:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:translateY(1px) scaleX(1.05) scaleY(.92);box-shadow:0 1px 3px rgba(0,0,0,.1);transition-duration:.08s}
.fm-btn.primary:hover:not(:disabled){box-shadow:0 8px 18px -10px var(--fm-accent)}
.fm-tab{transition:color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-tab:active{transform:translateY(1px) scaleX(1.03) scaleY(.94);transition-duration:.08s}
.fm-seg button{display:inline-flex;align-items:center;justify-content:center;line-height:1.2;transition:background-color .18s ease,color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1),box-shadow .24s ease}
.fm-seg button:hover:not(.on):not(:disabled){transform:translateY(-1px) scale(1.025)}
.fm-seg button:active:not(:disabled){transform:translateY(1px) scaleX(1.04) scaleY(.92);transition-duration:.08s}
.fm-preset{display:inline-flex;align-items:center;justify-content:center;line-height:1.2;transition:border-color .16s ease,background-color .16s ease,color .16s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-preset:hover:not(:disabled){transform:translateY(-1px) scale(1.03)}
.fm-preset:active:not(:disabled){transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
.fm-swatch{line-height:1.2;transition:border-color .16s ease,background-color .16s ease,color .16s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-swatch:hover{transform:translateY(-1px) scale(1.025)}
.fm-swatch:active{transform:translateY(1px) scaleX(1.04) scaleY(.92);transition-duration:.08s}
.fm-announce-toggle{display:inline-flex;align-items:center;justify-content:center;line-height:1;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-announce-toggle:hover{transform:translateY(-1px) scale(1.03)}
.fm-announce-toggle:active{transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
.fm-switch{transition:background-color .18s ease,border-color .18s ease,transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-switch:hover:not(:disabled){transform:scale(1.04)}
.fm-switch:active:not(:disabled){transform:scaleX(1.06) scaleY(.93);transition-duration:.08s}
.fm-switch::after{transition:transform .36s cubic-bezier(.34,1.56,.64,1),background-color .18s ease}
.fm-queue-toggle{transition:transform .4s cubic-bezier(.34,1.56,.64,1)}
.fm-queue-toggle:active{transform:scale(.995)}
.fm-hmenu-item{transition:background-color .14s ease,color .14s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-hmenu-item:hover:not(:disabled){transform:translateX(1px)}
.fm-hmenu-item:active:not(:disabled){transform:scale(.98)}
.fm-hmenu-submit{display:inline-flex;align-items:center;justify-content:center;line-height:1;transition:transform .38s cubic-bezier(.34,1.56,.64,1),filter .16s ease}
.fm-hmenu-submit:active{transform:translateY(1px) scaleX(1.05) scaleY(.92);transition-duration:.08s}
/* === 补充优化：待整理折叠动画、公告版本时间轴、设置分区导航、下拉框与卡片/标签果冻反馈 === */
.fm-queue-collapse{display:grid;grid-template-rows:minmax(0,1fr);opacity:1;transition:grid-template-rows .34s var(--fm-spring),opacity .22s ease}
.fm-queue-collapse[data-open="false"]{grid-template-rows:minmax(0,0fr);opacity:0;pointer-events:none;overflow:hidden}
.fm-queue-collapse-inner{min-height:0;overflow:hidden}
.fm-announce-layout{display:flex;flex:1 1 auto;min-height:0;overflow:hidden}
.fm-announce-layout .fm-announce-modal-body{flex:1 1 auto;min-width:0}
.fm-announce-title-wrap{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}
.fm-announce-latest{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:999px;border:1px solid var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:650;line-height:1;white-space:nowrap}
.fm-announce-modal-body .fm-announce-item{animation:fm-rise .26s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*24ms)}
.fm-announce-rail{display:flex;flex-direction:column;gap:3px;width:64px;flex:none;padding:10px 6px;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 68%,transparent);overflow-y:auto;overscroll-behavior:contain}
.fm-announce-rail-btn{display:flex;align-items:center;gap:5px;min-height:24px;padding:3px 4px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);font:inherit;font-size:10px;line-height:1;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-announce-rail-btn:hover{background:var(--fm-accent-soft);color:var(--fm-accent);transform:translateX(-1px) scale(1.03)}
.fm-announce-rail-btn:active{transform:scaleX(1.06) scaleY(.92);transition-duration:.08s}
.fm-announce-rail-btn.is-current{background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:650}
.fm-announce-rail-dot{width:6px;height:6px;flex:none;border-radius:50%;background:currentColor;opacity:.55}
.fm-announce-rail-btn.is-current .fm-announce-rail-dot{opacity:1;box-shadow:0 0 0 2px var(--fm-accent-soft)}
.fm-announce-rail-label{overflow:hidden;text-overflow:ellipsis}
.fm-root .fm-settings .fm-card[id]{scroll-margin-top:58px}
.fm-set-nav{position:sticky;top:8px;z-index:14;display:flex;align-items:center;gap:4px;margin:0 0 12px;padding:5px 5px 7px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 82%,transparent);-webkit-backdrop-filter:blur(14px) saturate(1.1);backdrop-filter:blur(14px) saturate(1.1);box-shadow:0 8px 22px -18px rgba(0,0,0,.35);overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:var(--fm-accent-line,rgba(79,107,237,.35)) transparent;scroll-behavior:smooth}
.fm-set-nav::-webkit-scrollbar{height:5px;display:block}
.fm-set-nav::-webkit-scrollbar-track{background:transparent}
.fm-set-nav::-webkit-scrollbar-thumb{background:var(--fm-accent-line,rgba(79,107,237,.35));border-radius:99px}
.fm-set-nav::-webkit-scrollbar-thumb:hover{background:var(--fm-accent,#4f6bed)}
.fm-set-nav-link{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;height:28px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .18s ease,color .18s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-set-nav-link .fm-icon{color:var(--fm-accent);opacity:.82}
.fm-set-nav-link:hover{background:var(--fm-accent-soft);color:var(--fm-accent);transform:translateY(-1px)}
.fm-set-nav-link:active{transform:translateY(1px) scaleX(1.04) scaleY(.93);transition-duration:.08s}
.fm-select-wrap{position:relative;display:inline-flex;align-items:center;flex:0 1 auto;min-width:0;max-width:100%}
.fm-select-wrap>.fm-icon{position:absolute;right:9px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .34s cubic-bezier(.34,1.56,.64,1),color .18s ease}
.fm-select-wrap:hover>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) scale(1.12)}
.fm-select-wrap:focus-within>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) rotate(180deg)}
.fm-select{-webkit-appearance:none;appearance:none;-moz-appearance:none;height:32px;min-width:112px;max-width:190px;padding:0 28px 0 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 55%,var(--dsw-alias-bg-layer-1,#fff)));color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12px;font-weight:550;line-height:1.2;cursor:pointer;outline:none;text-overflow:ellipsis;box-shadow:0 1px 2px rgba(0,0,0,.03);transition:border-color .18s ease,box-shadow .22s ease,background-color .18s ease,transform .38s cubic-bezier(.34,1.56,.64,1)}
.fm-select:hover{border-color:var(--fm-accent-line);transform:translateY(-1px);box-shadow:0 6px 14px -10px rgba(0,0,0,.38)}
.fm-select:active{transform:translateY(1px) scaleX(1.02) scaleY(.95);transition-duration:.08s}
.fm-select:focus-visible{border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-select option{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-projects-grid>.fm-project{transition:transform .42s cubic-bezier(.34,1.56,.64,1),border-color .18s ease,box-shadow .26s ease,background-color .18s ease}
.fm-projects-grid>.fm-project:hover{transform:translateY(-2px) scale(1.008)}
.fm-projects-grid>.fm-project:active{transform:translateY(1px) scaleX(1.022) scaleY(.965);transition-duration:.09s}
.fm-tab-ind{transition:transform .46s cubic-bezier(.34,1.56,.64,1)}
@media (max-width:520px){
  .fm-announce-rail{width:36px;padding:8px 5px}
  .fm-announce-rail-btn{justify-content:center;padding:3px}
  .fm-announce-rail-label{display:none}
  .fm-select{min-width:104px;max-width:calc(50vw - 24px);height:31px}
  .fm-set-nav{top:6px}
}
/* === 通用动效基础、统计卡阴影稳定、分段滑块、状态预览与呼吸感 === */
.fm-stats{gap:12px 10px;margin-bottom:15px}
.fm-stat{position:relative;isolation:isolate;overflow:visible;box-shadow:0 1px 2px rgba(0,0,0,.02);
  transition:transform var(--fm-dur-slow) var(--fm-spring),border-color var(--fm-dur-base) ease,background-color var(--fm-dur-base) ease,box-shadow var(--fm-dur-base) ease}
.fm-stat::before{content:'';position:absolute;inset:0;z-index:0;border-radius:inherit;pointer-events:none;background:transparent;
  box-shadow:0 2px 4px rgba(0,0,0,.025),0 18px 34px -24px rgba(0,0,0,.32);opacity:0;
  transition:opacity var(--fm-dur-slow) var(--fm-ease-out)}
.fm-stat>*{position:relative;z-index:1}
.fm-stat:hover{transform:translateY(-2px);box-shadow:0 1px 2px rgba(0,0,0,.02);
  border-color:color-mix(in srgb,var(--fm-accent) 28%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)))}
.fm-stat:hover::before{opacity:.78}
.fm-seg{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0;padding:3px;overflow:hidden;isolation:isolate}
.fm-seg-ind{position:absolute;left:3px;top:3px;bottom:3px;width:calc((100% - 6px) / var(--fm-seg-count,2));z-index:0;pointer-events:none;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 2px 8px -2px rgba(0,0,0,.16),0 1px 1px rgba(0,0,0,.04);
  transform:translateX(calc(var(--fm-seg-index,0) * 100%));transition:transform var(--fm-dur-slow) var(--fm-spring-pop)}
.fm-seg button{position:relative;z-index:1;min-width:0;padding:3px 12px;background:transparent!important;box-shadow:none!important;
  transition:color var(--fm-dur-fast) ease,transform var(--fm-dur-base) var(--fm-spring)}
.fm-seg button.on{color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-seg button:hover{transform:none}
.fm-seg button:active{transform:scale(.94);transition-duration:.08s}
.fm-status-preview-pill{min-width:106px}
.fm-status-preview-label{display:inline-flex;align-items:center;justify-content:center;min-width:60px;min-height:18px}
.fm-status-preview-label-in{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;animation:fm-status-label-in .34s var(--fm-spring) both}
@keyframes fm-status-label-in{0%{opacity:0;transform:translateY(4px) scale(.82)}58%{opacity:1;transform:translateY(-1px) scale(1.08)}100%{opacity:1;transform:none}}
.fm-status-copy-stack{display:grid;margin-top:2px}
.fm-status-copy-stack>.fm-status-preview-sub{grid-area:1/1;margin-top:0;opacity:0;transform:translateY(4px);pointer-events:none;
  transition:opacity var(--fm-dur-base) ease,transform var(--fm-dur-base) var(--fm-spring-soft)}
.fm-status-copy-stack>.fm-status-preview-sub.is-on{opacity:1;transform:none;pointer-events:auto}
/* 轻量呼吸感：仅用于在线图标、待整理数量与最新标记 */
.fm-hero-icon{position:relative;isolation:isolate}
.fm-hero-icon::after{content:'';position:absolute;inset:-3px;z-index:-1;border-radius:14px;pointer-events:none;
  background:var(--fm-accent-soft);opacity:.55;animation:fm-ambient-halo 4.8s ease-in-out infinite}
.fm-announce-latest{animation:fm-ambient-glow 4.4s ease-in-out infinite}
@keyframes fm-ambient-halo{0%,100%{opacity:.35;transform:scale(.94)}50%{opacity:.85;transform:scale(1.04)}}
@keyframes fm-ambient-glow{0%,100%{box-shadow:0 0 0 0 rgba(217,154,43,0)}50%{box-shadow:0 0 0 3px rgba(217,154,43,.12)}}
/* 历史快照、差异对比与回滚 */
.fm-btn.danger{color:var(--fm-tone-danger-ink,#b84f4f);border-color:color-mix(in srgb,var(--fm-tone-danger,#b84f4f) 34%,transparent);background:color-mix(in srgb,var(--fm-tone-danger,#b84f4f) 9%,transparent)}
.fm-btn.danger:hover:not(:disabled){border-color:color-mix(in srgb,var(--fm-tone-danger,#b84f4f) 52%,transparent);background:color-mix(in srgb,var(--fm-tone-danger,#b84f4f) 15%,transparent)}
.fm-history-skeleton{display:flex;flex-direction:column;gap:8px;padding:4px 0}
.fm-hist-list{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.fm-hist-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:11px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);
  transition:border-color var(--fm-dur-fast) ease,background-color var(--fm-dur-fast) ease,box-shadow var(--fm-dur-base) ease}
.fm-hist-row:hover{border-color:var(--fm-accent-line);box-shadow:0 6px 16px -14px rgba(0,0,0,.3)}
.fm-hist-row.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft)}
.fm-hist-row-main{display:flex;flex-wrap:wrap;align-items:center;gap:4px 9px;min-width:0;flex:1}
.fm-hist-reason{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-hist-time{font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-hist-row-detail{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hist-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-hist-detail{margin-top:12px}
.fm-hist-note{margin-bottom:10px}
.fm-hist-warning{margin:0 0 10px}
.fm-hist-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:0 0 9px;padding:8px 10px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);box-sizing:border-box}
.fm-hist-retention{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.fm-hist-retention-label{font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap}
.fm-hist-retention .fm-select{height:28px;font-size:11.5px}
.fm-hist-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.fm-hist-actions .fm-btn{min-height:28px;padding:0 9px;font-size:11.5px}
.fm-hist-summary{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 10px}
.fm-hist-summary-chip{display:inline-flex;align-items:center;height:21px;padding:0 7px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  color:var(--dsw-alias-label-secondary,#57606a);font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-hist-summary-chip.is-added{background:rgba(48,164,108,.12);color:#237a50}
.fm-hist-summary-chip.is-changed{background:rgba(217,154,43,.13);color:#986510}
.fm-hist-summary-chip.is-removed{background:rgba(194,107,107,.12);color:#a34c4c}
.fm-hist-changes{display:flex;flex-direction:column;gap:9px}
.fm-hist-change{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-hist-change-head{display:flex;align-items:center;gap:6px;padding:6px 9px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-hist-status{display:inline-flex;align-items:center;height:18px;padding:0 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-1,#fff);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));color:var(--dsw-alias-label-secondary,#57606a);font-size:10px;font-weight:600;white-space:nowrap}
.fm-hist-status[data-status="added"]{color:#237a50;border-color:rgba(48,164,108,.28)}
.fm-hist-status[data-status="changed"]{color:#986510;border-color:rgba(217,154,43,.3)}
.fm-hist-status[data-status="removed"]{color:#a34c4c;border-color:rgba(194,107,107,.28)}
.fm-hist-change-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hist-diff{margin:0;padding:8px 9px;max-height:280px;overflow:auto;font-family:var(--fm-font-code);
  font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hist-line{padding:0 3px;border-radius:3px}
.fm-hist-line-add{background:rgba(48,164,108,.11);color:#1e7a4d}
.fm-hist-line-del{background:rgba(194,107,107,.11);color:#a34c4c}
.fm-hist-line-same{color:var(--dsw-alias-label-tertiary,#8b949e)}
/* 跨项目用户习惯管理 */
.fm-habits-manager{margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-habits-manager-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.fm-habits-manager-info{min-width:0}
.fm-habits-manager-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-habits-editor{margin-top:9px}
.fm-habits-textarea{min-height:132px;line-height:1.65;font-size:11.5px;resize:vertical}
.fm-habits-editor-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;flex-wrap:wrap}
.fm-root[data-motion-cards="off"] .fm-hero-icon::after,
.fm-root[data-motion-cards="off"] .fm-announce-latest,.fm-root[data-motion-cards="off"] .fm-bot-face,
.fm-root[data-motion-cards="off"] .fm-status-preview-label-in{animation:none!important}
.fm-root[data-motion-cards="off"] .fm-stat::before,.fm-root[data-motion-cards="off"] .fm-status-copy-stack>.fm-status-preview-sub{transition:none!important}
.fm-root[data-motion-buttons="off"] .fm-tab,.fm-root[data-motion-buttons="off"] .fm-seg button,
.fm-root[data-motion-buttons="off"] .fm-preset,.fm-root[data-motion-buttons="off"] .fm-swatch,
.fm-root[data-motion-buttons="off"] .fm-announce-toggle,.fm-root[data-motion-buttons="off"] .fm-queue-toggle,
.fm-root[data-motion-buttons="off"] .fm-hmenu-item,.fm-root[data-motion-buttons="off"] .fm-hmenu-submit,
.fm-root[data-motion-buttons="off"] .fm-set-nav-link,.fm-root[data-motion-buttons="off"] .fm-announce-rail-btn,
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project,.fm-root[data-motion-buttons="off"] .fm-tab-ind,
.fm-root[data-motion-buttons="off"] .fm-seg-ind,.fm-root[data-motion-buttons="off"] .fm-select{transition:none!important;transform:none!important}
.fm-root[data-motion-buttons="off"] .fm-seg-ind{transform:translateX(calc(var(--fm-seg-index,0) * 100%))!important}
.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:hover,.fm-root[data-motion-buttons="off"] .fm-projects-grid>.fm-project:active{transform:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-hmenu *,.fm-onboard *,.fm-toast,.fm-toast *,.fm-hbtn-label-in,.fm-announce-root *,.fm-seg button,.fm-seg-ind,.fm-preset,.fm-announce-toggle,.fm-swatch,.fm-tab,.fm-switch,.fm-switch::after,.fm-select,.fm-set-nav-link,.fm-announce-rail-btn,.fm-queue-collapse,.fm-projects-grid>.fm-project,.fm-tab-ind,.fm-status-preview-label-in,.fm-status-copy-stack>.fm-status-preview-sub,.fm-stat::before,.fm-hero-icon::after,.fm-announce-latest{animation:none!important;transition:none!important}
  .fm-hbtn:hover,.fm-hbtn:active,.fm-btn:hover:not(:disabled),.fm-btn:active:not(:disabled),.fm-projects-grid>.fm-project:hover,.fm-projects-grid>.fm-project:active,.fm-stat:hover,.fm-seg button:hover,.fm-seg button:active,.fm-preset:hover,.fm-preset:active,.fm-announce-toggle:hover,.fm-announce-toggle:active,.fm-swatch:hover,.fm-swatch:active,.fm-tab:active,.fm-switch:hover,.fm-switch:active,.fm-select:hover,.fm-select:active,.fm-set-nav-link:hover,.fm-set-nav-link:active,.fm-announce-rail-btn:hover,.fm-announce-rail-btn:active{transform:none!important}
}
/* === 反馈修复：全局习惯归位、圆角下拉菜单、刷新反馈、文字切换与开关对齐 === */
.fm-settings [id]{scroll-margin-top:58px}
.fm-set-subsection{margin-top:2px}
.fm-set-group-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-set-group-title{display:inline-flex;align-items:center;gap:6px;min-width:0}
.fm-set-group-title .fm-icon{color:var(--fm-accent);flex:none}
/* 自定义下拉：圆角菜单项替代原生 select 的方形弹层 */
.fm-select-menu-wrap{position:relative;vertical-align:middle}
.fm-select-trigger{display:inline-flex;align-items:center;justify-content:flex-start;gap:8px;text-align:left}
.fm-select-value{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-select-value-text{min-width:0;overflow:hidden;text-overflow:ellipsis}
.fm-select-option-main{display:inline-flex;align-items:center;gap:7px;min-width:0}
.fm-select-swatch{width:14px;height:14px;flex:none;border-radius:5px;box-shadow:inset 0 1px 0 rgba(255,255,255,.32),0 0 0 1px rgba(0,0,0,.08)}
.fm-select-menu-wrap:not(.is-open)>.fm-icon{transform:translateY(-50%)}
.fm-select-menu-wrap.is-open>.fm-icon{color:var(--fm-accent);transform:translateY(-50%) rotate(180deg)}
.fm-select-menu{position:absolute;top:calc(100% + 6px);left:0;right:auto;z-index:30;display:flex;flex-direction:column;gap:2px;
  min-width:100%;width:max-content;max-width:min(260px,78vw);max-height:min(280px,56vh);overflow:auto;padding:5px;box-sizing:border-box;
  border-radius:13px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff);
  box-shadow:0 18px 36px -16px rgba(0,0,0,.34),0 3px 10px rgba(0,0,0,.06);transform-origin:top left;
  animation:fm-select-menu-in .22s var(--fm-spring) both;overscroll-behavior:contain}
@keyframes fm-select-menu-in{from{opacity:0;transform:translateY(-6px) scale(.95)}to{opacity:1;transform:none}}
.fm-select-option{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:32px;padding:6px 9px;box-sizing:border-box;
  border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12px;font-weight:600;
  line-height:1.3;text-align:left;white-space:nowrap;cursor:pointer;
  transition:background-color .15s ease,color .15s ease,transform .28s var(--fm-spring)}
.fm-select-option-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.fm-select-option:hover,.fm-select-option.is-active{background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-select-option.is-selected{color:var(--fm-accent)}
.fm-select-option.is-selected .fm-icon{color:var(--fm-accent);flex:none}
.fm-select-option:active{transform:scale(.98);transition-duration:.08s}
/* 刷新按钮：标签交叉淡入、忙碌时禁用回弹，转圈动画稳定可见 */
.fm-btn-stack>span{opacity:0;transform:translateY(5px);visibility:visible;
  transition:opacity .16s ease,transform .24s var(--fm-spring)}
.fm-btn-stack>span.on{opacity:1;transform:none}
.fm-btn.fm-refresh:disabled,.fm-btn.fm-refresh:disabled:hover,.fm-btn.fm-refresh:disabled:active{transform:none!important;box-shadow:none!important;
  transition:background-color .18s ease,border-color .18s ease,color .18s ease}
.fm-btn.fm-refresh .fm-icon-btn{transform-origin:50% 50%}
@keyframes fm-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.fm-spinning .fm-icon-btn{animation:fm-spin .72s linear infinite;will-change:transform;transition:none}
/* 文本切换与按压：统一正圆角缩放，避免非等比挤压和字重变化造成整行抖动 */
.fm-main.fm-anim{animation:fm-tab-panel-in .3s cubic-bezier(.2,.78,.25,1) both}
@keyframes fm-tab-panel-in{from{opacity:0;transform:translateY(10px) scale(.995)}to{opacity:1;transform:none}}
@keyframes fm-view-in{from{opacity:0;transform:translateY(8px) scale(.996)}to{opacity:1;transform:none}}
.fm-tab,.fm-tab.on{font-weight:600}
.fm-tab:active{transform:none}
.fm-seg button,.fm-seg button.on{font-weight:600}
.fm-seg button:active:not(:disabled){transform:scale(.97)}
.fm-preset,.fm-preset.on{font-weight:600}
.fm-preset:active:not(:disabled){transform:scale(.97)}
.fm-swatch,.fm-swatch.on{font-weight:600}
.fm-swatch:active{transform:scale(.97)}
.fm-announce-toggle:active{transform:scale(.97)}
.fm-set-nav-link:active{transform:scale(.97)}
.fm-announce-rail-btn,.fm-announce-rail-btn.is-current{font-weight:600}
.fm-announce-rail-btn:active{transform:scale(.97)}
.fm-btn:hover:not(:disabled),.fm-btn.fm-refresh:hover:not(:disabled){transform:translateY(-1px) scale(1.015);box-shadow:0 7px 16px -10px rgba(0,0,0,.38)}
.fm-btn:active:not(:disabled),.fm-btn.fm-refresh:active:not(:disabled){transform:translateY(1px) scale(.97);box-shadow:0 1px 3px rgba(0,0,0,.1);transition-duration:.08s}
.fm-select:active{transform:translateY(1px) scale(.98)}
.fm-status-preview-pill{min-width:106px}
.fm-status-preview-label{width:60px;min-width:60px;flex:none;overflow:hidden}
@keyframes fm-hbtn-label-in{0%{opacity:0;transform:translateY(3px)}100%{opacity:1;transform:none}}
@keyframes fm-status-label-in{0%{opacity:0;transform:translateY(3px)}100%{opacity:1;transform:none}}
/* 开关白点与分段滑块垂直居中 */
.fm-switch{box-sizing:border-box}
.fm-switch::after{box-sizing:border-box;border-radius:999px;top:50%;left:2px;margin-top:-8.5px}
.fm-switch[aria-checked="true"]::after{transform:translateX(17px)}
.fm-seg{box-sizing:border-box;align-items:stretch}
.fm-seg-ind{box-sizing:border-box;top:3px;bottom:3px}
.fm-root[data-motion-buttons="off"] .fm-select-menu{animation:none!important}
.fm-root[data-motion-buttons="off"] .fm-select-option{transition:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-select-menu,.fm-select-option,.fm-btn-stack>span{animation:none!important;transition:none!important}
  .fm-select-option:active,.fm-select:active{transform:none!important}
}
/* 裁切修复：滚动容器对称留白，分段滑块不再被父层裁边 */
.fm-root{overflow-x:hidden}
.fm-wrap{width:100%;box-sizing:border-box}
.fm-seg,.fm-tabs{overflow:visible}
.fm-projects-grid{padding:6px 8px 8px!important;margin:-4px -8px -8px!important;scrollbar-width:thin}
.fm-side,.fm-outline-list{scrollbar-width:none;-ms-overflow-style:none}
.fm-side::-webkit-scrollbar,.fm-outline-list::-webkit-scrollbar{display:none}
.fm-projects-grid>.fm-project-shell{position:relative;display:flex;min-width:0}
.fm-projects-grid>.fm-project-shell>.fm-project{display:flex;flex-direction:column;align-items:stretch;gap:4px;width:100%;padding:12px 38px 11px 13px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:linear-gradient(155deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,var(--dsw-alias-bg-layer-1,#fff)));
  box-shadow:0 1px 2px rgba(0,0,0,.015);animation:fm-rise .3s var(--fm-ease) backwards;animation-delay:calc(var(--fm-i,0)*16ms);
  transition:transform .22s var(--fm-spring),border-color .18s ease,box-shadow .22s ease,background-color .18s ease}
.fm-projects-grid>.fm-project-shell:hover>.fm-project,.fm-projects-grid>.fm-project-shell:focus-within>.fm-project{transform:translateY(-2px);border-color:var(--fm-accent-line);box-shadow:0 12px 26px -20px rgba(0,0,0,.48);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-projects-grid>.fm-project-shell>.fm-project:active{transform:translateY(0) scale(.994)}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="attention"]{border-color:rgba(217,154,43,.32);background:linear-gradient(155deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 52%)}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-main{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;flex:1;padding-right:0}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-title{font-size:13px;font-weight:650;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-item-side{display:inline-flex;align-items:center;gap:4px;flex:none;margin-top:1px}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-project-path{display:block;padding:0 0 0 15px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-projects-grid>.fm-project-shell>.fm-project .fm-project-meta{display:flex;flex-wrap:wrap;gap:3px 8px;padding:2px 0 0 15px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="ready"] .fm-orb{background:var(--fm-accent);box-shadow:0 0 0 2px var(--fm-accent-soft);border:0}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="attention"] .fm-orb{background:#c08a2e;box-shadow:0 0 0 2px rgba(217,154,43,.18);border:0}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="missing"] .fm-orb{background:transparent;border:1.5px dashed var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="disabled"] .fm-orb,.fm-projects-grid>.fm-project-shell>.fm-project[data-state="empty"] .fm-orb{background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-projects-grid>.fm-project-shell>.fm-project[data-state="error"] .fm-orb{background:var(--dsw-alias-state-error-primary,#cf222e);box-shadow:0 0 0 2px rgba(207,34,46,.14);border:0}
.fm-project-remove{position:absolute;top:6px;right:6px;z-index:2;width:24px;height:24px;padding:0;display:grid;place-items:center;border:1px solid transparent;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;opacity:0;transform:scale(.94);
  transition:opacity .16s ease,transform .18s var(--fm-spring),color .16s ease,border-color .16s ease,background-color .16s ease}
.fm-project-shell:hover .fm-project-remove,.fm-project-shell:focus-within .fm-project-remove{opacity:1;transform:translateY(-2px)}
.fm-project-remove:hover{color:var(--dsw-alias-state-error-primary,#cf222e);border-color:rgba(207,34,46,.22);background:rgba(207,34,46,.06)}
.fm-project-remove:active{transform:scale(.92)}
@media (hover:none){.fm-project-remove{opacity:.78;transform:none}}
/* 设置导航定位后的边框闪烁 */
.fm-card.fm-set-flash{border-color:var(--fm-accent-line)!important;box-shadow:0 0 0 3px var(--fm-accent-soft),0 12px 30px -24px rgba(0,0,0,.42)!important}
/* 历史差异展开/收起过渡 */
.fm-hist-detail-wrap{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;pointer-events:none;overflow:hidden;transition:grid-template-rows .34s var(--fm-spring),opacity .22s ease,padding .22s ease,visibility 0s linear .34s}
.fm-hist-detail-wrap[data-open="true"]{grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;pointer-events:auto;overflow:visible;transition:grid-template-rows .34s var(--fm-spring),opacity .22s ease,padding .22s ease,visibility 0s linear 0s}
.fm-hist-detail-inner{min-height:0;overflow:hidden}
.fm-hist-detail-inner>.fm-hist-detail{margin-bottom:0}
.fm-root[data-motion-cards="off"] .fm-hist-detail-wrap{transition:none}
/* 概览：流线直接接在分类节点之间，跟随节点滚动与伸缩，不再用独立绝对定位 SVG 覆盖层 */
.fm-flow-card{overflow:hidden}
.fm-cat-flow{position:relative;margin:2px -4px 0;padding:2px 0 0;isolation:isolate;--fm-cat-gap:clamp(16px,3.2vw,42px)}
.fm-cat-rail{position:relative;z-index:1;display:flex;gap:var(--fm-cat-gap);overflow-x:auto;overflow-y:visible;padding:8px 12px 10px;scrollbar-width:none}
.fm-cat-rail::-webkit-scrollbar{display:none}
.fm-cat-node{flex:1 1 188px;max-width:270px;background:var(--dsw-alias-bg-layer-1,#fff);position:relative;z-index:1}
.fm-cat-node:hover{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 10px 22px -15px rgba(0,0,0,.38)}
.fm-cat-node::before{content:'';position:absolute;left:calc(100% + 1px);top:50%;width:calc(var(--fm-cat-gap) - 2px);height:1px;transform:translateY(-50%);pointer-events:none;
  background:linear-gradient(90deg,color-mix(in srgb,var(--fm-accent) 12%,transparent),color-mix(in srgb,var(--fm-accent) 36%,transparent) 50%,color-mix(in srgb,var(--fm-accent) 12%,transparent))}
.fm-cat-node::after{content:'';position:absolute;left:calc(100% + 1px);top:50%;width:calc(var(--fm-cat-gap) - 2px);height:2px;transform:translateY(-50%);pointer-events:none;border-radius:999px;opacity:.72;
  background-image:repeating-linear-gradient(90deg,var(--fm-accent) 0 6px,transparent 6px 15px);background-size:15px 100%;animation:fm-stream-dash 2.4s linear infinite}
.fm-cat-node:last-child::before,.fm-cat-node:last-child::after{display:none}
.fm-cat-flow[data-animated="false"] .fm-cat-node::after{animation:none}
.fm-cat-flow.is-pulsing .fm-cat-node::before{animation:fm-cat-burst 1.15s var(--fm-ease) both}
.fm-cat-flow.is-pulsing .fm-cat-node{animation:fm-cat-node-glow 1.05s var(--fm-ease) both}
@keyframes fm-stream-dash{from{background-position-x:0}to{background-position-x:15px}}
@keyframes fm-cat-burst{0%{opacity:.55;box-shadow:none}35%{opacity:1;box-shadow:0 0 7px 1px var(--fm-accent-soft)}100%{opacity:.55;box-shadow:none}}
@keyframes fm-cat-node-glow{0%{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}40%{border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft)}100%{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}}
/* 神经流（全局只读展示页） */
  background:linear-gradient(155deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 66%);color:inherit;font:inherit;text-align:left;cursor:pointer;
  transition:border-color .18s ease,transform .18s var(--fm-spring),box-shadow .18s ease}
  background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;position:relative;
  transition:border-color .16s ease,color .16s ease,transform .18s var(--fm-spring),box-shadow .16s ease}
  background-image:repeating-linear-gradient(90deg,var(--fm-accent) 0 6px,transparent 6px 15px);background-size:15px 100%;animation:fm-stream-dash 2.4s linear infinite}
@container fm (max-width:640px){
}
/* 规则卡片（概览内展示与编辑） */
.fm-rules-card .fm-rule-tabs{display:inline-flex;gap:3px;padding:3px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-rule-tabs button{border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;padding:4px 9px;cursor:pointer}
.fm-rule-tabs button.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);font-weight:650;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.fm-rule-preview{margin:0;padding:10px 12px;height:180px;min-height:180px;max-height:180px;box-sizing:border-box;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:var(--fm-font-code);font-size:11.5px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-rule-edit-area{margin:0;height:180px;min-height:180px;max-height:180px;resize:none;box-sizing:border-box;font-family:var(--fm-font-code);font-size:11.5px;line-height:1.65}
.fm-rule-reveal{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;pointer-events:none;overflow:hidden;margin-top:0;
  transition:grid-template-rows .32s var(--fm-spring),opacity .2s ease,margin-top .32s var(--fm-spring),visibility 0s linear .32s}
.fm-rule-reveal[data-open="true"]{grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;pointer-events:auto;overflow:visible;margin-top:8px;
  transition:grid-template-rows .32s var(--fm-spring),opacity .2s ease,margin-top .32s var(--fm-spring),visibility 0s linear 0s}
.fm-rule-reveal-inner{min-height:0;overflow:hidden}
.fm-rule-reveal .fm-rule-empty{height:180px;box-sizing:border-box;display:flex;align-items:center}
.fm-rule-actions{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}
.fm-rule-head-actions{flex:none;display:inline-flex;align-items:center;gap:8px}
.fm-rule-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;flex-wrap:wrap}
.fm-rule-empty{padding:14px 12px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.16));background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;line-height:1.55}
.fm-rule-meta-line{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);margin-top:4px}
/* 本地注入预览 */
.fm-inject-card .fm-inject-body{margin-top:4px}
.fm-inject-pre{margin:8px 0 0;padding:10px 12px;max-height:250px;overflow:auto;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));font-family:var(--fm-font-code);font-size:11.5px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-inject-empty{padding:12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;line-height:1.55}
.fm-inject-meta{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:8px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11px;line-height:1.5}
.fm-inject-warn{color:#9a6714}
/* 项目级记忆节律 / 衰退与整理提醒 */
.fm-decay{display:flex;flex-direction:column;padding:10px 12px;margin-bottom:12px;border-radius:13px;
  border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff);box-sizing:border-box;
  transition:border-color .2s ease,background-color .2s ease}
.fm-decay.is-overdue{border-color:rgba(217,154,43,.34);background:linear-gradient(135deg,rgba(217,154,43,.075),var(--dsw-alias-bg-layer-1,#fff) 58%)}
.fm-decay-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;width:100%;min-width:0}
.fm-decay-main{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 240px}
.fm-decay-icon{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-decay.is-overdue .fm-decay-icon{background:rgba(217,154,43,.14);color:#b7791f}
.fm-decay-text{min-width:0}
.fm-decay-title{font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328);line-height:1.4}
.fm-decay-sub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.5;margin-top:1px}
.fm-decay-side{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.fm-decay-chips{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
.fm-decay-chip{display:inline-flex;align-items:center;height:22px;padding:0 7px;border:1px solid transparent;border-radius:7px;font:inherit;font-size:10.5px;white-space:nowrap;cursor:pointer;
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-secondary,#57606a);transition:border-color .16s ease,background-color .16s ease,transform .16s var(--fm-spring),color .16s ease}
.fm-decay-chip:hover:not(:disabled){border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px)}
.fm-decay-chip:active:not(:disabled){transform:translateY(0) scale(.96)}
.fm-decay-chip:disabled{opacity:.56;cursor:default}
.fm-decay-chip.is-fading{background:rgba(217,154,43,.12);color:#9a6714}
.fm-decay-chip.is-dormant{background:rgba(139,148,158,.14);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-decay-chip[aria-expanded="true"]{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);font-weight:650}
.fm-decay-chip.is-fading[aria-expanded="true"]{border-color:rgba(217,154,43,.38);background:rgba(217,154,43,.2);color:#805610}
.fm-decay-detail{margin-top:9px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));width:100%;min-width:0}
.fm-decay-detail-label{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);margin-bottom:5px}
.fm-decay-detail-list{display:flex;flex-wrap:wrap;gap:5px}
.fm-decay-item{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));
  background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11px;line-height:1.4;cursor:pointer;text-align:left;
  transition:border-color .16s ease,color .16s ease,transform .16s var(--fm-spring)}
.fm-decay-item:hover{border-color:var(--fm-accent-line);color:var(--fm-accent);transform:translateY(-1px)}
.fm-decay-item-age{font-size:10px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-decay-detail-empty{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-decay .fm-btn{min-height:28px;padding:0 10px;font-size:11.5px;min-width:96px;justify-content:center}
.fm-hit-reason{display:inline-flex;align-items:center;height:18px;padding:0 5px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:600;white-space:nowrap}
.fm-item-age{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-item-row .fm-item-side{flex-wrap:wrap;justify-content:flex-end}
/* 写入成功脉冲 */
@keyframes fm-dot-burst{0%{box-shadow:0 0 0 3px var(--fm-accent-soft)}42%{box-shadow:0 0 0 7px var(--fm-accent-soft)}100%{box-shadow:0 0 0 3px var(--fm-accent-soft)}}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:fm-dot-pop .42s var(--fm-spring) both,fm-dot-burst .95s ease-out both}
.fm-root[data-motion="reduced"] .fm-cat-node::after,.fm-root[data-motion="reduced"] .fm-cat-flow.is-pulsing .fm-cat-node::before,.fm-root[data-motion="reduced"] .fm-cat-flow.is-pulsing .fm-cat-node{animation:none!important}
.fm-root[data-motion="reduced"] .fm-rule-reveal{transition:none}
.fm-root[data-motion="reduced"] :is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:none!important}
@media (prefers-reduced-motion:reduce){
  .fm-cat-node::after,.fm-cat-flow.is-pulsing .fm-cat-node::before,.fm-cat-flow.is-pulsing .fm-cat-node{animation:none!important}
  :is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="success"]{animation:none!important}
}
.fm-rule-btn{min-width:96px;justify-content:center}
.fm-delete-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fm-hub .fm-hero-actions{flex-wrap:wrap;justify-content:flex-end}
.fm-card-head{flex-wrap:wrap}
.fm-rules-card .fm-card-head>div:first-child{min-width:0;flex:1 1 220px}
.fm-rule-tabs{flex:none}
.fm-rule-tabs button{white-space:nowrap}
.fm-cat-rail{gap:var(--fm-cat-gap);padding:8px 12px 10px}
.fm-cat-node{flex:1 1 188px;max-width:270px}
@container fm (max-width:640px){
  .fm-cat-flow{--fm-cat-gap:12px}
  .fm-cat-rail{gap:12px;padding:8px 2px 10px}
  .fm-cat-node{flex:1 0 172px}
}
/* 项目记忆滚动责任按宿主结构自适应：有会话滚动容器时交给宿主，避免嵌套滚动吞滚轮；无宿主滚动容器时由根节点自己滚动。 */
:has(> .fm-root[data-fm-scroll="host"]){min-width:0;min-height:0}
.fm-root[data-fm-scroll="host"]{height:auto;max-height:none;min-height:0;overflow:visible;overflow-anchor:none}
.fm-root[data-fm-scroll="self"]{height:100%;max-height:none;min-height:0;overflow-y:auto;overflow-x:hidden;overflow-anchor:none}
/* 记忆写法：五种预设以卡片呈现，并实时展示当前写法的写入示例 */
.fm-style-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;width:100%;margin-top:7px}
.fm-style-option{display:flex;flex-direction:column;align-items:stretch;gap:3px;min-width:0;padding:8px 9px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,transparent);color:var(--dsw-alias-label-primary,#1f2328);text-align:left;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .18s ease,transform .26s var(--fm-spring)}
.fm-style-option:hover:not(:disabled){border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-style-option:active:not(:disabled){transform:scale(.98)}
.fm-style-option.on{border-color:var(--fm-accent-line);background:linear-gradient(145deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent-soft) 35%,transparent) 62%,transparent),var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 8px 18px -16px var(--fm-accent)}
.fm-style-option:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-style-option:disabled{opacity:.55;cursor:not-allowed}
.fm-style-head{display:flex;align-items:center;gap:6px;min-width:0;line-height:1.35}
.fm-style-dot{position:relative;flex:none;width:9px;height:9px;border-radius:50%;box-sizing:border-box;border:1.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));background:transparent;transition:background-color .16s ease,border-color .16s ease,box-shadow .16s ease}
.fm-style-option.on .fm-style-dot{border-color:var(--fm-accent);background:var(--fm-accent);box-shadow:inset 0 0 0 2px var(--dsw-alias-bg-layer-1,#fff)}
.fm-style-name{min-width:0;font-size:11.5px;font-weight:650;line-height:1.35;color:var(--dsw-alias-label-primary,#1f2328);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-style-option.on .fm-style-name{color:var(--fm-accent)}
.fm-style-desc{display:block;font-size:10.5px;line-height:1.48;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere}
.fm-style-option.on .fm-style-desc{color:var(--dsw-alias-label-secondary,#57606a)}
.fm-style-example{display:flex;align-items:baseline;gap:8px;width:100%;margin-top:8px;padding:8px 9px;border-radius:9px;border:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 48%,transparent)}
.fm-style-example-label{flex:none;font-size:9.5px;font-weight:650;letter-spacing:.05em;color:var(--dsw-alias-label-tertiary,#8b949e);text-transform:uppercase;white-space:nowrap}
.fm-style-example-text{min-width:0;font-size:10.5px;line-height:1.58;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
@container fm (max-width:360px){
  .fm-style-grid{grid-template-columns:1fr}
  .fm-style-example{flex-direction:column;gap:3px}
}
.fm-root[data-motion-buttons="off"] .fm-style-option{transition:none}
.fm-inject-card{overflow-anchor:none}
.fm-inject-card .fm-card-head>div:first-child{min-width:0;flex:1 1 180px}
.fm-inject-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;flex:none;max-width:100%}
.fm-inject-refresh{width:32px;min-width:32px;padding:0}
.fm-inject-meter{height:5px;margin-top:8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.08)) 75%,transparent);overflow:hidden}
.fm-inject-meter-fill{display:block;height:100%;border-radius:inherit;background:var(--fm-accent);transition:width .35s ease}
.fm-inject-meter.is-warn .fm-inject-meter-fill{background:var(--dsw-alias-state-warning-primary,#d29922)}
.fm-mark{padding:0 1px;border-radius:3px;background:color-mix(in srgb,var(--fm-accent) 22%,transparent);color:inherit;font-weight:650}
.fm-outline-head-side{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap}
.fm-dir-toggle-all{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-hub-clear{min-height:30px;height:30px;padding:0 9px;font-size:11px}
.fm-root[data-motion-buttons="off"] .fm-inject-meter-fill{transition:none}
.fm-hist-search-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}
.fm-hist-filter{flex:1 1 220px;max-width:480px}
.fm-hist-title-hit{display:inline-flex;align-items:center;max-width:220px;height:19px;padding:0 6px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-hist-fold-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 9px;padding:5px 7px 5px 9px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-hist-fold-note{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hist-fold-toggle{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-habits-meta{display:flex;align-items:center;gap:6px 9px;flex-wrap:wrap;min-width:0}
.fm-habits-dirty{display:inline-flex;align-items:center;height:19px;padding:0 6px;border-radius:6px;background:rgba(217,154,43,.13);color:#986510;font-size:10.5px;font-weight:600;white-space:nowrap}
.fm-habits-shortcut{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-health-risks{margin-top:8px;padding-top:8px;border-top:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-health-subtitle{font-size:11.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-risk-list{margin-top:3px;color:#9a6714}
.fm-conflicts{margin-top:10px;padding:10px;border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflicts-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.fm-conflicts-title{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-conflicts-title .fm-icon{color:#b7791f}
.fm-conflicts-count{font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-list{display:flex;flex-direction:column;gap:8px}
.fm-conflict-item{padding:9px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflict-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-kind{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;background:rgba(217,154,43,.14);color:#986510;font-weight:600}
.fm-conflict-titles{font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-conflict-line{display:flex;align-items:flex-start;gap:6px;margin-top:4px;font-size:11.5px;line-height:1.55}
.fm-conflict-badge{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:5px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10px;font-weight:700}
.fm-conflict-line code{min-width:0;padding:2px 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font-size:11.5px;white-space:pre-wrap;word-break:break-word}
.fm-conflict-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px}
.fm-conflict-actions .fm-btn{min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-conflict-edit{margin-top:7px;padding-top:7px;border-top:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-conflict-textarea{width:100%;min-height:72px;box-sizing:border-box;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11.5px;line-height:1.55;resize:vertical}
.fm-conflict-hint{margin-top:4px;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-conflict-note{margin:0 0 8px}
.fm-inject-breakdown{margin-top:8px;padding:7px 9px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.fm-inject-breakdown-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;font-size:10.5px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-inject-remaining{color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-inject-part-list{display:flex;flex-wrap:wrap;gap:5px}
.fm-inject-part{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));font-size:10.5px;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap}
.fm-inject-part.is-cut{border-color:rgba(210,153,34,.45);background:rgba(210,153,34,.10);color:#986510}
.fm-inject-part-num{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-inject-cut-note{margin-top:5px;font-size:10.5px;line-height:1.45;color:#986510}
/* 交互与视觉打磨：导航吸顶、阅读进度、可筛选统计卡与页脚回到顶部 */
.fm-tabs-anchor{display:block;width:0;height:0;padding:0;margin:0;overflow:hidden;pointer-events:none}
.fm-tabs{position:sticky;top:0;z-index:9;isolation:isolate;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 92%,transparent);
  -webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15);
  transition:border-color .2s ease,box-shadow .2s ease}
.fm-tabs[data-pinned="true"]{border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  box-shadow:0 10px 26px -16px rgba(0,0,0,.42),0 1px 2px rgba(0,0,0,.04)}
.fm-root[data-fm-tab="settings"] .fm-tabs{position:relative;top:auto}
.fm-tab-progress{position:absolute;left:9px;right:9px;bottom:1px;height:2px;border-radius:999px;pointer-events:none;z-index:2;
  background:linear-gradient(90deg,var(--fm-accent),color-mix(in srgb,var(--fm-accent) 55%,transparent));
  transform:scaleX(var(--fm-progress,0));transform-origin:left center;opacity:.9;transition:transform .12s linear}
.fm-root[data-motion="reduced"] .fm-tab-progress,.fm-root[data-motion-tabs="off"] .fm-tab-progress,.fm-root[data-motion-tabs="off"] .fm-tabs{transition:none!important}
.fm-stat .n{display:block}
.fm-stat[data-interactive="true"]{cursor:pointer;appearance:none;font:inherit;color:inherit;text-align:left;width:100%;box-sizing:border-box;margin:0}
.fm-stat[data-interactive="true"]:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-stat[data-active="true"]{border-color:var(--fm-accent-line);
  background:linear-gradient(155deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 68%);
  box-shadow:0 1px 2px rgba(0,0,0,.02),0 0 0 2px var(--fm-accent-soft)}
.fm-stat[data-active="true"] .fm-stat-icon{box-shadow:0 0 0 3px var(--fm-accent-soft)}
.fm-root[data-motion-buttons="off"] .fm-stat[data-interactive="true"]:active{transform:none!important}
/* ===== v4 visual refresh: tokens, theming, overview cards, personalization ===== */
.fm-root{
  --fm-fresh:#2f9d78;--fm-fresh-fading:#d99a2b;--fm-fresh-dormant:#98a2b3;
  --fm-fresh-soft:rgba(47,157,120,.12);--fm-fresh-warn-soft:rgba(217,154,43,.14);
}
.fm-root[data-accent="teal"]{--fm-accent:#0f8f80;--fm-accent-soft:rgba(15,143,128,.12);--fm-accent-line:rgba(15,143,128,.42)}
.fm-root[data-accent="rose"]{--fm-accent:#d4466f;--fm-accent-soft:rgba(212,70,111,.12);--fm-accent-line:rgba(212,70,111,.42)}
.fm-root[data-theme="light"]{
  color-scheme:light;
  --dsw-alias-bg-base:#ffffff;--dsw-alias-bg-layer-1:#ffffff;--dsw-alias-bg-layer-2:#f6f8fa;
  --dsw-alias-label-primary:#1f2328;--dsw-alias-label-secondary:#57606a;--dsw-alias-label-tertiary:#8b949e;
  --dsw-alias-label-primary-foreground:#ffffff;
  --dsw-alias-border-l1:rgba(15,23,42,.09);--dsw-alias-border-l2:rgba(15,23,42,.16);
  --dsw-alias-interactive-bg-hover:rgba(15,23,42,.055);
  --dsw-alias-state-business-primary:#4f6bed;--dsw-alias-state-error-primary:#cf222e;--dsw-alias-state-warning-primary:#d29922;
}
.fm-root[data-theme="dark"]{
  color-scheme:dark;
  --dsw-alias-bg-base:#0d1016;--dsw-alias-bg-layer-1:#151922;--dsw-alias-bg-layer-2:#1c2230;
  --dsw-alias-label-primary:#e9edf5;--dsw-alias-label-secondary:#a7b0c0;--dsw-alias-label-tertiary:#7f8a9d;
  --dsw-alias-label-primary-foreground:#ffffff;
  --dsw-alias-border-l1:rgba(255,255,255,.09);--dsw-alias-border-l2:rgba(255,255,255,.17);
  --dsw-alias-interactive-bg-hover:rgba(255,255,255,.07);
  --dsw-alias-state-business-primary:#7c93ff;--dsw-alias-state-error-primary:#ff6b7a;--dsw-alias-state-warning-primary:#e4b25c;
  --fm-accent:#7c93ff;--fm-accent-soft:rgba(124,147,255,.16);--fm-accent-line:rgba(124,147,255,.46);
  --fm-fresh:#4bbf98;--fm-fresh-fading:#e4b25c;--fm-fresh-dormant:#8793a8;
  --fm-fresh-soft:rgba(75,191,152,.16);--fm-fresh-warn-soft:rgba(228,178,92,.16);
  --fm-g-node:#8ea8ff;--fm-g-neutral:#64748b;--fm-graph-arrow:#64748b;--fm-graph-reference:#8ea8ff;--fm-graph-bg:#0f1420;--fm-graph-star:rgba(142,168,255,.44);--fm-graph-grid:rgba(148,163,184,.14);
}
.fm-root[data-theme="dark"] .fm-graph-canvas-wrap{border-color:rgba(148,163,184,.16);background:radial-gradient(620px 280px at 50% 0%,rgba(79,109,245,.15),transparent 72%),var(--fm-graph-bg,#0f1420);box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}
.fm-root[data-theme="dark"] .fm-graph-canvas-wrap .fm-graph-node circle{filter:drop-shadow(0 0 5px rgba(96,165,250,.25))}
.fm-root[data-theme="dark"] .fm-graph-node-label{stroke:rgba(15,20,32,.92)}
.fm-root[data-theme="dark"] .fm-graph-edge-label{stroke:rgba(15,20,32,.92)}
.fm-root[data-theme="dark"] .fm-graph-node:hover circle,.fm-root[data-theme="dark"] .fm-graph-node.is-focused circle{filter:drop-shadow(0 0 10px rgba(147,197,253,.45))}
.fm-root[data-theme="dark"][data-accent="violet"]{--fm-accent:#a79bff;--fm-accent-soft:rgba(167,155,255,.17);--fm-accent-line:rgba(167,155,255,.48)}
.fm-root[data-theme="dark"][data-accent="amber"]{--fm-accent:#e4b25c;--fm-accent-soft:rgba(228,178,92,.17);--fm-accent-line:rgba(228,178,92,.48)}
.fm-root[data-theme="dark"][data-accent="teal"]{--fm-accent:#3ec8b4;--fm-accent-soft:rgba(62,200,180,.17);--fm-accent-line:rgba(62,200,180,.48)}
.fm-root[data-theme="dark"][data-accent="rose"]{--fm-accent:#f27fa3;--fm-accent-soft:rgba(242,127,163,.17);--fm-accent-line:rgba(242,127,163,.48)}
.fm-root[data-glow="off"]{background:var(--dsw-alias-bg-base,#fff)}
.fm-root[data-glow="off"] .fm-hero{background:var(--dsw-alias-bg-layer-1,#fff)}
/* 轻量背景层：关闭后去掉页面与标题区的强调色渐变，不改任何内容与交互。 */
.fm-root[data-bg-layer="off"]{background:var(--dsw-alias-bg-base,#fff)}
.fm-root[data-bg-layer="off"] .fm-hero{background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root[data-theme="dark"] .fm-card{box-shadow:inset 0 1px 0 rgba(255,255,255,.03)}
.fm-root[data-theme="dark"] .fm-tree-watermark{opacity:.115}
.fm-root[data-theme="dark"] .fm-card:hover{box-shadow:inset 0 1px 0 rgba(255,255,255,.04),0 14px 30px -24px rgba(0,0,0,.8)}
.fm-root[data-theme="dark"] .fm-tab-ind{box-shadow:0 2px 10px rgba(0,0,0,.4)}
.fm-root[data-theme="dark"] .fm-btn:hover:not(:disabled){box-shadow:0 2px 10px rgba(0,0,0,.28)}
.fm-root[data-theme="dark"] .fm-inject-warn,.fm-root[data-theme="dark"] .fm-inject-cut-note{color:#f0c77a}
.fm-root[data-theme="dark"] .fm-inject-part.is-cut{border-color:rgba(228,178,92,.42);background:rgba(228,178,92,.14);color:#f0c77a}
.fm-root[data-theme="dark"] .fm-decay-chip.is-fading{background:rgba(228,178,92,.16);color:#f0c77a}
.fm-root[data-theme="dark"] .fm-decay-chip.is-dormant{background:rgba(135,147,168,.18);color:#c2cad8}
.fm-swatch[data-swatch="teal"] .fm-swatch-dot{--sw:#0f8f80}
.fm-swatch[data-swatch="rose"] .fm-swatch-dot{--sw:#d4466f}
.fm-accent-settings{display:grid;gap:5px;min-width:0}
.fm-contrast-readout{display:flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary,#57606a);font-size:11px;line-height:1.4}
.fm-contrast-readout.is-pass{color:var(--fm-tone-ok-ink,#0b7a5c)}
.fm-contrast-readout.is-warn{color:var(--fm-tone-warn-ink,#a35a08)}

/* Overview stat cards */
.fm-stats{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:13px;overflow:visible;border:0;border-radius:0;background:transparent;box-shadow:none}
.fm-stat{display:grid;grid-template-columns:34px minmax(0,1fr);gap:10px;align-items:center;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;background:linear-gradient(180deg,color-mix(in srgb,var(--fm-stat-c,#4f6bed) 7%,var(--dsw-alias-bg-layer-1,#fff)) 0,var(--dsw-alias-bg-layer-1,#fff) 46%);box-shadow:0 1px 2px rgba(0,0,0,.025);transition:transform .22s var(--fm-ease),border-color .18s ease,box-shadow .22s ease}
.fm-stat:first-child{border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-stat:nth-child(1){--fm-stat-c:#3d6df2}
.fm-stat:nth-child(2){--fm-stat-c:#2f9d78}
.fm-stat:nth-child(3){--fm-stat-c:#7962e6}
.fm-stat:nth-child(4){--fm-stat-c:#c07a12}
.fm-stat:hover{border-color:color-mix(in srgb,var(--fm-stat-c,#4f6bed) 40%,var(--dsw-alias-border-l1));transform:translateY(-2px);box-shadow:0 12px 24px -20px rgba(0,0,0,.45)}
.fm-stat-icon{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:color-mix(in srgb,var(--fm-stat-c,#4f6bed) 12%,transparent);color:var(--fm-stat-c,#4f6bed);border:1px solid color-mix(in srgb,var(--fm-stat-c,#4f6bed) 24%,transparent)}
.fm-stat-body{min-width:0;display:block}
.fm-stat-top{display:block;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-stat .n{margin-top:2px;font-size:22px;font-weight:700;line-height:1.15;letter-spacing:-.3px}
.fm-stat .n.small{font-size:12px;padding-top:4px;letter-spacing:0}
.fm-stat-sub{display:block;margin-top:2px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-root[data-theme="dark"] .fm-stat:nth-child(1){--fm-stat-c:#8aa2ff}
.fm-root[data-theme="dark"] .fm-stat:nth-child(2){--fm-stat-c:#5bc9a4}
.fm-root[data-theme="dark"] .fm-stat:nth-child(3){--fm-stat-c:#a99bff}
.fm-root[data-theme="dark"] .fm-stat:nth-child(4){--fm-stat-c:#e4b25c}

/* Merged health & freshness card */
.fm-hf-card{padding:0;overflow:hidden;margin-bottom:12px}
.fm-trust-notice{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 17px;background:color-mix(in srgb,var(--fm-accent-soft,#f1edff) 68%,transparent);border-bottom:1px solid color-mix(in srgb,var(--fm-accent) 18%,transparent);font-size:12px}
.fm-trust-notice.is-trusted{background:color-mix(in srgb,var(--fm-fresh-soft,#eefaf5) 72%,transparent);border-bottom-color:color-mix(in srgb,var(--fm-fresh) 18%,transparent)}
.fm-trust-copy{display:grid;gap:2px;min-width:0}.fm-trust-copy strong{font-size:12px}.fm-trust-copy span{color:var(--dsw-alias-label-secondary,#57606a);line-height:1.45}.fm-trust-notice>span{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-head{padding:15px 17px 0;margin-bottom:10px}
.fm-hf-badge{display:inline-flex;align-items:center;height:23px;padding:0 9px;border-radius:999px;font-size:11px;font-weight:650;border:1px solid transparent;white-space:nowrap}
.fm-hf-badge.is-good{background:var(--fm-fresh-soft);color:#237a58;border-color:rgba(47,157,120,.28)}
.fm-hf-badge.is-warn{background:var(--fm-fresh-warn-soft);color:#8a5a10;border-color:rgba(217,154,43,.32)}
.fm-hf-badge.is-bad{background:rgba(207,34,46,.10);color:#b4232f;border-color:rgba(207,34,46,.28)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-good{color:#74d6b2;border-color:rgba(75,191,152,.34)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-warn{color:#f0c77a;border-color:rgba(228,178,92,.36)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-bad{color:#ff9aa4;border-color:rgba(255,107,122,.36)}
.fm-hf-grid{display:grid;grid-template-columns:minmax(0,1.03fr) minmax(0,.97fr);border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-hf-grid.is-solo{grid-template-columns:minmax(0,1fr)}
.fm-hf-health{padding:15px 17px 16px;min-width:0}
.fm-hf-fresh{padding:15px 17px 16px;min-width:0;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 46%,transparent)}
.fm-hf-overview{display:flex;align-items:center;gap:14px}
.fm-hf-ring{position:relative;width:88px;height:88px;flex:none;display:grid;place-items:center}
.fm-hf-ring svg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}
.fm-hf-ring-bg{stroke:color-mix(in srgb,var(--dsw-alias-border-l2,rgba(0,0,0,.14)) 80%,transparent)}
.fm-hf-ring-val{stroke:var(--fm-fresh);stroke-linecap:round;transition:stroke-dashoffset .65s var(--fm-ease)}
.fm-hf-ring.is-warn .fm-hf-ring-val{stroke:var(--fm-fresh-fading)}
.fm-hf-ring.is-bad .fm-hf-ring-val{stroke:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-hf-ring-num{position:relative;z-index:1;display:flex;align-items:baseline;gap:2px;font-size:26px;font-weight:760;line-height:1;letter-spacing:-.5px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hf-ring-num small{font-size:10px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hf-summary{min-width:0}
.fm-hf-summary-title{font-size:14px;font-weight:700;line-height:1.35}
.fm-hf-summary-sub{margin-top:2px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-link{display:inline-flex;align-items:center;gap:3px;margin-top:6px;padding:0;border:0;background:transparent;color:var(--fm-accent);font:inherit;font-size:11.5px;font-weight:650;cursor:pointer;transition:transform .18s var(--fm-ease)}
.fm-hf-link:hover{transform:translateX(2px);text-decoration:underline}
.fm-hf-disclaimer{margin-top:6px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-health-issues{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.fm-health-issue{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12px;line-height:1.4;text-align:left;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,transform .18s var(--fm-ease)}
.fm-health-issue>span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-health-issue .fm-icon:first-child{color:var(--fm-fresh-fading)}
.fm-health-issue .fm-icon:last-child{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-health-issue:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);transform:translateX(2px)}
.fm-health-issue:active{transform:scale(.99)}
.fm-health-risks{margin-top:10px;padding:9px 10px;border-radius:10px;border:1px dashed rgba(207,34,46,.28);background:rgba(207,34,46,.05)}
.fm-root[data-theme="dark"] .fm-health-risks{border-color:rgba(255,107,122,.34);background:rgba(255,107,122,.08)}
.fm-health-subtitle{display:flex;align-items:center;gap:5px;font-size:11.5px;font-weight:650;color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-health-subtitle .fm-icon{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-health-list{margin:4px 0 0;padding-left:17px;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-health-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px}
.fm-health-actions .fm-btn{min-height:29px;padding:0 11px;font-size:12px}
.fm-hf-copy-meta{margin-top:8px;display:block}
.fm-hf-copy-meta .fm-recipient{margin-top:0;padding:7px 10px;border-radius:9px}
.fm-hf-copy-meta .fm-recipient>span{flex:1;min-width:0}
.fm-hf-copy-meta .fm-recipient .fm-help-tip{margin-left:auto}
.fm-hf-copy-meta .fm-health-hint{margin-top:0;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}

/* Freshness inside the merged card */
.fm-hf-fresh .fm-decay{margin:0;padding:0;border:0;background:transparent;box-shadow:none}
.fm-hf-fresh .fm-decay.is-overdue{background:transparent;border:0}
.fm-hf-fresh .fm-decay-main{flex:none;margin-bottom:12px}
.fm-hf-fresh .fm-decay-icon{width:30px;height:30px;border-radius:9px;background:var(--fm-fresh-soft);color:var(--fm-fresh)}
.fm-hf-fresh .fm-decay.is-overdue .fm-decay-icon{background:var(--fm-fresh-warn-soft);color:#b7791f}
.fm-hf-fresh .fm-decay-title{font-size:13.5px;font-weight:700}
.fm-fresh-body{display:grid;grid-template-columns:92px minmax(0,1fr);gap:14px;align-items:center}
.fm-fresh-donut{width:92px;height:92px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.04)}
.fm-fresh-donut-in{width:66px;height:66px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 0 0 1px var(--dsw-alias-border-l1,rgba(0,0,0,.08)),0 6px 14px -10px rgba(0,0,0,.35)}
.fm-fresh-donut-in strong{font-size:20px;line-height:1.05;font-weight:750;font-variant-numeric:tabular-nums}
.fm-fresh-donut-in small{margin-top:1px;font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-fresh-rows{display:flex;flex-direction:column;gap:8px;min-width:0}
.fm-decay-chip.fm-fresh-row{display:grid;grid-template-columns:8px 42px minmax(0,1fr) 24px 32px;align-items:center;gap:7px;width:100%;height:auto;padding:3px 4px;border-radius:7px;border:1px solid transparent;background:transparent!important;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;text-align:left;cursor:pointer;transition:background-color .16s ease,border-color .16s ease}
.fm-decay-chip.fm-fresh-row:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1,#fff)!important;border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));color:var(--dsw-alias-label-primary,#1f2328);transform:none}
.fm-decay-chip.fm-fresh-row[aria-expanded="true"]{background:var(--dsw-alias-bg-layer-1,#fff)!important;border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.fm-fresh-dot{width:8px;height:8px;border-radius:50%;background:var(--fm-fresh);flex:none}
.fm-fresh-dot[data-bucket="fading"]{background:var(--fm-fresh-fading)}
.fm-fresh-dot[data-bucket="dormant"]{background:var(--fm-fresh-dormant)}
.fm-fresh-name{font-weight:600;white-space:nowrap}
.fm-fresh-bar{height:5px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.08)) 85%,transparent);overflow:hidden}
.fm-fresh-bar i{display:block;height:100%;border-radius:inherit;background:var(--fm-fresh);transition:width .45s var(--fm-ease)}
.fm-decay-chip.fm-fresh-row.is-fading .fm-fresh-bar i{background:var(--fm-fresh-fading)}
.fm-decay-chip.fm-fresh-row.is-dormant .fm-fresh-bar i{background:var(--fm-fresh-dormant)}
.fm-fresh-count,.fm-fresh-pct{font-variant-numeric:tabular-nums;text-align:right;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-fresh-pct{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hf-fresh .fm-decay-detail{margin-top:10px;padding-top:9px}
.fm-hf-fresh .fm-decay-btn{margin-top:10px;width:100%}

/* Injection budget (always visible) */
.fm-inject-card{padding:16px 17px}
.fm-inject-card .fm-card-head{margin-bottom:10px}
.fm-inject-budget{margin-top:2px;padding:11px 12px;border-radius:12px;border:1px solid color-mix(in srgb,var(--fm-accent) 22%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));background:linear-gradient(135deg,color-mix(in srgb,var(--fm-accent) 8%,var(--dsw-alias-bg-layer-1,#fff)),var(--dsw-alias-bg-layer-2,#f6f8fa) 82%);transition:border-color .18s ease,box-shadow .22s ease}
.fm-inject-budget:hover{box-shadow:0 10px 24px -22px var(--fm-accent)}
.fm-inject-budget.is-warn{border-color:rgba(217,154,43,.4);background:linear-gradient(135deg,rgba(217,154,43,.12),var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-inject-budget-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.fm-inject-budget-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-inject-budget-title .fm-icon{color:var(--fm-accent)}
.fm-inject-budget-num{margin-left:auto;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);font-variant-numeric:tabular-nums}
.fm-inject-badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;background:var(--fm-accent);color:#fff;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}
.fm-inject-budget.is-warn .fm-inject-badge{background:#c07a12}
.fm-inject-budget .fm-inject-meter{height:9px;margin-top:9px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.08)) 88%,transparent);box-shadow:inset 0 1px 2px rgba(0,0,0,.07);overflow:hidden}
.fm-inject-budget .fm-inject-meter-fill{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--fm-accent),color-mix(in srgb,var(--fm-accent) 60%,#7cc4ff));box-shadow:0 0 12px -2px var(--fm-accent);transition:width .5s var(--fm-ease)}
.fm-inject-budget.is-warn .fm-inject-meter-fill{background:linear-gradient(90deg,#d99a2b,#e7b85c);box-shadow:none}
.fm-inject-budget-foot{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:7px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-inject-budget-left{font-weight:650;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-inject-budget-state{margin-top:6px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-inject-card .fm-inject-body{margin-top:10px}
.fm-inject-card .fm-inject-meta{margin-top:0}
.fm-inject-pre{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}

/* Category cards with colour coding */
.fm-flow-card{padding:16px 17px}
.fm-cat-flow{--fm-cat-gap:24px;margin:0 -4px}
.fm-cat-rail{gap:24px;padding:6px 6px 8px;align-items:stretch}
.fm-cat-node{--fm-cat-c:#3d6df2;flex:1 1 190px;max-width:280px;display:flex;flex-direction:column;align-items:stretch;gap:8px;padding:12px 12px 11px;border-radius:14px;border:1px solid color-mix(in srgb,var(--fm-cat-c) 30%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--fm-cat-c) 11%,var(--dsw-alias-bg-layer-1,#fff)),var(--dsw-alias-bg-layer-1,#fff) 58%);box-shadow:inset 0 3px 0 var(--fm-cat-c),0 1px 2px rgba(0,0,0,.03);overflow:hidden;transition:transform .22s var(--fm-ease),border-color .18s ease,box-shadow .24s ease}
.fm-cat-node[data-tone="1"]{--fm-cat-c:#2f9d78}
.fm-cat-node[data-tone="2"]{--fm-cat-c:#7962e6}
.fm-cat-node[data-tone="3"]{--fm-cat-c:#2388a8}
.fm-cat-node[data-tone="4"]{--fm-cat-c:#c07a12}
.fm-cat-node[data-tone="5"]{--fm-cat-c:#6b7684}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="0"]{--fm-cat-c:#8aa2ff}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="1"]{--fm-cat-c:#5bc9a4}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="2"]{--fm-cat-c:#a99bff}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="3"]{--fm-cat-c:#5bbcd8}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="4"]{--fm-cat-c:#e4b25c}
.fm-root[data-theme="dark"] .fm-cat-node[data-tone="5"]{--fm-cat-c:#9aa6b8}
.fm-cat-node::before{height:1px;background:repeating-linear-gradient(90deg,var(--dsw-alias-border-l2,rgba(0,0,0,.16)) 0 4px,transparent 4px 7px)}
.fm-cat-node:hover{background:linear-gradient(180deg,color-mix(in srgb,var(--fm-cat-c) 16%,var(--dsw-alias-bg-layer-1,#fff)),var(--dsw-alias-bg-layer-1,#fff) 62%)!important;border-color:var(--fm-cat-c);transform:translateY(-3px);box-shadow:inset 0 3px 0 var(--fm-cat-c),0 14px 24px -18px var(--fm-cat-c)}
.fm-cat-node:active{transform:translateY(-1px) scale(.99)}
.fm-cat-top{display:flex;align-items:center;justify-content:space-between;width:100%;gap:8px}
.fm-cat-icon{width:32px;height:32px;border-radius:10px;background:var(--fm-cat-c)!important;color:#fff!important;box-shadow:0 7px 14px -9px var(--fm-cat-c)}
.fm-cat-arrow{display:grid;place-items:center;width:21px;height:21px;border-radius:50%;background:color-mix(in srgb,var(--fm-cat-c) 12%,transparent);color:var(--fm-cat-c);transition:transform .22s var(--fm-ease)}
.fm-cat-node:hover .fm-cat-arrow{transform:translateX(2px)}
.fm-cat-body{display:flex;flex-direction:column;gap:2px;width:100%;min-width:0}
.fm-cat-name{font-size:13px;font-weight:700;line-height:1.35}
.fm-cat-count{text-align:left;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-cat-titles{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:34px;margin-top:3px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}

/* Recent changes + rules file merged card */
.fm-cr-card{overflow:hidden}
.fm-cr-split{display:grid;grid-template-columns:minmax(0,1.04fr) minmax(0,.96fr);gap:14px;align-items:start}
.fm-recent-pane{min-width:0;display:flex;flex-direction:column}
.fm-recent-list{display:flex;flex-direction:column;gap:6px;max-height:286px;overflow:auto;padding-right:2px;scrollbar-width:thin}
.fm-recent-item{display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid transparent;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;text-align:left;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,transform .18s var(--fm-ease)}
.fm-recent-item:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);transform:translateX(3px)}
.fm-recent-item:active{transform:translateX(1px) scale(.995)}
.fm-recent-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-border-l2,rgba(0,0,0,.16));flex:none}
.fm-recent-dot.is-new{background:var(--fm-accent);box-shadow:0 0 0 4px var(--fm-accent-soft)}
.fm-recent-body{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}
.fm-recent-title{font-size:12px;font-weight:600;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-recent-meta{min-height:14px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-recent-age{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-recent-empty{padding:20px 12px;border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.16));border-radius:10px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:11.5px;text-align:center}
.fm-rules-embed{min-width:0;display:flex;flex-direction:column;padding:12px 13px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-rules-embed .fm-card-head{margin-bottom:8px}
.fm-rules-embed .fm-rule-preview,.fm-rules-embed .fm-rule-edit-area{height:160px;min-height:160px;max-height:160px}
.fm-rules-embed .fm-rule-empty{height:150px}

/* Settings navigation and cards */
.fm-set-nav{top:6px;gap:4px;padding:5px;border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 90%,transparent);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-shadow:0 10px 24px -20px rgba(0,0,0,.45)}
.fm-set-nav-link{height:31px;padding:0 11px;border-radius:9px;font-size:11.5px;transition:background-color .18s ease,color .18s ease,box-shadow .22s ease,transform .3s var(--fm-spring-pop)}
.fm-set-nav-link[data-active="true"]{background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent) 15%,var(--dsw-alias-bg-layer-1,#fff)));color:var(--fm-accent);box-shadow:inset 0 0 0 1px var(--fm-accent-line),0 5px 12px -10px var(--fm-accent)}
.fm-set-nav-link[data-active="true"] .fm-icon{opacity:1;color:var(--fm-accent)}
.fm-settings .fm-card{border-radius:16px;padding:16px 17px}
.fm-settings-masonry{gap:14px}
#fm-set-project .fm-card-head .fm-card-title{font-size:18px;gap:9px;letter-spacing:.01em}
#fm-set-project .fm-card-head .fm-card-title .fm-icon{width:34px;height:34px;padding:8px;border-radius:11px;background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--fm-accent) 18%,transparent));box-shadow:inset 0 0 0 1px var(--fm-accent-line)}
.fm-global-appearance-note{margin:-2px 0 6px}
.fm-root[data-theme="dark"] .fm-set-nav{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#151922) 92%,transparent);box-shadow:0 12px 28px -22px rgba(0,0,0,.9)}

/* Container responsiveness for new cards */
@container fm (max-width:760px){
  .fm-hf-grid{grid-template-columns:minmax(0,1fr)}
  .fm-hf-fresh{border-left:0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-cr-split{grid-template-columns:minmax(0,1fr)}
  .fm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container fm (max-width:520px){
  .fm-stats{gap:8px}
  .fm-stat{grid-template-columns:28px minmax(0,1fr);gap:8px;padding:10px}
  .fm-stat-icon{width:28px;height:28px;border-radius:8px}
  .fm-stat .n{font-size:18px}
  .fm-stat .n.small{font-size:11px}
  .fm-stat-sub{display:none}
  .fm-hf-health,.fm-hf-fresh,.fm-hf-head{padding-left:13px;padding-right:13px}
  .fm-hf-overview{align-items:flex-start;gap:11px}
  .fm-hf-ring{width:74px;height:74px}
  .fm-hf-ring-num{font-size:22px}
  .fm-hf-summary-title{font-size:13px}
  .fm-fresh-body{grid-template-columns:78px minmax(0,1fr);gap:10px}
  .fm-fresh-donut{width:78px;height:78px}
  .fm-fresh-donut-in{width:56px;height:56px}
  .fm-fresh-donut-in strong{font-size:17px}
  .fm-decay-chip.fm-fresh-row{grid-template-columns:8px 36px minmax(0,1fr) 22px 30px;gap:5px;font-size:11px}
  .fm-inject-budget-num{margin-left:0;width:100%;order:3}
  .fm-cat-node{max-width:236px}
  .fm-cr-split{gap:10px}
  .fm-recent-age{display:none}
}
.fm-root[data-motion="reduced"] .fm-hf-ring-val,.fm-root[data-motion="reduced"] .fm-fresh-bar i,.fm-root[data-motion="reduced"] .fm-inject-budget .fm-inject-meter-fill{transition:none}
.fm-root[data-motion="reduced"] .fm-stat:hover,.fm-root[data-motion="reduced"] .fm-cat-node:hover,.fm-root[data-motion="reduced"] .fm-recent-item:hover,.fm-root[data-motion="reduced"] .fm-health-issue:hover{transform:none}
@media (prefers-reduced-motion:reduce){
  .fm-hf-ring-val,.fm-fresh-bar i,.fm-inject-budget .fm-inject-meter-fill{transition:none}
  .fm-stat:hover,.fm-cat-node:hover,.fm-recent-item:hover,.fm-health-issue:hover{transform:none}
}

/* === 1.2.19 交互与视觉修补 === */
/* 健康度：去掉分数环，改为状态徽记 */
.fm-hf-emblem{position:relative;width:88px;height:88px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:26px;
  background:linear-gradient(150deg,var(--fm-fresh-soft),color-mix(in srgb,var(--fm-fresh-soft) 58%,var(--dsw-alias-bg-layer-1,#fff)));
  color:#237a58;box-shadow:inset 0 0 0 1px rgba(47,157,120,.24),0 12px 24px -20px rgba(47,157,120,.55)}
.fm-hf-emblem.is-warn{background:linear-gradient(150deg,var(--fm-fresh-warn-soft),color-mix(in srgb,var(--fm-fresh-warn-soft) 58%,var(--dsw-alias-bg-layer-1,#fff)));color:#8a5a10;box-shadow:inset 0 0 0 1px rgba(217,154,43,.3),0 12px 24px -20px rgba(217,154,43,.5)}
.fm-hf-emblem.is-bad{background:linear-gradient(150deg,rgba(207,34,46,.13),color-mix(in srgb,rgba(207,34,46,.06) 60%,var(--dsw-alias-bg-layer-1,#fff)));color:#b4232f;box-shadow:inset 0 0 0 1px rgba(207,34,46,.26),0 12px 24px -20px rgba(207,34,46,.45)}
.fm-hf-emblem-halo{position:absolute;inset:8px;border-radius:20px;background:currentColor;opacity:.08;animation:fm-emblem-breathe 4.6s ease-in-out infinite;pointer-events:none}
.fm-hf-emblem-icon{position:relative;z-index:1;display:grid;place-items:center;width:36px;height:36px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 66%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.4)}
.fm-hf-emblem-cap{position:relative;z-index:1;font-size:10.5px;font-weight:750;letter-spacing:.04em;line-height:1.2}
.fm-root[data-theme="dark"] .fm-hf-emblem{color:#74d6b2}
.fm-root[data-theme="dark"] .fm-hf-emblem.is-warn{color:#f0c77a}
.fm-root[data-theme="dark"] .fm-hf-emblem.is-bad{color:#ff9aa4}
@keyframes fm-emblem-breathe{0%,100%{opacity:.05;transform:scale(.94)}50%{opacity:.16;transform:scale(1.04)}}

/* 规则与最近变化：右侧规则卡不再被左侧条数拉高 */
.fm-rules-embed{align-self:start}
.fm-recent-list::-webkit-scrollbar{width:6px}
.fm-recent-list::-webkit-scrollbar-thumb{border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-border-l2,rgba(0,0,0,.16)) 70%,transparent)}

/* 接手区 / 目录路径框 */
.fm-handoff-path{margin-top:10px}
.fm-tree-path{margin:2px 0 10px}
.fm-path-copy{flex:none;min-height:26px;height:26px;padding:0 8px;font-size:11px}
.fm-handoff-card .fm-pre{margin-bottom:0}

/* 目录分组折叠过渡 */
.fm-root[data-motion="reduced"] .fm-group-body,.fm-root[data-motion-cards="off"] .fm-group-body{transition:none}
.fm-root[data-motion="reduced"] .fm-group-chevron,.fm-root[data-motion-buttons="off"] .fm-group-chevron{transition:none}

/* 公告栏“继续展开” */
.fm-announce-more{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:32px;margin-top:8px;border-radius:10px;
  border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.16));background:transparent;color:var(--dsw-alias-label-secondary,#57606a);
  font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;transition:background-color .18s ease,border-color .18s ease,color .18s ease,transform .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-announce-more:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);transform:translateY(-1px)}
.fm-announce-more:active{transform:scale(.985)}
.fm-announce-popup-more{flex:none}

/* 历史：分页 + 行内差异展开 */
.fm-hist-entry{display:flex;flex-direction:column;min-width:0}
.fm-hist-entry.on .fm-hist-row{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);border-bottom-left-radius:0;border-bottom-right-radius:0}
.fm-hist-entry .fm-hist-detail-wrap{padding:8px 2px 2px}
.fm-hist-entry .fm-hist-detail-wrap[data-open="false"]{padding-top:0!important;padding-bottom:0!important}
.fm-hist-entry .fm-hist-detail-wrap[data-open="true"]{animation:fm-hist-in .3s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both}
.fm-hist-entry .fm-hist-detail{margin-top:0;padding:12px 13px;box-shadow:0 14px 30px -26px rgba(0,0,0,.45)}
.fm-hist-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin-top:12px}
.fm-hist-pager .fm-btn{min-height:30px;padding:0 12px;font-size:11.5px}
.fm-hist-pager-note{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
@keyframes fm-hist-in{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}

/* 状态按钮：文字常态为普通按钮，小脸跳出时中间槽位动态拉长，跳走后收回 */
.fm-hbtn-face{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;overflow:visible;will-change:transform,opacity}
.fm-hbtn-face.is-in{animation:fm-face-in .36s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both}
.fm-hbtn-face.is-exit{animation:fm-face-exit-right .62s cubic-bezier(.4,0,.2,1) both;pointer-events:none}
.fm-hbtn-face.is-exit-left{animation-name:fm-face-exit-left}
@keyframes fm-face-in{0%{opacity:0;transform:translateY(3px) scale(.58) rotate(-6deg)}70%{opacity:1;transform:translateY(-1px) scale(1.05) rotate(2deg)}100%{opacity:1;transform:none}}
@keyframes fm-face-exit-right{0%{opacity:1;transform:none}30%{opacity:1;transform:translate(3px,-3px) scale(1.04) rotate(6deg)}100%{opacity:0;transform:translate(9px,-5px) scale(.55) rotate(14deg)}}
@keyframes fm-face-exit-left{0%{opacity:1;transform:none}30%{opacity:1;transform:translate(-3px,-3px) scale(1.04) rotate(-6deg)}100%{opacity:0;transform:translate(-9px,-5px) scale(.55) rotate(-14deg)}}

/* 状态联动预览：文字常显 → 小脸跳出停留 → 向左右跳走 → 文字渐显 */
.fm-status-linked-demo{position:relative;display:inline-flex;align-items:center;justify-content:center;width:36px;height:22px;animation:fm-demo-slot 7.6s cubic-bezier(.2,1.16,.3,1) infinite}
@keyframes fm-demo-slot{0%,27%{width:36px}33%,47%{width:58px}53%,64%{width:36px}70%,82%{width:58px}88%,100%{width:36px}}
.fm-status-demo-text{position:absolute;inset:0;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;animation:fm-demo-text 7.6s ease-in-out infinite}
.fm-status-demo-face{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;display:inline-flex;align-items:center;justify-content:center;opacity:0;animation:fm-demo-face 7.6s cubic-bezier(.2,1.16,.3,1) infinite}
.fm-status-demo-face .fm-bot-face{width:22px;height:22px}
@keyframes fm-demo-text{
  0%,26%{opacity:1;transform:translateX(0);filter:blur(0)}
  31%{opacity:0;transform:translateX(-5px) scale(.94);filter:blur(1px)}
  33%,82%{opacity:0;transform:translateX(5px) scale(.96);filter:blur(1px)}
  88%{opacity:1;transform:translateX(0) scale(1);filter:blur(0)}
  100%{opacity:1;transform:translateX(0);filter:blur(0)}
}
@keyframes fm-demo-face{
  0%,27%{opacity:0;transform:translateY(7px) scale(.4) rotate(-10deg)}
  33%{opacity:1;transform:translateY(0) scale(1.08) rotate(3deg)}
  37%,47%{opacity:1;transform:translateY(-1px) scale(1) rotate(0)}
  52%{opacity:0;transform:translate(24px,-5px) scale(.52) rotate(26deg)}
  54%,64%{opacity:0;transform:translate(-7px,7px) scale(.4) rotate(10deg)}
  70%{opacity:1;transform:translateY(0) scale(1.08) rotate(-3deg)}
  74%,82%{opacity:1;transform:translateY(-1px) scale(1) rotate(0)}
  87%{opacity:0;transform:translate(-24px,-5px) scale(.52) rotate(-26deg)}
  90%,100%{opacity:0;transform:translateY(7px) scale(.4)}
}

/* 小脸液态：静态双层水波 + CSS 上升/平移过渡，不再逐帧拼 SVG path */
/* 头部小脸（联动按钮中间的长圆角框） */
.fm-bot-face[data-variant="header-bar"]{width:56px;height:28px;overflow:visible}
.fm-hbtn[data-botcolor] .fm-bot-face[data-variant="header-bar"]{--fm-face-color:initial}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="blue"]{--fm-face-color:#5574f2}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="violet"]{--fm-face-color:#806ef0}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="teal"]{--fm-face-color:#19a394}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="amber"]{--fm-face-color:#d3932b}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="rose"]{--fm-face-color:#dd5f88}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="ink"]{--fm-face-color:#5f6b7d}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="obsidian"]{--fm-face-color:#14161b}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="emerald"]{--fm-face-color:#1b9a70}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="indigo"]{--fm-face-color:#4f5ed6}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="crimson"]{--fm-face-color:#d2435f}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="lime"]{--fm-face-color:#69a53b}
:is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="plum"]{--fm-face-color:#9a4bcf}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="blue"]{--fm-face-color:#7f99ff}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="violet"]{--fm-face-color:#a695ff}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="teal"]{--fm-face-color:#45c9b9}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="amber"]{--fm-face-color:#e8b45e}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="rose"]{--fm-face-color:#f081a6}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="ink"]{--fm-face-color:#a7b2c3}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="obsidian"]{--fm-face-color:#30343f}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="emerald"]{--fm-face-color:#49c99c}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="indigo"]{--fm-face-color:#8e9cff}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="crimson"]{--fm-face-color:#ff7b93}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="lime"]{--fm-face-color:#9bd26a}
.fm-root[data-theme="dark"] :is(.fm-hbtn,.fm-status-preview-pill)[data-botcolor="plum"]{--fm-face-color:#c68cf0}
/* 状态圆点始终使用语义色（就绪为蓝色），不跟随小元肤色 */
.fm-bot-face[data-variant="header-bar"][data-state="success"]{animation:fm-hdr-bounce 1.5s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both}
@keyframes fm-hdr-bounce{0%{transform:translateY(0) scale(1)}30%{transform:translateY(-3px) scale(1.05,.96)}60%{transform:translateY(0) scale(.98,1.04)}100%{transform:translateY(0) scale(1)}}

/* 头部液态：整条按钮从底部化水涌满圆角框（两层旋转水波只动 transform，退场淡出） */
.fm-hbtn{position:relative;overflow:visible;isolation:isolate}
.fm-hbtn>*:not(.fm-hbtn-liquid){position:relative;z-index:1}
.fm-hbtn-liquid{display:none;position:absolute;inset:0;z-index:0;overflow:hidden;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .26s ease}
.fm-hbtn[data-display="status"] .fm-hbtn-liquid{display:block}
.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-liquid{opacity:1}
.fm-hbtn-wave{position:absolute;left:50%;top:50%;width:240%;aspect-ratio:1;border-radius:46% 54% 52% 48%/48% 44% 56% 52%;translate:-50% -50%;scale:1.24;rotate:0deg;opacity:.55;background:linear-gradient(155deg,color-mix(in srgb,var(--fm-hbtn-accent) 72%,#fff) 0%,var(--fm-hbtn-accent) 48%,color-mix(in srgb,var(--fm-hbtn-accent) 84%,#000) 100%);transform-origin:50% 50%}
.fm-hbtn-wave-a{background:color-mix(in srgb,var(--fm-hbtn-accent) 80%,#fff);opacity:.5}
.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-wave-a{animation:fm-hbtn-wave-rise .86s cubic-bezier(.24,.84,.3,1) both,fm-hbtn-wave-spin 9s linear .86s infinite}
.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-wave-b{animation:fm-hbtn-wave-rise .96s cubic-bezier(.24,.84,.3,1) .04s both,fm-hbtn-wave-spin-rev 6.4s linear .96s infinite}
@keyframes fm-hbtn-wave-rise{from{translate:-50% 86%;scale:1.02}to{translate:-50% -50%;scale:1.24}}
@keyframes fm-hbtn-wave-spin{from{rotate:0deg}to{rotate:360deg}}
@keyframes fm-hbtn-wave-spin-rev{from{rotate:0deg}to{rotate:-360deg}}
.fm-hbtn[data-liquid-fill="true"]{color:#fff;border-color:transparent}
.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-label,.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-chevron{color:#fff}
.fm-hbtn[data-liquid-fill="true"] .fm-hbtn-dot{opacity:0;transform:scale(.4);transition:opacity .3s ease,transform .3s ease}

/* 状态联动预览 pill：文字常显，小脸跳出时中间槽位动态拉长，跳走后收回 */
.fm-status-preview-pill{position:relative;overflow:visible;isolation:isolate}
.fm-status-preview-pill>*{position:relative;z-index:1}
.fm-status-preview-pill .fm-status-demo-face .fm-bot-face[data-variant="header-bar"]{width:24px;height:24px}

/* 小脸定制预览台：底部三枚小脸可点击临时切换表情，3.2 秒后自动回落 */
.fm-bot-stage-state{cursor:pointer;font:inherit;padding:0;transition:transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),border-color .18s ease,background-color .18s ease,box-shadow .22s ease}
.fm-bot-stage-state:hover{transform:translateY(-2px);border-color:var(--fm-accent-line);box-shadow:0 8px 16px -10px rgba(0,0,0,.35)}
.fm-bot-stage-state:active{transform:scale(.94)}
.fm-bot-stage-state:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-bot-stage-state.is-active{border-color:var(--fm-accent);background:var(--fm-accent-soft);box-shadow:0 0 0 3px var(--fm-accent-soft)}

/* 内容层保持在环境光效之上 */
.fm-wrap{position:relative;isolation:isolate}
.fm-wrap>*{position:relative;z-index:2}

/* 状态联动演示在减少动效时保留静态文字 */
.fm-root[data-motion="reduced"] .fm-status-linked-demo{animation:none;width:36px}
.fm-root[data-motion="reduced"] .fm-status-demo-text{animation:none;opacity:1;transform:none;filter:none}
.fm-root[data-motion="reduced"] .fm-status-demo-face{display:none}
.fm-root[data-motion="reduced"] .fm-hbtn-face.is-in,.fm-root[data-motion="reduced"] .fm-hbtn-face.is-exit{animation:none!important}
.fm-root[data-motion="reduced"] .fm-hbtn-face-slot,.fm-root[data-motion="reduced"] .fm-hbtn-label-text{transition:none!important}
.fm-root[data-motion="reduced"] .fm-hbtn-liquid{display:none!important}
.fm-root[data-motion-cards="off"] .fm-hbtn-wave{animation:none!important}
.fm-root[data-motion-cards="off"] .fm-hbtn-wave{translate:-50% -50%;scale:1.24;rotate:0deg}

/* 设置页：小脸定制独占整栏，内部控件双列铺开 */
.fm-bot-studio-card{margin-bottom:12px}
.fm-bot-studio{grid-template-columns:minmax(260px,300px) minmax(0,1fr);gap:18px}
.fm-bot-stage{gap:12px;min-height:270px;padding:38px 16px 18px}
.fm-bot-stage-info{gap:11px}

/* 记忆维护卡片的状态徽章与迁移提示 */
.fm-tidy-badge[data-on="true"]{background:var(--fm-fresh-soft);color:#237a58;border-color:rgba(47,157,120,.28)}
.fm-tidy-badge[data-on="false"]{background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-root[data-theme="dark"] .fm-tidy-badge[data-on="true"]{color:#74d6b2;border-color:rgba(75,191,152,.34)}
.fm-project-evolve-note{margin-top:6px;padding:8px 10px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}

@media (max-width:980px){
  .fm-bot-studio{grid-template-columns:1fr}
  .fm-bot-controls{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:560px){
  .fm-bot-controls{grid-template-columns:1fr}
  .fm-hf-emblem{width:74px;height:74px;border-radius:22px}
  .fm-hf-emblem-icon{width:30px;height:30px;border-radius:10px}
}
.fm-root[data-motion-buttons="off"] .fm-bot-stage-state,.fm-root[data-motion-buttons="off"] .fm-announce-more{transition:none!important}
.fm-root[data-motion-cards="off"] .fm-hf-emblem-halo,.fm-root[data-motion-cards="off"] .fm-hist-entry .fm-hist-detail-wrap[data-open="true"]{animation:none!important}

/* === 1.2.23 小脸质感、定制与性能 === */
/* 状态联动常态更紧凑：默认只是文字按钮，小脸出现时才拉长 */
.fm-hbtn[data-display="status"][data-face-on="false"]{padding:0 8px;gap:6px}
/* Grok Bot 式扁平实心身体 + 实心白眼睛；线稿仍保持描边 + 同色眼睛 */
/* 动画小脸上的 filter 会在每帧重新栅格化，改为纯色块 + 界面自身阴影 */
.fm-bot-face[data-botcolor="obsidian"],.fm-root[data-theme="dark"] .fm-bot-face[data-botcolor="obsidian"]{filter:none}
.fm-bot-stage-face .fm-bot-face{filter:none}
.fm-bot-stage-face{box-shadow:0 16px 32px -24px var(--fm-accent-line),inset 0 1px 0 rgba(255,255,255,.45),0 8px 14px -12px color-mix(in srgb,var(--fm-accent) 45%,transparent)}
/* 自定义取色器 */
.fm-bot-color-picker{position:relative;overflow:hidden}
.fm-bot-color-picker input[type="color"]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0;padding:0}
.fm-bot-color-picker.is-active{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-color-dot-custom{box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 0 0 1px rgba(0,0,0,.08)}
/* 行为卡片若为奇数个，最后一张铺满一行，避免孤零零半行 */
.fm-bot-behavior-item:last-child:nth-child(odd){grid-column:1/-1}
/* 状态联动预览：胶囊尺寸不变，文字与小脸共用中间槽位叠放，小脸弹出后原地缩小淡出 */
.fm-status-showcase[data-mode="status"] .fm-status-preview-pill{min-width:106px;gap:7px;padding:0 10px 0 11px}
.fm-status-showcase[data-mode="status"] .fm-status-preview-label{display:inline-grid;place-items:center;grid-template-columns:minmax(0,auto);width:60px;min-width:60px;height:24px;overflow:visible}
.fm-status-showcase[data-mode="status"] .fm-status-preview-label>*{grid-area:1/1}
.fm-status-showcase[data-mode="status"] .fm-status-preview-label-in{white-space:nowrap;animation:fm-status-demo-label 11.6s ease-in-out infinite}
.fm-status-showcase[data-mode="status"] .fm-status-preview-pill .fm-status-demo-face{position:static;left:auto;top:auto;margin:0;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;opacity:0;pointer-events:none;transform:translateY(4px) scale(.58);animation:fm-status-demo-pop 11.6s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) infinite}
.fm-status-showcase[data-mode="status"] .fm-status-preview-pill .fm-status-demo-face .fm-bot-face{width:24px;height:24px}
@keyframes fm-status-demo-pop{
  0%,52%{opacity:0;transform:translateY(4px) scale(.58) rotate(-6deg)}
  57%{opacity:1;transform:translateY(-1px) scale(1.08) rotate(2deg)}
  61%,82%{opacity:1;transform:none}
  89%{opacity:0;transform:translate(7px,-4px) scale(.58) rotate(12deg)}
  100%{opacity:0;transform:translateY(4px) scale(.58)}
}
@keyframes fm-status-demo-label{
  0%,52%{opacity:1;transform:none;filter:none}
  57%,86%{opacity:0;transform:translateY(-2px) scale(.92);filter:blur(1.5px)}
  95%,100%{opacity:1;transform:none;filter:none}
}
.fm-root[data-motion="reduced"] .fm-status-showcase[data-mode="status"] .fm-status-preview-pill .fm-status-demo-face{display:none!important}
.fm-root[data-motion="reduced"] .fm-status-showcase[data-mode="status"] .fm-status-preview-label-in{animation:none!important}
@media (prefers-reduced-motion:reduce){.fm-status-showcase[data-mode="status"] .fm-status-preview-pill .fm-status-demo-face{display:none!important}.fm-status-showcase[data-mode="status"] .fm-status-preview-label-in{animation:none!important}}
/* 性能：吸顶栏去掉 backdrop-filter（滚动时每帧重算背景模糊），改用接近不透明的实体底色 */
.fm-tabs,.fm-set-nav{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:color-mix(in srgb,var(--dsw-alias-bg-layer-0,#fff) 96%,transparent)!important}
/* 注入预算条：分段进度 + 去重 */
.fm-inject-meter{display:flex;height:8px;border-radius:999px;overflow:hidden;background:var(--dsw-alias-bg-layer-2,#eef1f5);margin:8px 0 6px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.03)}
.fm-inject-meter-seg{height:100%;min-width:2px;transition:flex-grow .36s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)),background-color .2s ease}
.fm-inject-meter-seg[data-part="header"]{background:#8b98ad}
.fm-inject-meter-seg[data-part="rules"]{background:#5574f2}
.fm-inject-meter-seg[data-part="handoff"]{background:#19a394}
.fm-inject-meter-seg[data-part="titles"]{background:#d3932b}
.fm-inject-meter-seg[data-part="hygiene"]{background:#dd5f88}
.fm-inject-meter-seg[data-part="all"]{background:var(--fm-accent,#5574f2)}
.fm-inject-meter-seg.is-empty{background:transparent}
.fm-inject-legend{display:flex;flex-wrap:wrap;gap:5px 10px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-inject-legend-item{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.fm-inject-legend-item.is-fixed{opacity:.82}
.fm-inject-legend-tag{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-tertiary,#8b949e);font-size:9.5px;line-height:1}
.fm-inject-fixed-note{font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-tertiary,#8b949e);font-variant-numeric:tabular-nums}
.fm-inject-legend-dot{width:7px;height:7px;border-radius:2px;flex:none}
.fm-inject-legend-item.is-cut{color:var(--dsw-alias-state-warning-primary,#b26a00);font-weight:600}
.fm-inject-pre-wrap{position:relative}
.fm-inject-pre-wrap.is-clipped:not([data-open="true"])::after{content:'';position:absolute;left:0;right:0;bottom:0;height:46px;pointer-events:none;background:linear-gradient(to bottom,transparent,var(--dsw-alias-bg-layer-1,#fff))}
.fm-inject-pre-wrap[data-open="false"] .fm-inject-pre{max-height:172px;overflow:hidden}
.fm-inject-pre-wrap[data-open="true"] .fm-inject-pre{max-height:none;overflow:visible}
.fm-inject-expand{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;gap:4px;width:100%;height:28px;margin-top:-2px;border:0;border-radius:8px;background:transparent;color:var(--fm-accent);font:inherit;font-size:11px;font-weight:650;cursor:pointer;transition:background-color .18s ease}
.fm-inject-expand:hover{background:var(--fm-accent-soft)}
.fm-inject-expand svg{transition:transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-inject-expand[data-open="true"] svg{transform:rotate(180deg)}
/* === 小脸气泡与工作室布局打磨 === */
/* 给总览英雄卡的圆脸气泡预留头顶空间，气泡不再压住卡片上边框 */
.fm-hero{padding-top:36px}
.fm-root[data-density="compact"] .fm-hero{padding-top:36px}
/* 小脸定制：左侧预览卡按内容高度收缩并在桌面端随滚动吸附，避免整列被拉成大片空白 */
@media (min-width:981px){
  .fm-bot-studio{align-items:start}
  .fm-bot-stage{position:sticky;top:12px}
}
@media (prefers-reduced-motion:reduce){
  .fm-bot-bubble{animation:none!important;transition:none!important}
}
.fm-root[data-motion="reduced"] .fm-bot-bubble{animation:none!important;transition:none!important}
/* === 设置页整块布局与检索增强（RAG）=== */
.fm-settings-stack{display:flex;flex-direction:column;gap:12px;margin-bottom:12px}
.fm-settings-stack>.fm-card{margin-bottom:0}
.fm-retrieval-card .fm-card-head{margin-bottom:10px}
.fm-retrieval-tabs{display:flex;margin:2px 0 10px}
.fm-retrieval-tabs .fm-seg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;max-width:440px}
.fm-retrieval-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;margin-top:8px}
.fm-retrieval-groups[data-tab]{grid-template-columns:minmax(0,1fr);margin-top:0}
.fm-retrieval-group{animation:fm-retrieval-tab-in .26s ease both}
@keyframes fm-retrieval-tab-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.fm-root[data-motion-cards="off"] .fm-retrieval-group{animation:none!important}
.fm-retrieval-group{min-width:0;padding:12px 13px;border-radius:13px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:linear-gradient(160deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 52%,var(--dsw-alias-bg-layer-1,#fff)))}
.fm-retrieval-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-retrieval-group-title{display:inline-flex;align-items:center;gap:6px;min-width:0;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-retrieval-group-title .fm-icon{color:var(--fm-accent);flex:none}
.fm-retrieval-desc{margin:6px 0 2px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-retrieval-note{margin:2px 0 4px;padding:7px 9px;border-radius:9px;background:var(--fm-accent-soft,rgba(85,116,242,.08));color:var(--dsw-alias-label-secondary,#57606a);font-size:11.5px;line-height:1.55}
.fm-retrieval-group .fm-set-row{padding:9px 0}
.fm-retrieval-control{display:flex;flex-direction:column;gap:7px;min-width:0}
.fm-retrieval-model-row{display:flex;align-items:center;gap:7px;min-width:0}
.fm-retrieval-model-row .fm-retrieval-input{flex:1 1 auto;min-width:0;width:100%}
.fm-retrieval-fetch{flex:none;min-height:31px;height:31px;padding:0 10px;font-size:11.5px;white-space:nowrap}
.fm-retrieval-extra{display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;min-width:0}
.fm-retrieval-link,.fm-retrieval-link-btn{display:inline-flex;align-items:center;gap:3px;border:0;padding:0;background:transparent;color:var(--fm-accent);font:inherit;font-size:11px;font-weight:600;line-height:1.4;text-decoration:none;cursor:pointer;white-space:nowrap}
.fm-retrieval-link:hover,.fm-retrieval-link-btn:hover{text-decoration:underline}
.fm-retrieval-link-btn:disabled{opacity:.5;cursor:not-allowed}
.fm-retrieval-picked{display:flex;align-items:center;gap:8px;min-width:0}
.fm-retrieval-picked-label{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-retrieval-select{position:relative;display:flex;flex:1 1 auto;min-width:0}
.fm-retrieval-select .fm-select-wrap{display:flex;width:100%;min-width:0}
.fm-retrieval-select .fm-select{width:100%;max-width:none;min-width:0;height:30px;font-size:11.5px}
.fm-retrieval-select .fm-select-menu{width:100%;max-width:100%;max-height:220px;overflow:auto}
.fm-retrieval-fetch-msg{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-retrieval-fetch-msg.is-error{color:var(--dsw-alias-state-error-primary,#cf222e)}
@media (max-width:980px){.fm-retrieval-groups{grid-template-columns:minmax(0,1fr)}}

/* === 设置页补充：仅小元定制内部使用分页标签 === */
.fm-bot-section[hidden]{display:none!important}
.fm-settings{margin-bottom:4px}
.fm-bot-tab:focus-visible{outline:2px solid var(--fm-accent);outline-offset:1px}
.fm-root[data-motion-buttons="off"] .fm-bot-tab{transition:none!important}
/* 小脸定制：内部分页 + 子分组 */
.fm-bot-tabs{position:relative;display:flex;gap:4px;padding:3px;border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.06))}
.fm-bot-tab-ind{position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 14px) / 3);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 2px rgba(0,0,0,.08),inset 0 0 0 1px var(--fm-accent-line);transform:translateX(calc(var(--fm-bot-tab-index,0) * (100% + 4px)));transition:transform .3s cubic-bezier(.22,.86,.28,1.04);pointer-events:none}
.fm-bot-tab{position:relative;z-index:1;flex:1 1 0;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:0;height:30px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;white-space:nowrap;cursor:pointer;transition:color .18s ease,transform .2s var(--fm-spring)}
.fm-bot-tab .fm-icon{color:var(--fm-accent);opacity:.7;flex:none}
.fm-bot-tab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-tab:active{transform:scale(.97)}
.fm-bot-tab[aria-selected="true"]{background:transparent;color:var(--fm-accent);box-shadow:none}
.fm-bot-tab[aria-selected="true"] .fm-icon{opacity:1}
.fm-root[data-theme="dark"] .fm-bot-tabs{background:rgba(255,255,255,.035)}
.fm-root[data-theme="dark"] .fm-bot-tab-ind{background:rgba(255,255,255,.075);box-shadow:0 1px 2px rgba(0,0,0,.3),inset 0 0 0 1px var(--fm-accent-line)}
.fm-bot-section:not([hidden]){animation:fm-bot-tab-in .28s cubic-bezier(.2,.78,.25,1) both}
@keyframes fm-bot-tab-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.fm-root[data-motion-tabs="off"] .fm-bot-tab-ind{transition:none!important}
.fm-root[data-motion-tabs="off"] .fm-bot-section:not([hidden]){animation:none!important}
.fm-bot-tab-hint{margin:-4px 2px 0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-bot-controls{gap:12px}
.fm-bot-section{display:block;padding-top:0;border-top:0}
.fm-bot-group{min-width:0;padding:11px 12px 12px;border-radius:13px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.07));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 46%,var(--dsw-alias-bg-layer-1,#fff))}
.fm-bot-group+.fm-bot-group{margin-top:10px}
.fm-bot-group-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:9px;min-width:0}
.fm-bot-group-title{display:inline-flex;align-items:center;gap:6px;flex:none;font-size:11.5px;font-weight:700;letter-spacing:.02em;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-group-title::before{content:'';width:3px;height:11px;border-radius:2px;background:var(--fm-accent);opacity:.7}
.fm-bot-group-hint{min-width:0;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e);text-align:right}
.fm-bot-group-body{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px 16px;align-items:start;min-width:0}
.fm-bot-group-body>.fm-bot-field.is-wide,.fm-bot-group-body>.fm-bot-behavior-grid,.fm-bot-group-body>.fm-bot-placement-grid,.fm-bot-group-body>.fm-bot-mood-grid,.fm-bot-group-body>.fm-bot-model-box{grid-column:1/-1}
.fm-bot-field{gap:5px}
.fm-bot-field-head{justify-content:flex-start}
.fm-bot-field-hint{text-align:left;line-height:1.5}
.fm-bot-placement-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.fm-bot-toggle-row{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding:9px 11px;border-radius:11px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-bot-toggle-master{padding:11px 13px;border-color:var(--fm-accent-line);background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 72%)}
.fm-bot-toggle-info{min-width:0;display:flex;flex-direction:column;gap:3px}
.fm-bot-toggle-label{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-toggle-hint{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-bot-toggle-side{display:inline-flex;align-items:center;gap:8px;flex:none}
.fm-bot-toggle-side .fm-bot-bubble-state{font-size:10.5px;font-weight:600;color:var(--fm-accent);white-space:nowrap}
.fm-bot-toggle-row[data-disabled="true"]{opacity:.58}
.fm-bot-section[data-disabled="true"] .fm-bot-group{opacity:.72}
.fm-bot-section[data-disabled="true"] .fm-bot-toggle-row{opacity:1}
.fm-bot-group-body .fm-bot-toggle-row{padding:8px 10px;background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root[data-theme="dark"] .fm-bot-group{background:rgba(255,255,255,.025);border-color:rgba(255,255,255,.07)}
.fm-root[data-theme="dark"] .fm-bot-toggle-row,.fm-root[data-theme="dark"] .fm-bot-behavior-item,.fm-root[data-theme="dark"] .fm-bot-color,.fm-root[data-theme="dark"] .fm-bot-placement,.fm-root[data-theme="dark"] .fm-bot-mood{border-color:rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
/* 状态联动：左侧圆点、右侧箭头，中间标签/小脸严格居中；槽位收窄且退场位移收在槽位内 */
.fm-hbtn[data-display="status"],
.fm-hbtn[data-display="status"][data-face-on="false"]{height:34px;min-width:106px;padding:0 9px 0 14px;gap:6px}
.fm-hbtn[data-display="status"] .fm-hbtn-label{height:44px;width:48px;min-width:48px;max-width:48px}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot,.fm-hbtn[data-display="status"] .fm-hbtn-face{align-self:center}
.fm-hbtn[data-display="status"] .fm-hbtn-face .fm-bot-face{display:block;width:24px;height:24px;margin:0}
.fm-bot-model-box{gap:7px}
@media (max-width:980px){
  .fm-bot-studio{grid-template-columns:1fr}
  .fm-bot-controls{grid-template-columns:1fr}
  .fm-bot-stage{position:static;min-height:0}
}
@media (max-width:700px){
  .fm-bot-placement-grid{grid-template-columns:1fr}
  .fm-bot-group-body{grid-template-columns:1fr}
  .fm-bot-group-head{flex-direction:column;align-items:flex-start;gap:2px}
  .fm-bot-group-hint{text-align:left}
  .fm-bot-tab{flex:1 1 0;padding:0 6px}
}
@media (max-width:560px){
  .fm-bot-toggle-side .fm-bot-bubble-state{display:none}
}
/* 小脸定制：预览改为顶部横向预览条，设置区占满整宽，避免左列随右侧变长出现大片空白 */
.fm-bot-studio{display:flex;flex-direction:column;align-items:stretch;gap:14px}
.fm-bot-stage{position:static;top:auto;align-self:stretch;flex-direction:row;align-items:center;justify-content:flex-start;gap:16px;min-height:0;padding:38px 18px 14px;border-radius:16px}
.fm-bot-stage-face{width:96px;height:96px;border-radius:28px}
.fm-bot-stage-face .fm-bot-face{width:82px;height:82px}
.fm-bot-stage-info{flex:1;min-width:0;flex-direction:row;align-items:center;justify-content:space-between;gap:16px}
.fm-bot-stage-copy{flex:1;min-width:0;text-align:left}
.fm-bot-stage-states{flex:none}
@media (max-width:700px){
  .fm-bot-stage{align-items:flex-start;flex-wrap:wrap;gap:12px;padding:36px 14px 12px}
  .fm-bot-stage-face{width:84px;height:84px;border-radius:24px}
  .fm-bot-stage-face .fm-bot-face{width:72px;height:72px}
  .fm-bot-stage-info{flex:1 1 200px;flex-direction:column;align-items:flex-start;gap:10px}
}
/* === 本轮交互补充：记忆写法小按钮、总览卡片操作菜单、装扮模板、折叠动画、状态按钮与气泡层级 === */
/* 记忆写法：小胶囊按钮 + 选中后下方描述与示例 */
.fm-style-chips{display:flex;flex-wrap:wrap;gap:6px;width:100%;margin-top:8px}
.fm-style-chip{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,transparent);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,color .16s ease,transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-style-chip:hover:not(:disabled){border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);transform:translateY(-1px)}
.fm-style-chip:active:not(:disabled){transform:scale(.96)}
.fm-style-chip:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-style-chip:disabled{opacity:.55;cursor:not-allowed}
.fm-style-chip.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--fm-accent-soft) 68%,transparent)}
.fm-style-chip.on .fm-style-dot{border-color:var(--fm-accent);background:var(--fm-accent);box-shadow:inset 0 0 0 1.5px var(--dsw-alias-bg-layer-1,#fff)}
.fm-style-chip-name{white-space:nowrap}
.fm-style-detail{width:100%;margin-top:8px;padding:10px 11px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 48%,transparent);display:flex;flex-direction:column;gap:8px}
.fm-style-detail-desc{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary,#57606a);animation:fm-style-desc-in .26s ease both}
.fm-style-detail .fm-style-example{margin-top:0;border:0;padding:0;background:transparent}
@keyframes fm-style-desc-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
.fm-root[data-theme="dark"] .fm-style-detail{border-color:rgba(255,255,255,.08);background:rgba(255,255,255,.035)}
.fm-root[data-motion-buttons="off"] .fm-style-chip,.fm-root[data-motion-cards="off"] .fm-style-detail-desc{transition:none!important;animation:none!important}
/* 总览项目卡片：右上角操作改为弹出小框，含隐藏与删除（删除二次确认） */
.fm-project-actions{position:absolute;top:6px;right:6px;z-index:5}
.fm-project-actions .fm-project-remove{position:static;opacity:0;transform:scale(.94);display:grid}
.fm-project-shell:hover .fm-project-actions .fm-project-remove,.fm-project-shell:focus-within .fm-project-actions .fm-project-remove,.fm-project-actions.is-open .fm-project-remove{opacity:1;transform:none}
@media (hover:none){.fm-project-actions .fm-project-remove{opacity:.78;transform:none}}
.fm-project-menu{position:absolute;top:28px;right:0;width:224px;padding:6px;border-radius:13px;z-index:30;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#fff) 94%,transparent);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));box-shadow:0 18px 40px -18px rgba(0,0,0,.34),0 2px 8px rgba(0,0,0,.06);
  animation:fm-project-menu-in .2s var(--fm-spring,cubic-bezier(.2,1.16,.3,1)) both}
@keyframes fm-project-menu-in{from{opacity:0;transform:translateY(-4px) scale(.95)}to{opacity:1;transform:none}}
.fm-project-menu-list{display:flex;flex-direction:column;gap:2px}
.fm-project-menu-item{display:flex;align-items:flex-start;gap:8px;width:100%;padding:8px 8px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;text-align:left;cursor:pointer;transition:background-color .16s ease,color .16s ease}
.fm-project-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.fm-project-menu-item>.fm-icon{flex:none;margin-top:2px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-project-menu-item.is-danger{color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-project-menu-item.is-danger>.fm-icon{color:currentColor}
.fm-project-menu-item.is-danger:hover{background:rgba(207,34,46,.08)}
.fm-project-menu-title{display:block;font-size:12px;font-weight:650;line-height:1.35}
.fm-project-menu-sub{display:block;margin-top:2px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-project-menu-confirm{padding:6px 6px 4px}
.fm-project-menu-warn{font-size:12px;font-weight:700;line-height:1.4;color:var(--dsw-alias-state-error-primary,#cf222e)}
.fm-project-menu-desc{margin:5px 0 9px;font-size:10.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-project-menu-actions{display:flex;justify-content:flex-end;gap:6px}
.fm-project-menu-actions .fm-btn{min-height:26px;padding:0 10px;font-size:11px}
.fm-project-menu-danger{background:var(--dsw-alias-state-error-primary,#cf222e);border-color:transparent;color:#fff}
.fm-project-menu-danger:hover:not(:disabled){filter:brightness(1.08)}
.fm-root[data-theme="dark"] .fm-project-menu{background:rgba(32,34,40,.96);border-color:rgba(255,255,255,.12)}
/* 注入预览折叠：默认保留前 172px 片段与「展开全部」按钮，展开后显示全文 */
.fm-inject-pre-wrap{position:relative}
.fm-inject-pre-wrap[data-open="false"] .fm-inject-pre{max-height:172px;overflow:hidden}
.fm-inject-pre-wrap[data-open="true"] .fm-inject-pre{max-height:none;overflow:visible}
.fm-inject-pre-wrap[data-open="true"]::after{opacity:0}
/* 小元装扮模板 */
.fm-bot-outfit{position:absolute;inset:-14%;z-index:3;pointer-events:none;display:block;overflow:visible}
.fm-bot-outfit>svg{display:block;width:100%;height:100%;overflow:visible}
.fm-bot-outfits{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;width:100%}
.fm-bot-outfit-option{display:flex;flex-direction:column;align-items:center;gap:5px;width:100%;min-width:0;padding:8px 6px 7px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 58%,transparent);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-bot-outfit-option:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);transform:translateY(-1px)}
.fm-bot-outfit-option:active{transform:scale(.96)}
.fm-bot-outfit-option:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-bot-outfit-option.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--fm-accent-soft) 35%,transparent)}
.fm-bot-outfit-preview{position:relative;display:grid;place-items:center;width:56px;height:56px;border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 72%,transparent);overflow:visible}
.fm-bot-outfit-name{font-size:10.5px;font-weight:600;line-height:1.3;white-space:nowrap}
.fm-root[data-theme="dark"] .fm-bot-outfit-option{border-color:rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
.fm-root[data-motion-buttons="off"] .fm-bot-outfit-option,.fm-root[data-motion-buttons="off"] .fm-bot-detail-option{transition:none!important}
/* 主配色一行展示：常用色 + 自定义取色 + 更多配色下拉 */
.fm-bot-color-row{display:flex;align-items:center;gap:8px;width:100%;min-width:0;flex-wrap:nowrap}
.fm-bot-color-row .fm-bot-colors{flex:1 1 auto;min-width:0;flex-wrap:nowrap;gap:6px}
.fm-bot-color-row .fm-bot-color{height:30px;padding:0 8px;gap:5px;font-size:11px;flex:none}
.fm-bot-more-colors{flex:0 1 132px;min-width:104px}
.fm-bot-more-colors .fm-select-wrap{display:flex;width:100%;min-width:0}
.fm-bot-more-colors .fm-select{width:100%;max-width:none;min-width:0;height:30px;padding:0 24px 0 9px;border-radius:10px;font-size:11px;cursor:pointer}
.fm-bot-more-colors .fm-select-menu{width:max-content;min-width:180px;max-width:250px;max-height:260px;overflow:auto}
/* 表情与细节：四个可视预览按钮 */
.fm-bot-detail-modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;width:100%}
.fm-bot-detail-option{display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0;padding:7px 6px 6px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 58%,transparent);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-bot-detail-option:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);transform:translateY(-1px)}
.fm-bot-detail-option:active{transform:scale(.96)}
.fm-bot-detail-option:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-bot-detail-option.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-bot-detail-preview{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 72%,transparent)}
.fm-bot-detail-name{font-size:10.5px;font-weight:600;line-height:1.3;white-space:nowrap}
.fm-root[data-theme="dark"] .fm-bot-detail-option{border-color:rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
@media (max-width:700px){
  .fm-tree-watermark{display:none}
  .fm-bot-color-row{flex-wrap:wrap}
  .fm-bot-color-row .fm-bot-colors{flex-basis:100%;flex-wrap:wrap}
  .fm-bot-more-colors{flex:1 1 140px}
  .fm-bot-outfits,.fm-bot-detail-modes{grid-template-columns:repeat(2,minmax(0,1fr))}
}
/* 状态按钮：文字/颜文字/小脸三种模式共用固定槽宽，选中项切换时按钮不加宽；槽位高度放宽避免点击放大被裁切 */
.fm-hbtn[data-display="status"] .fm-hbtn-label,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{display:inline-grid;place-items:center;flex:none;overflow:visible;font-variant-ligatures:none}
.fm-hbtn[data-display="status"] .fm-hbtn-label{width:48px;min-width:48px;max-width:48px}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{width:68px;min-width:68px;max-width:68px}
.fm-hbtn[data-display="kaomoji"]{padding:0 9px 0 14px;gap:6px}
.fm-hbtn[data-display="status"] .fm-hbtn-label>*,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label>*{grid-area:1/1}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label-text{display:inline-block;white-space:nowrap;opacity:1;transform:none;transition:opacity .2s ease .08s,transform .3s var(--fm-spring)}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label-text[data-on="false"]{opacity:0;transform:translateY(-3px) scale(.92);transition:opacity .12s ease,transform .22s ease;pointer-events:none}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face-slot{display:inline-flex;align-items:center;justify-content:center;width:44px;min-width:44px;height:44px;opacity:0;transform:translateY(3px) scale(.62);pointer-events:none;overflow:visible;transition:opacity .18s ease,transform .3s var(--fm-spring)}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot[data-on="true"],
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face-slot[data-on="true"]{width:44px;opacity:1;transform:none;pointer-events:auto}
.fm-hbtn[data-display="status"] .fm-hbtn-face,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face{width:44px;min-width:44px;max-width:44px;height:40px;flex:none;overflow:visible}
.fm-hbtn[data-display="status"] .fm-hbtn-face .fm-bot-face,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face .fm-bot-face{display:block;width:26px;height:26px;margin:0;transform-origin:50% 60%;transition:transform .26s var(--fm-spring)}
.fm-hbtn[data-display="status"] .fm-hbtn-face:hover .fm-bot-face,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face:hover .fm-bot-face{transform:scale(1.42)}
.fm-hbtn[data-display="status"] .fm-hbtn-face:active .fm-bot-face,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face:active .fm-bot-face{transform:scale(1.56)}
.fm-hbtn[data-display="status"] .fm-hbtn-label,
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{height:44px}
.fm-hbtn[data-display="status"],
.fm-hbtn[data-display="kaomoji"]{height:34px}
/* 气泡 Portal 层级降到弹窗之下：常见弹窗 z-index 高于 600，避免聊天气泡盖在设置/确认弹窗上 */
.fm-bot-bubble.fm-bot-bubble-portal{z-index:600;pointer-events:auto}
body:has([role="dialog"]) .fm-bot-bubble.fm-bot-bubble-portal{opacity:0!important;pointer-events:none!important}
.fm-bot-bubble.fm-bot-bubble-portal[data-bubble-style="glass"]{box-shadow:none}
.fm-learning{min-width:0;overflow-wrap:anywhere;--learn-border:var(--dsw-alias-border-l1,rgba(0,0,0,.09));--learn-base:var(--dsw-alias-bg-layer-1,#fff);--learn-soft:var(--dsw-alias-bg-layer-2,#f6f8fa);--learn-muted:var(--dsw-alias-label-secondary,#57606a);--learn-warn:var(--dsw-alias-state-warning,#995208)}
.fm-learning .fm-card{overflow:visible}
.fm-learn-receipt{margin-top:8px;padding-top:8px;border-top:1px solid var(--learn-border)}
.fm-learn-decisions .fm-btn{white-space:normal;overflow-wrap:anywhere;max-width:100%}
.fm-learn-row,.fm-learn-inline,.fm-learn-scenes,.fm-learn-heading,.fm-learn-option h4,.fm-learn-check,.fm-learn-empty,.fm-learn-notice{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.fm-learning .fm-tool-preview{margin-top:12px;padding:13px 14px;border-radius:12px;border:1px solid var(--learn-border);background:var(--learn-soft);display:grid;gap:7px;font-size:13px;min-width:0}
.fm-learning .fm-tool-cost{font-size:14px;color:var(--fm-accent);font-variant-numeric:tabular-nums;font-weight:650;white-space:nowrap}
.fm-learning .fm-tool-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.fm-learning .fm-tool-pills>span{font-size:12px;color:var(--fm-accent);padding:3px 9px;border-radius:8px;background:color-mix(in srgb,var(--fm-accent) 8%,var(--learn-base));border:1px solid color-mix(in srgb,var(--fm-accent) 18%,transparent)}
.fm-learning .fm-tool-pills>span.quiet{background:var(--learn-base);border-color:var(--learn-border);color:var(--learn-muted)}
.fm-learning .fm-tool-method>summary{cursor:pointer;color:var(--learn-muted);font-size:12px;display:list-item;width:fit-content;list-style:disclosure-closed inside;padding:2px 0}
.fm-learning .fm-tool-method[open]>summary{list-style:disclosure-open inside}
.fm-learning .fm-tool-method[open]>.fm-sub{padding-top:4px}
.fm-learning .fm-tool-local{border-top:1px solid var(--learn-border);padding-top:8px}
.fm-learning .fm-learn-preview>.fm-learn-inline{flex-wrap:wrap}
.fm-learn-row{justify-content:space-between}
.fm-learn-heading,.fm-learn-option h4{font-weight:650;margin:0;font-size:14px}
.fm-learn-heading .fm-icon,.fm-learn-option.enabled .fm-icon,.fm-learn-controls .fm-learn-heading{color:var(--fm-accent)}
.fm-learn-controls .fm-learn-heading{font-size:16px}
.fm-learn-scenes{margin:13px 0 5px;gap:6px}
.fm-learn-scenes>strong{margin-right:6px;font-size:12px}
.fm-learn-scenes .fm-preset{flex:none;min-width:52px;padding:5px 12px;min-height:30px}
.fm-learn-grid,.fm-learn-cols,.fm-learn-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:14px}
.fm-learn-option{min-width:0;border:1px solid var(--learn-border);border-radius:12px;padding:13px;background:var(--learn-base)}
.fm-learn-option .fm-learn-row,.fm-learn-capture>.fm-learn-row{flex-wrap:nowrap}
.fm-learn-option h4{font-size:13px;gap:6px}
.fm-learn-option .fm-icon{color:var(--learn-muted);flex:none}
.fm-learn-option.enabled{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent) 5%,var(--learn-base))}
.fm-learn-option .fm-sub,.fm-learn-capture{margin-top:9px}
.fm-learn-capture{display:grid;gap:10px;padding:8px 0 3px}
.fm-learn-capture .fm-learn-inline>.fm-sub{flex:1 1 280px}
.fm-learn-fold,.fm-learn-draft,.fm-learn-case,.fm-learn-checks{margin-top:12px;padding-top:12px;border-top:1px solid var(--learn-border)}
.fm-learning summary{font-weight:600;cursor:pointer;outline-offset:4px}
.fm-learning summary .fm-sub{font-weight:400;margin-left:10px}
.fm-learning details[open]>summary{margin-bottom:9px}
.fm-learning input:not([type=checkbox]),.fm-learning textarea{font:inherit;line-height:1.55;min-width:0;box-sizing:border-box;width:100%;border:1px solid var(--learn-border);padding:8px 10px;border-radius:9px;color:inherit;background:var(--learn-base)}
.fm-learning textarea{resize:vertical;display:block;margin:6px 0 9px}
.fm-learning input:focus-visible,.fm-learning summary:focus-visible,.fm-learning textarea:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-learn-check input{accent-color:var(--fm-accent);margin:0}
.fm-learn-field{display:grid;gap:5px;min-width:0;font-size:12px}
.fm-learn-form{display:grid;gap:11px}
.fm-learn-form>.fm-btn{justify-self:start}
.fm-learn-cols{grid-template-columns:repeat(2,minmax(0,1fr));margin:0}
.fm-learn-side{background:var(--learn-soft);border-left:3px solid var(--fm-accent);padding:8px 11px;border-radius:7px;min-width:0;margin-top:9px}
.fm-learn-side.old{border-left-color:var(--learn-warn)}
.fm-learn-side>span,.fm-learn-sources,.fm-learn-check,.fm-learn-line,.fm-learn-run{font-size:12px;color:var(--learn-muted)}
.fm-learn-side pre,.fm-learn-sources blockquote{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:3px 0;max-height:260px;overflow:auto}
.fm-learn-sources{margin:8px 0 0}
.fm-learn-sources summary{font-weight:500}
.fm-learn-sources blockquote{margin-left:8px;padding-left:12px;border-left:2px solid var(--fm-accent-line)}
.fm-learn-actions,.fm-learn-storage .fm-learn-inline{margin-top:10px}
.fm-learn-actions .fm-learn-inline{margin-left:auto}
.fm-learn-empty{border:1px dashed var(--learn-border);border-radius:10px;padding:14px;margin-top:12px;justify-content:center;font-size:12px}
.fm-learn-empty .fm-icon{color:var(--learn-muted)}
.fm-learn-pill{font-size:11.5px;line-height:1.55;font-weight:600;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;padding:2px 7px;color:var(--fm-accent);background:var(--fm-accent-soft)}
.fm-learn-pill.pass{color:var(--dsw-alias-state-success,#127551);background:rgba(19,165,110,.11)}
.fm-learn-pill.warn,.fm-learn-caution{color:var(--learn-warn)}
.fm-learn-pill.warn{background:rgba(212,148,24,.12)}
p.fm-learn-caution,.fm-learn-tip,.fm-learn-line{margin:8px 0 0;font-size:12px}
.fm-learn-tip{padding:9px 12px;border-radius:9px;background:var(--fm-accent-soft)}
.fm-learn-stats{grid-template-columns:repeat(4,minmax(0,1fr));background:var(--learn-soft);padding:13px 0;border-radius:12px;margin:12px 0 8px;gap:0}
.fm-learn-stat{padding:0 16px;min-width:0;border-right:1px solid var(--learn-border);font-variant-numeric:tabular-nums}
.fm-learn-stat:last-child{border:0}
.fm-learn-stat span{font-size:12px;color:var(--learn-muted)}
.fm-learn-stat strong{display:block;font-size:19px;font-weight:650}
.fm-learn-case{display:flex;align-items:flex-start;gap:10px}
.fm-learn-run{display:grid;grid-template-columns:minmax(120px,1fr) 1fr auto 2fr;gap:14px;align-items:center;margin-top:10px;font-variant-numeric:tabular-nums}
.fm-learn-meter{background:var(--learn-soft);height:7px;border-radius:6px;overflow:hidden}
.fm-learn-meter>span{display:block;background:var(--fm-accent);height:100%}
.fm-learn-notice{position:sticky;bottom:12px;z-index:4;padding:10px 14px;background:var(--learn-base);border:1px solid var(--fm-accent-line);border-radius:12px;box-shadow:0 6px 25px #0001;color:var(--fm-accent);font-size:12px}
.fm-learn-notice.error,.fm-learning .fm-btn.fm-learn-danger{color:var(--dsw-alias-state-error,#ba343c);border-color:rgba(198,54,65,.3)}
@container fm (max-width:780px){
  .fm-learn-grid{grid-template-columns:1fr;gap:7px}
  .fm-learn-option{padding:10px 12px}
  .fm-learn-option .fm-sub{margin-top:4px}
  .fm-tab{gap:3px;padding:6px 2px}
  .fm-learn-run{grid-template-columns:1fr 1fr auto;gap:5px}
  .fm-learn-run .fm-sub{grid-column:1/-1}
}
@container fm (max-width:580px){
  .fm-tab .fm-icon{display:none}
  .fm-tab{font-size:11px;white-space:normal;overflow-wrap:anywhere;line-height:1.2}
  .fm-learn-cols{grid-template-columns:1fr;gap:5px}
  .fm-learn-stats{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:10px}
  .fm-learn-stat:nth-child(even){border:0}
  .fm-learning summary .fm-sub{display:block;margin:4px 0 0}
  .fm-learn-scenes .fm-preset{min-width:0;padding:4px 9px}
  .fm-learn-scenes>strong{width:100%}
  .fm-learn-actions .fm-btn{padding:5px 8px}
}
/* 小元声音面板，沿用宿主色彩、主题和动效偏好 */
.fm-yuan-audio{display:grid;margin:10px 0;gap:14px;padding:14px 16px;border-radius:15px;min-width:0;background:linear-gradient(116deg,var(--fm-accent-soft),transparent 84%);border:1px solid var(--fm-accent-line)}
.fm-yuan-audio-head,.fm-yuan-level,.fm-yuan-level label,.fm-yuan-timbres{display:flex;align-items:center;gap:12px;min-width:0}
.fm-yuan-audio-head .fm-grow{flex:1;min-width:0}
.fm-yuan-audio-head .fm-sub{font-size:12px;margin:3px 0 0;line-height:1.55;text-wrap:pretty}
.fm-yuan-audio-head strong{font-weight:650;font-size:13px}
.fm-yuan-wave{color:var(--fm-accent);display:inline-flex;justify-content:center;align-items:center;gap:2px;height:38px;width:56px;border-radius:12px;background:var(--fm-accent-soft);flex-shrink:0}
.fm-yuan-wave i{display:block;width:2px;border-radius:5px;background:currentColor;transform-origin:center}
.fm-yuan-audio[data-muted="1"] .fm-yuan-wave{color:var(--dsw-alias-label-secondary,#687180);background:var(--dsw-alias-bg-low,rgba(130,140,150,.08))}
.fm-yuan-mixer{display:flex;gap:12px 18px;flex-wrap:wrap;align-items:center}
.fm-yuan-timbres{flex:1 1 190px;gap:3px;padding:3px;border-radius:11px;background:var(--dsw-alias-bg-low,rgba(100,120,160,.09))}
.fm-yuan-tone{flex:1;min-height:30px;cursor:pointer;border:1px solid transparent;color:inherit;background:transparent;border-radius:9px;padding:3px 7px;font:inherit;font-size:12px;line-height:1.2}
.fm-yuan-tone[aria-pressed="true"]{background:var(--dsw-alias-bg-base,#fff);color:var(--fm-accent);border-color:var(--fm-accent-line);font-weight:650}
.fm-yuan-tone:hover{color:var(--fm-accent)}
.fm-yuan-level{flex:1.4 1 225px;gap:9px}
.fm-yuan-level label{font-size:12px;gap:8px;white-space:nowrap;flex:auto}
.fm-yuan-level input{min-width:42px;width:100%;accent-color:var(--fm-accent);cursor:pointer;height:26px;margin:0}
.fm-yuan-level output{min-width:35px;text-align:right;font-size:12px;font-variant-numeric:tabular-nums}
.fm-yuan-mixer [role="status"]:empty{display:none}
.fm-yuan-tone:focus-visible,.fm-bot-bubble:focus-visible,.fm-yuan-level input:focus-visible,.fm-learn-link:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-bot-stage-face{position:relative;isolation:isolate}
.fm-bot-stage-face:focus-visible{outline:2px solid var(--fm-accent);outline-offset:4px}
.fm-bot-stage-face:before{content:"";position:absolute;inset:6px;border:1px solid var(--fm-accent-line);border-radius:50%;z-index:-1;opacity:0;pointer-events:none}
.fm-learn-state{display:inline-flex;align-items:center;gap:6px;color:var(--learn-muted);font-size:12px;line-height:1.4}
.fm-learn-state:before{content:"";display:inline-block;width:6px;height:6px;background:currentColor;border-radius:50%}
.fm-learn-state.active{color:var(--fm-accent)}
.fm-learn-model{padding:10px 12px;border-radius:12px;background:var(--learn-soft)}
.fm-learn-model .fm-grow{min-width:0;flex:1 1 170px}
.fm-learn-option{position:relative}
.fm-learn-option:focus-within{box-shadow:0 0 0 2px var(--fm-accent-line)}
.fm-learn-decisions .fm-learn-draft{border-color:var(--fm-accent-line);padding:13px;background:linear-gradient(100deg,var(--fm-accent-soft),transparent)}
.fm-learn-receipt time{font-variant-numeric:tabular-nums}
.fm-learn-decisions .fm-learn-row .fm-btn{min-height:30px}
@media (prefers-reduced-motion:no-preference){
  .fm-root:not([data-motion="reduced"]):not([data-motion-buttons="off"]) .fm-learn-option{transition:background .18s ease-out,border-color .18s ease-out}
  .fm-root:not([data-motion="reduced"]):not([data-motion-tabs="off"]) :is(.fm-learn-capture,.fm-learn-decisions,.fm-learn-quality){animation:fm-yuan-in .2s ease-out both}
}
.fm-learning .fm-btn{white-space:normal}
@keyframes fm-yuan-wave{0%,100%{transform:scaleY(.86)}42%{transform:scaleY(1.42)}66%{transform:scaleY(.65)}}
@keyframes fm-yuan-ring{0%{transform:scale(.9);opacity:.1}30%{opacity:1}100%{transform:scale(1.34);opacity:0}}
@keyframes fm-yuan-in{0%{transform:translateY(-3px);opacity:.3}100%{transform:none;opacity:1}}
@media (prefers-reduced-motion:no-preference){
  .fm-root:not([data-motion="reduced"]) .fm-yuan-wave[data-play="1"] i{animation:fm-yuan-wave .29s ease-in-out both}
  .fm-root:not([data-motion="reduced"]) .fm-yuan-mixer{animation:fm-yuan-in var(--fm-dur-base) var(--fm-ease-out) both}
  .fm-root:not([data-motion="reduced"]) .fm-yuan-tone{transition:background var(--fm-dur-fast),color var(--fm-dur-fast),border-color var(--fm-dur-fast)}
  .fm-root:not([data-motion="reduced"]) .fm-bot-stage-face:has([data-bot-react][data-bot-anim="on"]):before{animation:fm-yuan-ring .54s ease-out both}
}
@media (max-width:510px){
  .fm-bot-tab{height:auto;min-height:38px;white-space:normal;line-height:1.15;padding:5px 2px;overflow-wrap:anywhere}
  .fm-bot-tab .fm-icon{display:none}
  .fm-bot-tab>span{min-width:0}
  .fm-yuan-audio{padding:12px}
  .fm-yuan-audio-head{gap:9px}
  .fm-yuan-wave{width:32px;gap:1px}
  .fm-yuan-wave i:nth-child(even){display:none}
  .fm-yuan-tone{min-height:34px;padding:4px}
  .fm-yuan-level{gap:6px}
  .fm-yuan-level .fm-btn{min-height:34px}
}
/* 下拉搜索与 RAG 本机一键部署 */
.fm-select-search{display:flex;align-items:center;gap:6px;padding:4px 6px 6px;margin-bottom:2px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-select-search>.fm-icon{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-select-search-input{flex:1;min-width:0;height:26px;padding:0 4px;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:11.5px}
.fm-select-empty{padding:10px 8px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);text-align:center}
.fm-retrieval-local-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px}
.fm-retrieval-local-actions .fm-retrieval-fetch{min-height:30px}
.fm-retrieval-local-actions .fm-retrieval-note{margin:0}
/* 本轮参考（状态菜单）、条目复查/替代元信息、相关条目与自动召回开关 */
.fm-hmenu-recall{display:flex;flex-direction:column;gap:6px;padding:2px 0 6px}
.fm-hmenu-recall-head{display:flex;align-items:center;gap:6px;padding:0 4px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hmenu-recall-list{display:flex;flex-direction:column;gap:4px;max-height:min(32vh,240px);overflow-y:auto;padding-right:2px}
.fm-hmenu-recall-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:6px;padding:6px 6px 6px 8px;border:1px solid var(--fm-accent-line,rgba(128,128,128,.18));border-radius:9px;background:var(--fm-accent-soft,rgba(128,128,128,.07))}
.fm-hmenu-recall-open{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;width:100%;padding:0;border:0;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}
.fm-hmenu-recall-open:hover .fm-hmenu-recall-title{color:var(--fm-accent,#3b82f6)}
.fm-hmenu-recall-title{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;line-height:1.35}
.fm-hmenu-recall-excerpt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary,#57606a);word-break:break-word}
.fm-hmenu-recall-why{font-size:10.5px;line-height:1.35;color:var(--dsw-alias-label-tertiary,#8b949e);word-break:break-word}
.fm-hmenu-recall-mute{flex:none;align-self:center;padding:3px 7px;border:1px solid var(--fm-accent-line,rgba(128,128,128,.24));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:10.5px;line-height:1.3;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.fm-hmenu-recall-mute:hover{background:var(--fm-accent-soft,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hmenu-recall-mute:disabled{opacity:.55;cursor:default}
.fm-hmenu-recall-muted{align-self:center;font-size:10.5px;line-height:1.3;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-hmenu-recall-side{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.fm-hmenu-recall-feedback{display:flex;gap:4px}
.fm-hmenu-recall-fb{flex:none;padding:2px 6px;border:1px solid var(--fm-accent-line,rgba(128,128,128,.24));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:10.5px;line-height:1.3;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.fm-hmenu-recall-fb:hover{background:var(--fm-accent-soft,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hmenu-recall-fb.is-on{background:var(--fm-accent,#3b82f6);border-color:var(--fm-accent,#3b82f6);color:#fff}
.fm-hmenu-recall-fb:disabled{opacity:.55;cursor:default}
.fm-hist-density{display:grid;grid-template-columns:repeat(7,12px);grid-auto-rows:12px;gap:4px;width:max-content;padding:4px 2px 0}
.fm-hist-density-cell{width:12px;height:12px;border-radius:3px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#e6edf3) 14%,transparent);transition:background .15s ease,transform .15s ease}
.fm-hist-density-cell.has-data{background:color-mix(in srgb,var(--fm-accent,#4f6bed) calc(var(--fm-heat,0) * 85%),transparent)}
.fm-hist-density-cell:hover{transform:scale(1.18)}
.fm-quarantine{display:flex;flex-direction:column;gap:6px}
.fm-quarantine-row{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.08))}
.fm-quarantine-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.fm-health-next{margin-top:8px;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#e6edf3) 5%,transparent)}
.fm-health-next-list{margin:4px 0 0;padding-left:18px;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-secondary,#9aa4b2)}
.fm-hmenu-recall-reason{font-size:10px;line-height:1.45;color:var(--muted);opacity:.8;word-break:break-word}
.fm-hmenu-recall-skipped{font-size:10px;line-height:1.5;color:var(--muted);padding:4px 10px 6px;opacity:.85;word-break:break-word}
.fm-hmenu-recall-note{padding:0 4px;font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-detail-meta{display:flex;flex-direction:column;gap:10px;margin-top:12px;padding:12px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18));border-radius:10px;background:var(--dsw-alias-bg-page-secondary,rgba(128,128,128,.04))}
.fm-detail-meta-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-detail-tags{flex-wrap:wrap;gap:6px}
.fm-detail-meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.fm-detail-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.fm-detail-field .fm-input,.fm-detail-field .fm-select{width:100%;min-width:0}
.fm-detail-date-row{display:flex;align-items:center;gap:6px}
.fm-detail-date-row .fm-input{flex:1;min-width:0}
.fm-detail-date-row .fm-btn{flex:none;min-height:30px;padding:0 9px}
.fm-detail-meta-actions{display:flex;justify-content:flex-end;gap:8px}
.fm-detail-auto-recall{margin:0;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18))}
.fm-detail-provenance{display:flex;flex-direction:column;gap:6px;padding-top:8px;margin-top:2px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18))}
.fm-prov-summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:11.5px;line-height:1.5}
.fm-prov-source[data-source="auto"]{border-color:color-mix(in srgb,var(--fm-accent,#4f6bed) 45%,transparent);color:var(--fm-accent,#4f6bed)}
.fm-prov-source[data-source="import"]{border-color:color-mix(in srgb,#2f9e6f 45%,transparent);color:#2f9e6f}
.fm-prov-source[data-source="merge"],.fm-prov-source[data-source="restore"]{border-color:color-mix(in srgb,#c98a26 45%,transparent);color:#c98a26}
.fm-prov-time{color:var(--dsw-alias-label-secondary,#57606a);font-variant-numeric:tabular-nums}
.fm-prov-history{margin:0}
.fm-prov-history>summary{cursor:pointer;font-size:11.5px;color:var(--dsw-alias-label-secondary,#57606a);user-select:none}
.fm-prov-history>summary:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-prov-list{display:flex;flex-direction:column;gap:4px;margin:6px 0 0;padding:0;list-style:none}
.fm-prov-event{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;padding:5px 8px;border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#e6edf3) 4%,transparent);font-size:11px;line-height:1.5}
.fm-prov-event-main{font-weight:500;overflow-wrap:anywhere}
.fm-prov-event-meta{color:var(--dsw-alias-label-tertiary,#8b949e);font-variant-numeric:tabular-nums}
.fm-theme-preset-box{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 12px;margin:0 0 10px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18));border-radius:10px;background:var(--dsw-alias-bg-page-secondary,rgba(128,128,128,.04))}
.fm-theme-preset-box .fm-set-info{flex:1 1 220px;min-width:0}
.fm-theme-preset-actions{display:flex;flex-wrap:wrap;gap:6px}
.fm-theme-preset-note{flex-basis:100%;font-size:11px;line-height:1.45;color:var(--fm-accent,#4f6bed)}
.fm-theme-import-btn{cursor:pointer}
.fm-theme-import-input{display:none}
.fm-related{display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18))}
.fm-related-list{display:flex;flex-direction:column;gap:4px}
.fm-related-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:7px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer;transition:background .15s,border-color .15s}
.fm-related-item:hover{background:var(--fm-accent-soft,rgba(128,128,128,.08));border-color:var(--fm-accent-line,rgba(128,128,128,.2))}
.fm-related-title{font-size:12px;font-weight:600;line-height:1.35;word-break:break-word}
.fm-related-excerpt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary,#57606a);word-break:break-word}
.fm-related-meta{font-size:10.5px;line-height:1.35;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-item.is-superseded .fm-item-title{opacity:.6;text-decoration:line-through;text-decoration-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.6))}
.fm-item.is-superseded .fm-excerpt{opacity:.55}
.fm-item.is-resolved .fm-item-title{opacity:.78}
.fm-item.is-review-due .fm-item-title{opacity:.76}
.fm-item-chip{flex:none;display:inline-flex;align-items:center;padding:1px 6px;border:1px solid transparent;border-radius:999px;font-size:10px;line-height:1.35;white-space:nowrap}
.fm-item-chip.is-review{color:#b26a00;background:rgba(210,153,34,.12);border-color:rgba(210,153,34,.32)}
.fm-item-chip.is-superseded{color:var(--dsw-alias-label-secondary,#6e7781);background:rgba(128,128,128,.12);border-color:rgba(128,128,128,.26)}
.fm-item-chip.is-resolved{color:#1a7f37;background:rgba(46,160,67,.12);border-color:rgba(46,160,67,.32)}
.fm-item-chip.is-muted{color:var(--dsw-alias-label-secondary,#6e7781);background:rgba(128,128,128,.1);border-color:rgba(128,128,128,.22)}
.fm-item-chip.fm-item-source{color:var(--dsw-alias-label-secondary,#6e7781);background:rgba(128,128,128,.08);border-color:rgba(128,128,128,.2)}
.fm-item-chip.fm-item-source[data-source="auto"]{color:var(--fm-accent,#4f6bed);background:var(--fm-accent-soft,color-mix(in srgb,var(--fm-accent,#4f6bed) 10%,transparent));border-color:var(--fm-accent-line,color-mix(in srgb,var(--fm-accent,#4f6bed) 34%,transparent))}
.fm-item-chip.fm-item-source[data-source="import"],.fm-item-chip.fm-item-source[data-source="merge"]{color:#1a7f37;background:rgba(46,160,67,.1);border-color:rgba(46,160,67,.3)}
.fm-badge.is-warn{color:#b26a00;background:rgba(210,153,34,.12);border-color:rgba(210,153,34,.32)}
.fm-outline-stack{display:flex;flex-direction:column;gap:12px;min-width:0}
.fm-graph-card{padding:0;overflow:hidden}
.fm-graph-card.is-standalone{background:transparent;border:0;box-shadow:none;border-radius:0;padding:0;overflow:visible}
.fm-graph-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));border-radius:16px 16px 0 0;background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-graph-card.is-standalone .fm-graph-body{border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));border-top:0;border-radius:0 0 16px 16px;padding:12px 14px 14px;background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-graph-card.is-standalone .fm-graph-canvas-wrap{min-height:0}
.fm-graph-zoom{display:inline-flex;align-items:center;gap:4px;flex:none}
.fm-graph-zoom-btn{width:28px;height:28px;min-height:28px;padding:0;font-size:15px;line-height:1;justify-content:center}
.fm-graph-zoom-value{min-width:38px;text-align:center;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#57606a)}
@media (max-width:720px){.fm-graph-card.is-standalone .fm-graph-canvas-wrap{min-height:0}}
/* 主标签栏在窄面板里同样会挤掉最后一个标签：隐藏图标并收紧内边距，避免文字互相压住。 */
@container fm (max-width:520px){.fm-tab .fm-icon{display:none}.fm-tab{padding:6px 3px;gap:0}}
.fm-graph-toggle{display:flex;align-items:center;gap:10px;width:100%;padding:12px 14px;border:0;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer;transition:background .15s}
.fm-graph-toggle:hover{background:var(--fm-accent-soft,rgba(128,128,128,.06))}
.fm-graph-toggle:focus-visible{outline:2px solid var(--fm-accent,#4f6bed);outline-offset:-2px}
.fm-graph-toggle-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border-radius:9px;color:var(--fm-accent,#4f6bed);background:var(--fm-accent-soft,rgba(79,107,237,.1))}
.fm-graph-toggle-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.fm-graph-toggle-title{font-size:13px;font-weight:600;line-height:1.3}
.fm-graph-toggle-sub{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-graph-chevron{display:inline-flex;flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .2s var(--fm-ease,#ease)}
.fm-graph-chevron.is-open{transform:rotate(180deg)}
.fm-graph-body{border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));padding:10px 12px 12px}
.fm-graph-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px}
.fm-graph-search{display:flex;align-items:center;gap:6px;flex:1 1 180px;min-width:140px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.24));border-radius:9px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-graph-search-input{border:0!important;background:transparent!important;box-shadow:none!important;padding:6px 0!important;height:30px;min-width:0;flex:1;font-size:12px}
.fm-graph-legend{display:flex;flex-wrap:wrap;gap:5px 10px}
.fm-graph-legend-item{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.3;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-graph-legend-dot{width:8px;height:8px;border-radius:50%;flex:none}
.fm-graph-reset{min-height:28px;padding:0 8px;font-size:11px}
.fm-graph-canvas-wrap{position:relative;border:1px solid var(--dsw-alias-border-l1,rgba(15,23,42,.09));border-radius:14px;overflow:hidden;background:radial-gradient(620px 280px at 50% 0%,rgba(79,109,245,.07),transparent 72%),var(--fm-graph-bg,#f8f9fc);box-shadow:inset 0 1px 0 rgba(255,255,255,.7)}
.fm-graph-canvas-wrap .fm-graph-node circle{filter:drop-shadow(0 1px 3px rgba(15,23,42,.12))}
.fm-graph-canvas-wrap::after{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(1.3px 1.3px at 8% 62%,var(--fm-graph-star),transparent 60%),radial-gradient(1.6px 1.6px at 46% 10%,var(--fm-graph-star),transparent 60%),radial-gradient(1.2px 1.2px at 92% 36%,var(--fm-graph-star),transparent 60%),radial-gradient(1.5px 1.5px at 70% 90%,var(--fm-graph-star),transparent 60%),radial-gradient(1.2px 1.2px at 22% 44%,var(--fm-graph-star),transparent 60%);opacity:.55;animation:fm-star-twinkle 6s ease-in-out infinite alternate}
@keyframes fm-star-twinkle{from{opacity:.28}to{opacity:.72}}
@keyframes fm-graph-pop{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:scale(1)}}
@keyframes fm-graph-edge-in{from{opacity:0}to{opacity:1}}
@keyframes fm-graph-breathe{0%,100%{box-shadow:0 0 0 0 rgba(59,130,246,.28)}50%{box-shadow:0 0 0 5px rgba(59,130,246,0)}}
@media (prefers-reduced-motion:reduce){.fm-graph-canvas-wrap::after{animation:none;opacity:.45}.fm-graph-node,.fm-graph-edge{animation:none!important}}
.fm-graph-svg{display:block;width:100%;height:auto;touch-action:none;user-select:none;cursor:grab}
.fm-graph-svg:active{cursor:grabbing}
.fm-graph-backdrop{fill:transparent;pointer-events:all}
.fm-graph-node{cursor:pointer;outline:none;transition:opacity .2s ease;animation:fm-graph-pop .34s cubic-bezier(.22,1,.36,1) backwards;animation-delay:calc(var(--fm-graph-i,0) * 22ms)}
.fm-graph-node circle{transform-box:fill-box;transform-origin:center;transition:filter .2s ease,stroke-width .2s ease,transform .2s cubic-bezier(.22,1,.36,1)}
.fm-graph-node:hover circle,.fm-graph-node.is-focused circle{filter:drop-shadow(0 3px 8px rgba(15,23,42,.20));stroke-width:2.6;transform:scale(1.08)}
.fm-graph-node.is-review-due circle{stroke:var(--fm-graph-reference,#4f6df5);stroke-width:2.6}
.fm-graph-node:focus-visible circle{stroke:var(--fm-accent,#4f6bed);stroke-width:3}
.fm-graph-node.is-dim{opacity:.16}
.fm-graph-node.is-superseded circle{fill:var(--fm-g-neutral,#94a3b8);opacity:.6;stroke-dasharray:3 3}
.fm-graph-node-label{font-size:11px;fill:var(--dsw-alias-label-primary,#1f2328);pointer-events:none;paint-order:stroke;stroke:var(--dsw-alias-bg-base,#fff);stroke-width:3px;stroke-linejoin:round}
.fm-graph-edge{animation:fm-graph-edge-in .42s ease both}
.fm-graph-edge path{fill:none;stroke:var(--dsw-alias-border-l2,rgba(100,116,139,.32));stroke-width:1.3;opacity:.78;transition:opacity .18s,stroke .18s,stroke-width .18s}
.fm-graph-edge.is-related path{stroke-dasharray:4 4}
.fm-graph-edge.is-superseded path{stroke:var(--fm-graph-arrow,#94a3b8);stroke-width:1.4;stroke-dasharray:2 5;opacity:.75}
.fm-graph-edge.is-reference path{stroke:var(--fm-graph-reference,#4f6df5);stroke-width:1.4;opacity:.62}
.fm-graph-edge.is-focused path{stroke:var(--fm-graph-reference,#4f6df5);opacity:1;stroke-width:1.8;filter:drop-shadow(0 0 2px rgba(79,109,245,.28))}
.fm-graph-edge.is-dim{opacity:.1}
.fm-graph-edge-label{font-size:9.5px;fill:var(--dsw-alias-label-tertiary,#8b949e);opacity:.85;paint-order:stroke;stroke:var(--dsw-alias-bg-base,#fff);stroke-width:2.5px;stroke-linejoin:round;pointer-events:none}
.fm-graph-foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;margin-top:8px;font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-graph-state{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;padding:24px 12px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-graph-error{color:#b26a00}
.fm-graph-spinner{width:12px;height:12px;border:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));border-top-color:var(--fm-accent,#4f6bed);border-radius:50%;animation:fm-graph-spin .8s linear infinite}
@keyframes fm-graph-spin{to{transform:rotate(360deg)}}
.fm-recycle-card{margin-top:12px;overflow:hidden}
.fm-recycle-toggle{border-radius:inherit}
.fm-recycle-body{border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));padding:10px 12px 12px;min-height:112px}
.fm-recycle-loading{padding:20px 12px}
.fm-recycle-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.fm-recycle-toolbar .fm-set-hint{flex:1;min-width:0}
.fm-recycle-item{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));border-radius:10px;margin-top:7px;background:var(--dsw-alias-bg-layer-1,transparent);transition:border-color .15s,background .15s}
.fm-recycle-item:hover{border-color:var(--dsw-alias-border-l2,rgba(128,128,128,.3))}
.fm-recycle-main{min-width:0;flex:1}
.fm-recycle-title-row{display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px}
.fm-recycle-title{font-size:12.5px;line-height:1.4;overflow-wrap:anywhere}
.fm-recycle-time{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-recycle-excerpt{margin-top:3px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.fm-recycle-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;flex:none}
.fm-recycle-empty{justify-content:flex-start;text-align:left}
.fm-recycle-empty-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-visually-hidden{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
.fm-config-actions{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}
.fm-config-preview{margin-top:8px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:10px;background:var(--dsw-alias-bg-layer-1,transparent)}
.fm-config-preview-text{font-size:12px;font-weight:600;line-height:1.4}
.fm-config-preview-keys{margin-top:3px;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8b949e);overflow-wrap:anywhere;display:grid;gap:1px}
.fm-config-preview-item.is-changed{color:var(--dsw-alias-label-primary,inherit);font-weight:550}
.fm-config-preview-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:8px}
.fm-preset-row{display:flex;align-items:center;gap:6px;min-height:40px;padding:4px 6px 4px 0;border:1px solid transparent;border-radius:10px;transition:background .15s,border-color .15s}
.fm-preset-row:hover{background:var(--fm-accent-soft,rgba(128,128,128,.06))}
.fm-preset-row.is-active{border-color:var(--fm-accent,#4f6bed);background:var(--fm-accent-soft,rgba(79,107,237,.08))}
.fm-preset-tool{min-height:28px;padding:0 6px;font-size:10.5px}
.fm-import-input-wrap{display:flex;flex-direction:column;gap:8px}
.fm-import-source{width:100%;font-size:12px}
.fm-import-text{width:100%;min-height:96px;resize:vertical;font-size:12px;line-height:1.5}
.fm-import-tools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.fm-import-tools .fm-set-hint{flex:1;min-width:160px}
.fm-import-buttons{display:flex;flex-wrap:wrap;gap:6px}
.fm-import-panel{margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16))}
.fm-import-panel-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}
.fm-import-summary{font-size:12px;line-height:1.4}
.fm-import-bulk{display:flex;gap:4px}
.fm-import-list{display:flex;flex-direction:column;gap:5px;max-height:300px;overflow:auto}
.fm-import-item{display:flex;align-items:flex-start;gap:8px;padding:7px 8px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.16));border-radius:9px;cursor:pointer;transition:border-color .15s,background .15s}
.fm-import-item:hover{border-color:var(--dsw-alias-border-l2,rgba(128,128,128,.3))}
.fm-import-item.is-picked{border-color:var(--fm-accent,#4f6bed);background:var(--fm-accent-soft,rgba(79,107,237,.06))}
.fm-import-item input{margin-top:2px;flex:none;accent-color:var(--fm-accent,#4f6bed)}
.fm-import-item-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.fm-import-item-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 7px}
.fm-import-item-title{font-size:12.5px;line-height:1.35;overflow-wrap:anywhere}
.fm-import-meta{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-import-exists{color:#b26a00}
.fm-import-excerpt{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.fm-import-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:9px}
.fm-import-actions .fm-set-hint{flex:1;min-width:150px}
.fm-hist-view-row{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px}
.fm-hist-group{display:flex;align-items:center;gap:8px;margin:10px 0 5px;font-size:10.5px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hist-group::after{content:'';flex:1;height:1px;background:var(--dsw-alias-border-l1,rgba(128,128,128,.16))}
.fm-root input:focus-visible,.fm-root textarea:focus-visible,.fm-root select:focus-visible,.fm-root .fm-graph-toggle:focus-visible,.fm-root .fm-graph-reset:focus-visible,.fm-root .fm-recycle-toggle:focus-visible{outline:2px solid var(--fm-accent,#4f6bed);outline-offset:2px}
.fm-root .fm-btn:disabled,.fm-root .fm-toggle:disabled{opacity:.5;cursor:not-allowed}
@media (pointer:coarse){.fm-root .fm-btn,.fm-root .fm-tab,.fm-root .fm-chip{min-height:40px}}
/* 参考 tercet-dsh：界面只留一种蓝色强调色，状态色只用于健康/失败提示，其余保持中性灰。 */
.fm-root{--fm-tone-info:#3b82f6;--fm-tone-ok:#10b981;--fm-tone-warn:#d97706;--fm-tone-danger:#ef4444;--fm-tone-ok-ink:#0b7a5c;--fm-tone-warn-ink:#a35a08;--fm-tone-danger-ink:#c42d3d}
.fm-root[data-theme="dark"]{--fm-tone-info:#60a5fa;--fm-tone-ok:#34d399;--fm-tone-warn:#fbbf24;--fm-tone-danger:#fb7185;--fm-tone-ok-ink:#74d6b2;--fm-tone-warn-ink:#f0c77a;--fm-tone-danger-ink:#ff9aa4}
.fm-root[data-theme] .fm-stat:nth-child(n){--fm-stat-c:var(--fm-accent,#4f6bed)}
.fm-root[data-accent="mist"]{--fm-accent:#3b82f6;--fm-accent-soft:rgba(59,130,246,.09);--fm-accent-line:rgba(59,130,246,.34)}
.fm-root[data-theme="dark"][data-accent="mist"]{--fm-accent:#7fb3ff;--fm-accent-soft:rgba(127,179,255,.14);--fm-accent-line:rgba(127,179,255,.40)}
.fm-swatch[data-swatch="mist"] .fm-swatch-dot{--sw:#3b82f6}
.fm-stat[data-tone="ready"] .fm-stat-icon{background:color-mix(in srgb,var(--fm-tone-ok) 12%,transparent);color:var(--fm-tone-ok);border-color:color-mix(in srgb,var(--fm-tone-ok) 22%,transparent)}
.fm-stat[data-tone="attention"] .fm-stat-icon{background:color-mix(in srgb,var(--fm-tone-warn) 13%,transparent);color:var(--fm-tone-warn);border-color:color-mix(in srgb,var(--fm-tone-warn) 24%,transparent)}
.fm-hf-badge.is-good{background:var(--fm-fresh-soft);color:var(--fm-tone-ok-ink);border-color:color-mix(in srgb,var(--fm-tone-ok) 30%,transparent)}
.fm-hf-badge.is-warn{background:var(--fm-fresh-warn-soft);color:var(--fm-tone-warn-ink);border-color:color-mix(in srgb,var(--fm-tone-warn) 32%,transparent)}
.fm-hf-badge.is-bad{background:color-mix(in srgb,var(--fm-tone-danger) 10%,transparent);color:var(--fm-tone-danger-ink);border-color:color-mix(in srgb,var(--fm-tone-danger) 30%,transparent)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-good{color:var(--fm-tone-ok-ink);border-color:color-mix(in srgb,var(--fm-tone-ok) 36%,transparent)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-warn{color:var(--fm-tone-warn-ink);border-color:color-mix(in srgb,var(--fm-tone-warn) 38%,transparent)}
.fm-root[data-theme="dark"] .fm-hf-badge.is-bad{color:var(--fm-tone-danger-ink);border-color:color-mix(in srgb,var(--fm-tone-danger) 38%,transparent)}
.fm-hmenu-status-dot[data-state="writing"]{background:var(--fm-tone-warn);box-shadow:0 0 0 3px color-mix(in srgb,var(--fm-tone-warn) 16%,transparent)}
.fm-hmenu-status-dot[data-state="success"]{background:var(--fm-tone-info);box-shadow:0 0 0 3px color-mix(in srgb,var(--fm-tone-info) 16%,transparent)}
.fm-graph-toggle-icon{transition:transform .22s var(--fm-ease-out),background-color .18s ease,color .18s ease}
.fm-graph-toggle:hover .fm-graph-toggle-icon{transform:translateY(-1px) scale(1.04)}
.fm-root[data-motion-buttons="off"] .fm-graph-toggle-icon{transition:none!important;transform:none!important}
@media (prefers-reduced-motion:reduce){.fm-graph-toggle-icon{transition:none!important;transform:none!important}}
.fm-graph-svg.is-reduced *{transition:none!important;animation:none!important}
@media (max-width:640px){.fm-graph-toggle{padding:11px 12px}.fm-graph-body{padding:9px 10px 10px}.fm-graph-foot{flex-direction:column}.fm-graph-reset{margin-left:auto}}
@media (prefers-reduced-motion:reduce){.fm-graph-spinner{animation:none}.fm-graph-chevron,.fm-graph-node,.fm-graph-edge path,.fm-graph-node circle{transition:none}}
/* 小元定制紧凑化：缩短舞台和控件高度，配色改为纯色点，不再让每个色块带一整行标签。 */
.fm-bot-studio-card{padding:14px 15px!important}
.fm-bot-studio-card .fm-card-head{margin-bottom:9px}
.fm-bot-studio{gap:10px}
.fm-bot-stage{min-height:0;padding:10px 14px;gap:12px;border-radius:14px}
.fm-bot-stage-face{width:68px;height:68px;border-radius:20px}
.fm-bot-stage-face .fm-bot-face{width:58px;height:58px}
.fm-bot-stage-info{flex-direction:row;align-items:center;justify-content:space-between;gap:10px}
.fm-bot-stage-copy{min-width:0;text-align:left}
.fm-bot-stage-name{font-size:12px}
.fm-bot-stage-cap{font-size:10.5px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-bot-stage-state{width:28px;height:28px;border-radius:9px}
.fm-bot-stage-state .fm-bot-face{width:19px;height:19px}
.fm-bot-controls{gap:8px}
.fm-bot-tab-hint{margin:-1px 2px 0;font-size:10.5px;line-height:1.4}
.fm-bot-group{padding:8px 10px 9px;border-radius:11px}
.fm-bot-group+.fm-bot-group{margin-top:8px}
.fm-bot-group-head{margin-bottom:6px}
.fm-bot-group-hint{font-size:10px;line-height:1.35}
.fm-bot-group-body{gap:8px 12px}
.fm-bot-field{gap:4px}
.fm-bot-field-hint{font-size:10px;line-height:1.35}
.fm-bot-color-row{align-items:center;gap:7px;flex-wrap:wrap}
.fm-bot-color-row .fm-bot-colors{flex:0 1 auto;flex-wrap:wrap;gap:6px}
.fm-bot-color-row .fm-bot-color,.fm-bot-color{width:28px;height:28px;min-height:28px;padding:0;gap:0;border-radius:50%;justify-content:center;font-size:0}
.fm-bot-color-dot{width:18px;height:18px;border-radius:50%}
.fm-bot-more-colors{flex:0 1 108px;min-width:88px}
.fm-bot-more-colors .fm-select{width:100%;height:28px;padding:0 22px 0 8px;border-radius:9px;font-size:10.5px}
.fm-bot-outfits{gap:6px}
.fm-bot-outfit-option{padding:5px 4px;gap:3px;border-radius:10px}
.fm-bot-outfit-preview{width:42px;height:42px;border-radius:10px}
.fm-bot-outfit-preview .fm-bot-face{width:34px;height:34px}
.fm-bot-outfit-name{font-size:10px}
.fm-bot-detail-modes{gap:6px}
.fm-bot-detail-option{padding:4px 3px;gap:2px;border-radius:9px}
.fm-bot-detail-preview{width:30px;height:30px;border-radius:8px}
.fm-bot-detail-preview .fm-bot-face{width:24px;height:24px}
.fm-bot-detail-name{font-size:9.5px}
.fm-bot-outfit-g{pointer-events:none}
/* 状态按钮五种显示方式最终校准：纯小元不再留文字宽度，文字+小元并排，状态联动只显示当前项。 */
.fm-hbtn[data-display="kaomoji"]{height:30px;padding:0 7px;gap:4px}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-label{display:inline-flex;align-items:center;justify-content:center;width:28px;min-width:28px;max-width:28px;height:28px;overflow:visible}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face-slot{width:28px;min-width:28px;height:28px;opacity:1;transform:none}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face{width:28px;min-width:28px;max-width:28px;height:28px}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face .fm-bot-face{display:block;width:24px;height:24px;margin:0;transform:none}
.fm-hbtn[data-display="kaomoji"] .fm-hbtn-face:hover .fm-bot-face{transform:scale(1.22)}
.fm-hbtn[data-display="both"]{height:30px;padding:0 8px;gap:5px}
.fm-hbtn[data-display="both"] .fm-hbtn-label{display:inline-flex;align-items:center;justify-content:flex-start;width:auto;min-width:0;max-width:none;height:28px;gap:5px;overflow:visible}
.fm-hbtn[data-display="both"] .fm-hbtn-label-text{position:static;grid-area:auto;opacity:1;transform:none;animation:none;visibility:visible}
.fm-hbtn[data-display="both"] .fm-hbtn-face-slot{display:inline-flex;align-items:center;justify-content:center;width:26px;min-width:26px;height:28px;opacity:1;transform:none}
.fm-hbtn[data-display="both"] .fm-hbtn-face{width:26px;min-width:26px;max-width:26px;height:28px}
.fm-hbtn[data-display="both"] .fm-hbtn-face .fm-bot-face{display:block;width:24px;height:24px;margin:0;transform:none}
.fm-hbtn[data-display="status"]{height:30px}
.fm-hbtn[data-display="status"] .fm-hbtn-label{height:28px}
.fm-hbtn[data-display="status"] .fm-hbtn-face-slot{height:28px;min-height:28px;max-height:28px}
.fm-hbtn[data-display="status"] .fm-hbtn-face{width:32px;min-width:32px;max-width:32px;height:28px}
.fm-hbtn[data-display="status"] .fm-hbtn-face .fm-bot-face{width:24px;height:24px}
.fm-hbtn[data-display="none"]{height:30px;padding:0 7px;gap:4px}
.fm-hbtn[data-display="none"] .fm-hbtn-label{display:none}
/* === 1.3.4 修复批次：固定按钮宽度 / 紧凑开关 / 目录两栏 / 气泡预览 / 可拖拽拉拽 === */
.fm-hbtn{width:var(--fm-hbtn-width,100px);min-width:var(--fm-hbtn-width,100px);max-width:var(--fm-hbtn-width,100px);box-sizing:border-box;justify-content:center;padding:0 6px!important;gap:4px!important;overflow:hidden}
.fm-hbtn[data-display="both"] .fm-hbtn-label{position:relative;justify-content:center;min-width:62px;padding:0 2px}
.fm-hbtn[data-display="both"] .fm-hbtn-label-text{position:absolute!important;inset:0;z-index:0;display:inline-flex!important;align-items:center;justify-content:center;font-size:10.5px;line-height:1;letter-spacing:0;white-space:nowrap}
.fm-hbtn[data-display="both"] .fm-hbtn-face-slot{position:relative;z-index:1;width:22px;min-width:22px}
.fm-hbtn[data-display="both"] .fm-hbtn-face{width:22px;min-width:22px;max-width:22px}
.fm-hbtn[data-display="both"] .fm-hbtn-face .fm-bot-face{width:20px;height:20px}
.fm-status-options{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.fm-status-option{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;transition:background-color .18s ease,border-color .18s ease,color .18s ease,opacity .18s ease}
.fm-status-option:hover:not(:disabled){border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-status-option.is-on{background:var(--fm-accent-soft);border-color:var(--fm-accent-line);color:var(--fm-accent)}
.fm-status-option.is-on .fm-status-option-dot{background:var(--fm-accent);border-color:var(--fm-accent)}
.fm-status-option:disabled{opacity:.42;cursor:not-allowed}
.fm-status-option-dot{width:7px;height:7px;border-radius:50%;border:1px solid currentColor;background:transparent;flex:none}
.fm-status-width-row{display:flex;align-items:center;gap:10px;margin-top:9px;padding-top:9px;border-top:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.09))}
.fm-status-width-row .fm-set-label{flex:none;font-size:11.5px;margin:0}
.fm-status-width-slider{flex:1;min-width:80px;accent-color:var(--fm-accent);cursor:pointer}
.fm-status-width-val{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);font-variant-numeric:tabular-nums;min-width:38px;text-align:right}
.fm-status-showcase .fm-status-preview-pill{width:var(--fm-hbtn-width,100px);min-width:var(--fm-hbtn-width,100px);max-width:var(--fm-hbtn-width,100px);box-sizing:border-box;justify-content:center;overflow:hidden}
/* 设置顶部导航：隐藏横向滚动条，只保留可点击标签 */
.fm-set-nav{scrollbar-width:none;-ms-overflow-style:none;gap:3px;padding:4px}
.fm-set-nav::-webkit-scrollbar{display:none;width:0;height:0}
.fm-set-nav .fm-set-nav-link{padding:0 7px;font-size:11px;gap:4px}
.fm-set-nav .fm-set-nav-link .fm-icon{width:11px;height:11px;flex:none}
/* 小元定制：装扮与细节并排紧凑 */
.fm-bot-studio{gap:10px}
.fm-bot-stage{min-height:0;padding:8px 12px;gap:8px}
.fm-bot-stage-face{width:54px;height:54px;border-radius:16px}
.fm-bot-stage-face .fm-bot-face{width:46px;height:46px}
.fm-bot-controls{gap:8px}
.fm-bot-section{gap:8px 10px;padding-top:10px}
.fm-bot-section .fm-bot-group{padding:7px 9px 8px;border-radius:10px}
.fm-bot-outfit-preview{width:32px;height:32px}
.fm-bot-outfit-preview .fm-bot-face{width:26px;height:26px}
.fm-bot-detail-preview{width:26px;height:26px}
.fm-bot-detail-preview .fm-bot-face{width:20px;height:20px}
/* 目录二级标签 + 固定两栏 */
.fm-subtabs{display:flex;align-items:center;gap:4px;width:max-content;max-width:100%;margin-bottom:8px;padding:3px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-subtab{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background-color .18s ease,color .18s ease}
.fm-subtab:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-subtab.is-on{background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-layout.split.is-directory{grid-template-columns:minmax(280px,1.08fr) minmax(260px,.92fr);align-items:start}
.fm-layout.split.is-directory.is-graph{grid-template-columns:minmax(300px,1.3fr) minmax(220px,.7fr)}
.fm-layout.split.is-directory .fm-tree-pane{min-width:0}
.fm-layout.split.is-directory .fm-side{position:static!important;top:auto!important;max-height:none!important;overflow:visible!important}
.fm-layout.split.is-directory .fm-outline-list{max-height:none;overflow:visible;padding-right:0;overscroll-behavior:auto}
.fm-layout.split.is-directory .fm-tree-card{position:relative}
.fm-detail-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:clamp(190px,34vh,280px);color:var(--dsw-alias-label-tertiary,#8b949e);text-align:center;border-style:dashed}
.fm-detail-empty-text{font-size:12px;line-height:1.55;max-width:220px}
.fm-graph-card.is-embedded{position:static;margin:0;border-radius:14px;box-shadow:none;overflow:hidden}
.fm-graph-card.is-embedded .fm-graph-head{padding:9px 11px 7px;border-bottom:0}
.fm-graph-card.is-embedded .fm-graph-toggle-sub{display:none}
.fm-graph-card.is-embedded .fm-graph-body{padding:8px 9px 9px}
.fm-graph-card.is-embedded .fm-graph-foot{padding:6px 2px 0;font-size:10.5px}
.fm-graph-card.is-embedded .fm-graph-canvas-wrap{height:clamp(240px,38vh,360px)}
.fm-graph-card.is-embedded .fm-graph-canvas-wrap .fm-graph-svg{height:100%;touch-action:none}
.fm-root[data-theme="dark"] .fm-subtabs{background:rgba(255,255,255,.04)}
@media (max-width:900px){
  .fm-layout.split.is-directory,.fm-layout.split.is-directory.is-graph{grid-template-columns:minmax(0,1fr)}
  .fm-layout.split.is-directory .fm-tree-pane{display:block}
}
/* 气泡整体样式：可视化预览卡 */
.fm-bubble-style-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:7px;width:100%}
.fm-bubble-style-card{display:flex;flex-direction:column;align-items:center;gap:5px;padding:7px 6px 6px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));border-radius:11px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;cursor:pointer;transition:border-color .18s ease,background-color .18s ease,color .18s ease,transform .18s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-bubble-style-card:hover{transform:translateY(-1px);border-color:var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bubble-style-card.is-active{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-bubble-style-stage{display:flex;align-items:center;justify-content:center;width:100%;height:36px;padding:3px 5px;box-sizing:border-box;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);overflow:hidden}
.fm-bubble-style-card.is-active .fm-bubble-style-stage{background:color-mix(in srgb,var(--fm-accent) 8%,var(--dsw-alias-bg-layer-1,#fff))}
.fm-bubble-style-sample.fm-bot-bubble{position:static!important;inset:auto!important;transform:none!important;translate:none!important;animation:none!important;opacity:1!important;display:inline-flex!important;align-items:center;max-width:100%;min-height:0!important;margin:0!important;padding:4px 8px!important;font-size:10px!important;line-height:1.2!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;box-shadow:none!important}
.fm-bubble-style-sample.fm-bot-bubble::after{display:none!important}
.fm-bubble-style-sample .fm-bot-bubble-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-bubble-style-sample[data-bubble-style="minimal"]{border-radius:999px}
.fm-bubble-style-sample[data-bubble-style="glass"]{background:linear-gradient(135deg,rgba(255,255,255,.78),rgba(230,238,255,.42));border:1px solid var(--fm-accent-line);color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bubble-style-sample[data-bubble-style="terminal"]{background:#0d1520!important;border:1px solid rgba(124,255,178,.48)!important;color:#a8ffc4!important;font-family:var(--fm-font-code)}
.fm-bubble-style-sample[data-bubble-style="pixel"]{border-radius:3px!important;border:2px solid var(--dsw-alias-border-l2,rgba(0,0,0,.35))!important;font-family:var(--fm-font-code);font-weight:700}
.fm-bubble-style-name{font-size:10px;font-weight:600;line-height:1.25;text-align:center}
/* 更新区：自动检查下拉紧贴检测按钮左侧 */
.fm-update-actions{flex-wrap:wrap;align-items:center;gap:7px}
.fm-update-auto-inline{display:flex;align-items:center;flex:none;max-width:172px}
.fm-update-auto-inline .fm-select{height:30px;font-size:11px}
/* 可拖拽小元：拉扯时整体位移 + 沿拉扯方向拉长/侧向压扁 + 轻微倾斜，松手弹回 */
.fm-bot-face[data-bot-draggable="true"]{touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;transform-origin:50% 58%;transform:translate3d(var(--fm-bot-pull-x,0px),var(--fm-bot-pull-y,0px),0) rotate(var(--fm-bot-pull-angle,0deg)) scale(var(--fm-bot-pull-sx,1),var(--fm-bot-pull-sy,1)) rotate(calc(var(--fm-bot-pull-angle,0deg) * -1)) rotate(var(--fm-bot-pull-rot,0deg));transition:transform .66s cubic-bezier(.2,1.55,.36,1);will-change:transform}
.fm-bot-face[data-bot-draggable="true"][data-bot-dragging="true"]{cursor:grabbing;transition:none;z-index:6}
@media (prefers-reduced-motion:reduce){
  .fm-bot-face[data-bot-draggable="true"]{transition:none}
}
/* === 1.3.5 修复：文字叠在小元背后、宽度实时生效、状态点保持语义色、舞台不遮挡 === */
.fm-hbtn[data-display="both"]{gap:3px;padding:0 5px!important}
.fm-hbtn[data-display="both"] .fm-hbtn-label{position:relative;display:inline-grid;place-items:center;flex:1 1 auto;width:auto;min-width:0;max-width:none;height:28px;padding:0;overflow:hidden}
.fm-hbtn[data-display="both"] .fm-hbtn-label-text{position:absolute!important;inset:0;z-index:0;display:inline-flex!important;align-items:center;justify-content:center;font-size:10.5px;line-height:1;letter-spacing:0;white-space:nowrap;opacity:1!important;visibility:visible!important;transform:none!important;animation:none!important}
.fm-hbtn[data-display="both"] .fm-hbtn-face-slot{grid-area:1/1;position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;width:24px;min-width:24px;max-width:24px;height:26px}
.fm-hbtn[data-display="both"] .fm-hbtn-face{width:24px;min-width:24px;max-width:24px;height:26px}
.fm-hbtn[data-display="both"] .fm-hbtn-face .fm-bot-face{width:22px;height:22px}
.fm-status-showcase[data-mode="both"] .fm-status-preview-pill{gap:4px;padding:0 6px}
.fm-status-showcase[data-mode="both"] .fm-status-preview-label{position:relative;display:inline-grid;place-items:center;flex:1 1 auto;width:auto;min-width:0;max-width:none;height:26px;overflow:hidden}
.fm-status-showcase[data-mode="both"] .fm-status-preview-both-text{position:absolute!important;inset:0;z-index:0;display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:0;font-size:10.5px;line-height:1;letter-spacing:0;white-space:nowrap}
.fm-status-showcase[data-mode="both"] .fm-status-preview-face{grid-area:1/1;position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px}
.fm-bot-stage{gap:12px}
.fm-bot-stage-face{z-index:2}
.fm-bot-stage-info{position:relative;z-index:1;flex:1 1 auto;min-width:0}
/* 舞台小元始终装在舞台按钮内，窄屏下不再溢出压住“你的小元”文字 */
.fm-bot-stage-face .fm-bot-face{width:calc(100% - 12px)!important;height:calc(100% - 12px)!important;max-width:calc(100% - 12px);max-height:calc(100% - 12px)}
.fm-bot-tabs-row{flex-wrap:wrap;row-gap:6px}
.fm-bot-tabs-row .fm-bot-tabs{flex:0 1 auto;min-width:0;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
.fm-bot-tabs-row .fm-bot-tabs::-webkit-scrollbar{display:none}
.fm-bot-tabs-row .fm-bot-tab{flex:1 1 0;min-width:max-content;white-space:nowrap}
/* 设置项说明收起：名字后的圆圈问号，悬停/聚焦显示气泡 */
.fm-bot-tabs-row{display:flex;align-items:center;gap:7px;min-width:0}
.fm-bot-tabs-row .fm-bot-tabs{flex:0 1 auto;min-width:0}
.fm-help-tip{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;margin-left:5px;vertical-align:middle;cursor:help;outline:none}
.fm-help-mark{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;border:1px solid color-mix(in srgb,currentColor 48%,transparent);font-size:9.5px;font-weight:700;line-height:1;color:var(--dsw-alias-label-tertiary,#8b949e);background:transparent;transition:color .15s ease,border-color .15s ease,background-color .15s ease}
.fm-help-tip:hover .fm-help-mark,.fm-help-tip:focus-visible .fm-help-mark{color:var(--fm-accent,var(--dsw-alias-state-business-primary,#4f6bed));border-color:var(--fm-accent,var(--dsw-alias-state-business-primary,#4f6bed));background:var(--fm-accent-soft,rgba(79,107,237,.1))}
.fm-help-tip:focus-visible .fm-help-mark{outline:2px solid var(--fm-accent-line,rgba(79,107,237,.38));outline-offset:1px}
.fm-help-bubble{position:absolute;left:-2px;top:calc(100% + 8px);transform:translateY(-3px);width:max-content;min-width:140px;max-width:260px;padding:8px 10px;border-radius:9px;background:var(--dsw-alias-label-primary,#1f2328);color:var(--dsw-alias-bg-base,#fff);font-size:11px;font-weight:450;line-height:1.55;letter-spacing:0;text-align:left;white-space:normal;box-shadow:0 10px 26px rgba(0,0,0,.2);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .14s ease,transform .14s ease,visibility .14s;z-index:80}
.fm-help-tip:hover .fm-help-bubble,.fm-help-tip:focus-visible .fm-help-bubble,.fm-help-tip:focus-within .fm-help-bubble{opacity:1;visibility:visible;transform:translateY(0)}
/* 1.3.6 bugfix batch */
/* 滑栏选中块改为纯白玻璃，不再描强调色蓝边 */
.fm-bot-tab-ind{background:rgba(255,255,255,.96)!important;box-shadow:0 1px 2px rgba(0,0,0,.10),0 0 0 1px rgba(0,0,0,.05)!important}
.fm-root[data-theme="dark"] .fm-bot-tab-ind{background:rgba(255,255,255,.10)!important;box-shadow:0 1px 2px rgba(0,0,0,.35),0 0 0 1px rgba(255,255,255,.08)!important}
/* 强调色一行：窄宽下标签不竖排，色块换行 */
.fm-set-row:has(.fm-swatches){flex-wrap:wrap;row-gap:8px}
.fm-set-row:has(.fm-swatches)>.fm-set-info{flex:0 0 auto;max-width:max-content;white-space:nowrap}
.fm-swatch{white-space:nowrap;flex:0 0 auto}
.fm-bot-outfits{grid-column:1/-1;min-width:0}
.fm-bot-outfit-option{min-width:0}
.fm-preset-card{align-self:flex-start!important;height:auto!important}
.fm-preset-row{min-height:0!important;padding:4px 6px!important}
.fm-preset-row + .fm-preset-row{margin-top:3px}
.fm-swatch{white-space:nowrap;flex:0 0 auto;position:relative}
.fm-swatch-custom{cursor:pointer;overflow:hidden}
.fm-swatch-custom input[type="color"]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0;padding:0}
.fm-swatch-custom .fm-swatch-dot{box-shadow:inset 0 0 0 1px rgba(255,255,255,.35),0 0 0 1px rgba(0,0,0,.12)}
.fm-status-options{gap:4px}
.fm-status-option{border-color:transparent!important;background:transparent!important;box-shadow:none!important;opacity:.56}
.fm-status-option.is-on{opacity:1;background:var(--fm-accent-soft)!important;color:var(--fm-accent)!important}
.fm-status-option:disabled{opacity:.3}
.fm-hbtn[data-display="minimal"],.fm-hbtn[data-display="none"]{width:30px!important;min-width:30px!important;max-width:30px!important;height:30px!important;min-height:30px!important;padding:0!important;gap:0!important;justify-content:center!important;border-radius:9px!important}
.fm-hbtn[data-display="minimal"] .fm-hbtn-label,.fm-hbtn[data-display="none"] .fm-hbtn-label{display:none!important}
.fm-hbtn[data-display="minimal"] .fm-hbtn-chevron,.fm-hbtn[data-display="none"] .fm-hbtn-chevron{display:none!important}
.fm-hbtn[data-display="minimal"] .fm-hbtn-dot,.fm-hbtn[data-display="none"] .fm-hbtn-dot{position:relative!important;inset:auto!important;margin:0!important}
.fm-status-showcase[data-mode="minimal"] .fm-status-preview-pill{width:30px!important;min-width:30px!important;max-width:30px!important;height:30px!important;padding:0!important;gap:0!important;justify-content:center!important;border-radius:9px!important}
.fm-status-showcase[data-mode="minimal"] .fm-status-preview-label{display:none!important}
.fm-status-showcase[data-mode="minimal"] .fm-status-preview-pill > svg{display:none!important}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot){position:relative}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="disabled"]{background:transparent!important;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 58%,transparent)!important}
:is(.fm-hbtn-dot,.fm-hmenu-status-dot)[data-state="disabled"]::before{content:"";position:absolute;left:50%;top:50%;width:132%;height:1.4px;border-radius:2px;background:var(--dsw-alias-label-tertiary,#8b949e);transform:translate(-50%,-50%) rotate(-45deg);pointer-events:none}
.fm-project[data-state="disabled"] .fm-orb{position:relative}
.fm-project[data-state="disabled"] .fm-orb::before{content:"";position:absolute;left:50%;top:50%;width:112%;height:1.5px;border-radius:2px;background:var(--dsw-alias-label-tertiary,#8b949e);transform:translate(-50%,-50%) rotate(-45deg);pointer-events:none}
.fm-bot-detail-modes{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important}
.fm-bot-detail-option{flex-direction:row-reverse!important;align-items:center!important;justify-content:space-between!important;min-height:0!important;padding:5px 8px!important;gap:6px!important;text-align:left!important}
.fm-bot-detail-option .fm-bot-detail-name{flex:1 1 auto;min-width:0;font-size:10.5px!important;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}
.fm-bot-detail-option .fm-bot-detail-preview{flex:none;width:28px!important;height:28px!important;margin:0!important}
.fm-lit-toggle{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 62%,transparent);color:var(--dsw-alias-label-tertiary,#8b949e);font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,color .16s ease}
.fm-lit-toggle.is-on{color:var(--fm-accent);border-color:var(--fm-accent-line);background:var(--fm-accent-soft);box-shadow:0 0 0 2px color-mix(in srgb,var(--fm-accent-soft) 68%,transparent)}
.fm-lit-dot{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.5}
.fm-lit-toggle.is-on .fm-lit-dot{opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--fm-accent) 18%,transparent)}
.fm-lit-toggle:disabled,.fm-lit-btn:disabled{opacity:.45;cursor:not-allowed}
.fm-lit-options{display:inline-flex;flex-wrap:wrap;gap:5px}
.fm-lit-btn{height:26px;padding:0 10px;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-tertiary,#8b949e);font:inherit;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease,box-shadow .16s ease}
.fm-lit-btn.is-on{color:var(--fm-accent);background:var(--fm-accent-soft);box-shadow:inset 0 0 0 1px var(--fm-accent-line)}
.fm-lit-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary,#1f2328)}
.fm-import-launcher{display:inline-flex}
.fm-import-open{height:26px!important;padding:0 8px!important;font-size:11px!important;gap:4px!important;white-space:nowrap}
.fm-import-modal{position:fixed;inset:0;z-index:1400;display:grid;place-items:center;padding:24px;background:rgba(15,20,30,.42);backdrop-filter:blur(3px)}
.fm-import-modal-card{width:min(680px,100%);max-height:86vh;overflow:auto;border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.3);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-import-modal-card .fm-import-card{border:0;box-shadow:none;margin:0;background:transparent}
.fm-import-modal-card .fm-import-card.is-modal{padding:16px}
.fm-import-close{height:26px;white-space:nowrap}
.fm-foot{justify-content:space-between;align-items:center;gap:12px}
.fm-foot-note{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hist-density.is-heatmap{grid-template-columns:repeat(7,20px)!important;grid-auto-rows:20px!important;gap:5px!important;padding:8px 0 2px!important;margin:2px 0 2px}
.fm-hist-density.is-heatmap .fm-hist-density-cell{position:relative;width:20px!important;height:20px!important;border-radius:5px!important}
.fm-hist-density.is-heatmap .fm-hist-density-cell:hover,.fm-hist-density.is-heatmap .fm-hist-density-cell:focus-visible{transform:scale(1.08);z-index:6;outline:none}
.fm-heat-tip{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translate(-50%,4px);display:flex;flex-direction:column;gap:2px;min-width:128px;max-width:220px;padding:7px 9px;border-radius:8px;background:var(--dsw-alias-label-primary,#1f2328);color:var(--dsw-alias-bg-base,#fff);font-size:10.5px;line-height:1.45;white-space:normal;text-align:left;box-shadow:0 8px 22px rgba(0,0,0,.18);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .12s ease,transform .12s ease;z-index:50}
.fm-hist-density-cell:hover .fm-heat-tip,.fm-hist-density-cell:focus-visible .fm-heat-tip{opacity:1;visibility:visible;transform:translate(-50%,0)}
.fm-hist-density-cell:nth-child(7n+1) .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+2) .fm-heat-tip{left:0;transform:translate(0,4px)}
.fm-hist-density-cell:nth-child(7n+1):hover .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+2):hover .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+1):focus-visible .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+2):focus-visible .fm-heat-tip{transform:translate(0,0)}
.fm-hist-density-cell:nth-child(7n) .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+6) .fm-heat-tip{left:auto;right:0;transform:translate(0,4px)}
.fm-hist-density-cell:nth-child(7n):hover .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+6):hover .fm-heat-tip,.fm-hist-density-cell:nth-child(7n):focus-visible .fm-heat-tip,.fm-hist-density-cell:nth-child(7n+6):focus-visible .fm-heat-tip{transform:translate(0,0)}
.fm-heat-tip strong{font-size:11px;font-weight:650}
.fm-heat-tip-title{opacity:.82;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical}
.fm-heat-tip-empty{opacity:.65}
.fm-style-chips{gap:5px!important;margin-top:6px!important}
.fm-style-chip{height:26px!important;padding:0 8px!important;font-size:10.5px!important}
.fm-style-detail{padding:8px 9px!important;gap:6px!important}
.fm-style-detail-desc{font-size:11px!important;line-height:1.5!important;overflow-wrap:anywhere}
.fm-style-example{padding:6px 8px!important;margin-top:4px!important}
.fm-outline-list,.fm-tree-card,.fm-tree-pane{touch-action:pan-y;overscroll-behavior:auto}
.fm-outline-list{max-height:none!important;overflow:visible!important}
.fm-set-nav{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 96%,transparent)!important;border-color:transparent!important;z-index:20}
.fm-set-nav-link[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff)!important;color:var(--dsw-alias-label-primary,#1f2328)!important;box-shadow:0 1px 2px rgba(0,0,0,.08),0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.10)) 80%,transparent)!important;border-color:transparent!important}
.fm-card:has(.fm-select-menu-wrap.is-open){overflow:visible!important;z-index:70}
.fm-select-menu{z-index:130!important}
.fm-bot-select-box,.fm-select-wrap{overflow:visible}
.fm-root{--fm-g-node:var(--fm-accent);--fm-graph-reference:var(--fm-accent);--fm-graph-arrow:var(--dsw-alias-label-tertiary,#8b949e);--fm-graph-bg:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f5f6f8) 52%,var(--dsw-alias-bg-base,#fff));--fm-graph-star:transparent;--fm-graph-grid:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 18%,transparent)}
.fm-root[data-theme="dark"]{--fm-g-node:var(--fm-accent);--fm-graph-reference:var(--fm-accent);--fm-graph-arrow:var(--dsw-alias-label-tertiary,#7f8a9d);--fm-graph-bg:#111418;--fm-graph-star:transparent;--fm-graph-grid:rgba(255,255,255,.10)}
.fm-root .fm-graph-canvas-wrap{background:var(--fm-graph-bg)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.04)!important}
.fm-root[data-theme="dark"] .fm-graph-canvas-wrap{background:var(--fm-graph-bg)!important;box-shadow:none!important}
.fm-root[data-theme="dark"] .fm-graph-canvas-wrap .fm-graph-node circle{filter:drop-shadow(0 1px 3px rgba(0,0,0,.35))!important}
.fm-root[data-theme="dark"] .fm-graph-node:hover circle,.fm-root[data-theme="dark"] .fm-graph-node.is-focused circle{filter:drop-shadow(0 0 8px color-mix(in srgb,var(--fm-accent) 40%,transparent))!important}
.fm-layout.split.is-directory.is-graph{grid-template-columns:minmax(0,1fr)!important}
.fm-layout.split.is-directory.is-graph:not(.has-detail) .fm-side{display:none!important}
@media (min-width:901px){.fm-layout.split.is-directory.is-graph.has-detail{grid-template-columns:minmax(300px,1.3fr) minmax(220px,.7fr)!important}}
.fm-graph-node.is-project circle{stroke-width:3;filter:drop-shadow(0 4px 10px color-mix(in srgb,var(--fm-accent) 28%,transparent))}
.fm-graph-node.is-project .fm-graph-node-label{font-weight:800;letter-spacing:.06em}
.fm-graph-node-mark{font-size:13px;font-weight:800;fill:var(--dsw-alias-bg-base,#fff);pointer-events:none;user-select:none}
.fm-graph-edge.is-project path{stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b949e) 38%,transparent);stroke-width:1;opacity:.55;stroke-dasharray:none}
.fm-graph-edge.is-project.is-focused path{stroke:var(--fm-accent);opacity:.9;stroke-width:1.5}
.fm-graph-edge.is-focused path{stroke:var(--fm-accent);filter:drop-shadow(0 0 2px color-mix(in srgb,var(--fm-accent) 35%,transparent))}
@media (prefers-reduced-motion:reduce){.fm-help-bubble{transition:none}}
/* 1.3.7：小元轮廓造型、装扮角色卡与轻微呼吸姿态 */
.fm-bot-shapes{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;width:100%}
.fm-bot-shape-option{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding:6px 2px 5px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 58%,transparent);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-bot-shape-option:hover{border-color:var(--fm-accent-line);background:var(--dsw-alias-bg-layer-1,#fff);transform:translateY(-1px)}
.fm-bot-shape-option:active{transform:scale(.96)}
.fm-bot-shape-option:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-bot-shape-option.on{border-color:var(--fm-accent-line);background:var(--fm-accent-soft);color:var(--fm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--fm-accent-soft) 35%,transparent)}
.fm-bot-shape-preview{display:grid;place-items:center;width:40px;height:40px}
.fm-bot-shape-preview .fm-bot-face{width:34px;height:34px}
.fm-bot-shape-name{font-size:10px;font-weight:600;line-height:1.25;white-space:nowrap}
.fm-root[data-theme="dark"] .fm-bot-shape-option{border-color:rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
.fm-root[data-motion-buttons="off"] .fm-bot-shape-option{transition:none!important}
@media (max-width:700px){.fm-bot-shapes{grid-template-columns:repeat(4,minmax(0,1fr))}}
.fm-bot-outfits{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:7px!important}
.fm-bot-outfit-option{flex-direction:row!important;align-items:center!important;text-align:left;gap:9px!important;padding:6px 8px!important;border-radius:12px!important}
.fm-bot-outfit-preview{width:46px!important;height:46px!important;flex:none;border-radius:12px!important;background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--fm-outfit-tint,#8b96a8) 22%,var(--dsw-alias-bg-layer-1,#fff)) 0%,color-mix(in srgb,var(--fm-outfit-tint,#8b96a8) 7%,var(--dsw-alias-bg-layer-1,#fff)) 72%)!important}
.fm-bot-outfit-preview .fm-bot-face{width:38px!important;height:38px!important}
.fm-bot-outfit-copy{display:flex;flex-direction:column;gap:2px;min-width:0;align-items:flex-start}
.fm-bot-outfit-name{font-size:11.5px!important;font-weight:650;line-height:1.3;white-space:nowrap;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-bot-outfit-option.on .fm-bot-outfit-name{color:var(--fm-accent)}
.fm-bot-outfit-desc{font-size:10px;line-height:1.35;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.fm-root[data-theme="dark"] .fm-bot-outfit-preview{background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--fm-outfit-tint,#8b96a8) 26%,rgba(255,255,255,.06)) 0%,rgba(255,255,255,.03) 72%)!important}
.fm-root[data-theme="dark"] .fm-bot-outfit-name{color:var(--dsw-alias-label-primary,#e6e8ec)}
.fm-bot-face[data-bot-anim="on"][data-bot-shape]:not([data-bot-shape="round"]) .fm-bot-pose{transform-box:fill-box;transform-origin:50% 64%;animation:fm-bot-shape-pose 6.2s ease-in-out infinite}
@keyframes fm-bot-shape-pose{0%,100%{transform:translate(0px,0px) rotate(-1.6deg) scale(1,1)}32%{transform:translate(-.4px,-.9px) rotate(1.3deg) scale(1.018,.984)}66%{transform:translate(.4px,.5px) rotate(2deg) scale(.986,1.014)}}
.fm-root[data-motion="reduced"] .fm-bot-pose{animation:none!important}
.fm-tidy-report{margin-top:10px;padding:10px;border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l2,#e3e8ef)}
.fm-tidy-report-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px}
.fm-tidy-report-list{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.fm-tidy-report-row{display:flex;align-items:center;gap:6px;min-width:0;font-size:12px;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-report-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-tidy-status{flex:none;display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:5px;font-size:10.5px;font-weight:600;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e3e8ef);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-tidy-status.is-added{color:#1a7f5a;border-color:rgba(26,127,90,.35);background:rgba(26,127,90,.09)}
.fm-tidy-status.is-changed{color:#9a6700;border-color:rgba(154,103,0,.35);background:rgba(154,103,0,.09)}
.fm-tidy-status.is-removed{color:#b42318;border-color:rgba(180,35,24,.3);background:rgba(180,35,24,.08)}
.fm-tidy-report-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}
.fm-tidy-diff{margin-top:8px;padding:8px;max-height:260px;overflow:auto;border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e3e8ef)}
.fm-tidy-diff-entry+.fm-tidy-diff-entry{margin-top:8px;padding-top:8px;border-top:1px dashed var(--dsw-alias-border-l2,#e3e8ef)}
.fm-tidy-diff-title{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;margin-bottom:4px;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tidy-diff-line{display:flex;align-items:flex-start;gap:4px;font-size:11px;line-height:1.55;word-break:break-word}
.fm-tidy-diff-line code{font-family:inherit;white-space:pre-wrap}
.fm-tidy-diff-line.is-add{color:#1a7f5a}
.fm-tidy-diff-line.is-del{color:#b42318}
.fm-root[data-theme="dark"] .fm-tidy-diff-line.is-add{color:#56d39a}
.fm-root[data-theme="dark"] .fm-tidy-diff-line.is-del{color:#ff8f85}
.fm-hmenu-writes{border-top:1px dashed var(--dsw-alias-border-l2,#e3e8ef);margin-top:2px;padding-top:6px}
.fm-hmenu-write-item{display:flex!important;align-items:center;gap:6px;grid-template-columns:none!important}
.fm-hmenu-write-item .fm-hmenu-recall-open{flex:1;width:auto}
.fm-hmenu-write-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600}
.fm-hmenu-write-action{flex:none;font-size:10px;line-height:1;padding:3px 5px;border-radius:5px;border:1px solid var(--dsw-alias-border-l2,#e3e8ef);color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap}
.fm-hmenu-write-action.is-add{color:#1a7f5a;border-color:rgba(26,127,90,.35);background:rgba(26,127,90,.08)}
.fm-hmenu-write-action.is-update{color:#9a6700;border-color:rgba(154,103,0,.35);background:rgba(154,103,0,.08)}
.fm-hmenu-write-action.is-delete{color:#b42318;border-color:rgba(180,35,24,.3);background:rgba(180,35,24,.07)}
.fm-hmenu-write-undo{align-self:center}
.fm-root[data-theme="dark"] .fm-hmenu-write-action.is-add{color:#56d39a}
.fm-root[data-theme="dark"] .fm-hmenu-write-action.is-update{color:#e3b341}
.fm-root[data-theme="dark"] .fm-hmenu-write-action.is-delete{color:#ff8f85}
/* === 统一设计规则（全界面共用；规范见 memory/skill/dsh-meta-memory-design-rules）=== */
.fm-root{
  --fm-space-1:4px;--fm-space-2:8px;--fm-space-3:12px;--fm-space-4:16px;--fm-space-5:20px;--fm-space-6:24px;
  --fm-radius-card:16px;--fm-radius-control:9px;--fm-radius-sm:8px;--fm-radius-pill:999px;
  --fm-control-h:30px;--fm-control-h-sm:26px;
  --fm-font-xs:11px;--fm-font-sm:12px;--fm-font-base:12.5px;--fm-font-title:13.5px;
  --fm-border-card:color-mix(in srgb,var(--fm-accent) 8%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  --fm-border-card-hover:color-mix(in srgb,var(--fm-accent) 20%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));
  --fm-surface-card:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fff) 96%,var(--fm-accent) 4%) 0%,var(--dsw-alias-bg-layer-1,#fff) 96%);
  --fm-shadow-card:0 14px 34px -30px rgba(15,23,42,.35),0 1px 2px rgba(15,23,42,.04);
  --fm-shadow-card-hover:0 18px 40px -30px rgba(15,23,42,.42),0 1px 2px rgba(15,23,42,.05);
}
.fm-root[data-theme="dark"]{
  --fm-border-card:color-mix(in srgb,var(--fm-accent) 14%,rgba(255,255,255,.09));
  --fm-border-card-hover:color-mix(in srgb,var(--fm-accent) 26%,rgba(255,255,255,.12));
  --fm-surface-card:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-layer-1,#151922) 94%,var(--fm-accent) 6%) 0%,var(--dsw-alias-bg-layer-1,#151922) 96%);
  --fm-shadow-card:inset 0 1px 0 rgba(255,255,255,.03),0 16px 36px -30px rgba(0,0,0,.8);
  --fm-shadow-card-hover:inset 0 1px 0 rgba(255,255,255,.04),0 18px 40px -30px rgba(0,0,0,.85);
}
/* 布局：所有主界面同宽居中 */
.fm-root .fm-wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.fm-settings{width:100%;max-width:1120px;margin:0 auto 8px}
.fm-settings-masonry{gap:16px;margin-bottom:16px}
.fm-settings-masonry-col{gap:14px}
/* 卡片：统一圆角、内边距、淡强调色表面与阴影 */
.fm-root .fm-card{box-sizing:border-box;border-radius:var(--fm-radius-card);padding:16px 18px;margin-bottom:14px;border:1px solid var(--fm-border-card);background:var(--fm-surface-card);box-shadow:var(--fm-shadow-card);transition:border-color .2s ease,box-shadow .22s ease}
.fm-root .fm-card:hover{border-color:var(--fm-border-card-hover);box-shadow:var(--fm-shadow-card-hover)}
.fm-root .fm-card-head{margin-bottom:10px;gap:10px}
.fm-root .fm-card-title{font-size:var(--fm-font-title);letter-spacing:.01em;gap:8px}
.fm-root .fm-card-title .fm-icon{width:26px;height:26px;padding:6px;box-sizing:border-box;border-radius:var(--fm-radius-sm);background:var(--fm-accent-soft);color:var(--fm-accent);flex:none}
.fm-root .fm-card-sub{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b949e)}
/* 控件：统一尺寸与圆角，设置页不再单独缩小 */
.fm-root .fm-btn{min-height:var(--fm-control-h);padding:4px 11px;font-size:var(--fm-font-sm);border-radius:var(--fm-radius-control)}
.fm-root .fm-btn.ghost{min-height:var(--fm-control-h-sm);padding:2px 7px;font-size:11.5px;border-radius:var(--fm-radius-sm)}
.fm-root .fm-seg{padding:3px;border-radius:10px}
.fm-root .fm-seg button{min-height:24px;padding:2px 9px;font-size:11.5px;border-radius:7px}
.fm-root .fm-input,.fm-root .fm-select{height:var(--fm-control-h);padding:0 9px;font-size:var(--fm-font-sm);border-radius:var(--fm-radius-control)}
.fm-root .fm-textarea{border-radius:var(--fm-radius-control)}
.fm-root .fm-set-row{padding:10px 0;gap:16px}
.fm-root .fm-set-label{font-size:var(--fm-font-sm)}
.fm-root .fm-set-hint{font-size:11.5px;line-height:1.55}
.fm-root .fm-set-actions{gap:8px;padding-top:2px}
/* 字体角色：正文（记忆内容阅读区）使用正文角色字体，代码区域已统一改用 --fm-font-code。 */
.fm-root .fm-pre{font-family:var(--fm-font-body)}
/* 小元定制折叠 */
.fm-bot-studio-card .fm-card-head{align-items:center}
.fm-bot-card-actions{display:flex;align-items:center;gap:4px;flex:none}
.fm-bot-collapse .fm-icon{transition:transform .2s ease}
.fm-bot-studio-card[data-collapsed="true"]{padding-bottom:14px}
.fm-bot-studio-card[data-collapsed="true"] .fm-bot-collapse .fm-icon{transform:rotate(-90deg)}
.fm-bot-studio-card .fm-bot-group{padding:10px 11px 11px}
.fm-bot-fold-group .fm-bot-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fm-bot-fold-group .fm-bot-group-title{display:inline-flex;align-items:center;gap:4px;min-width:0;flex-wrap:wrap}
.fm-bot-fold-summary{padding:1px 6px;border-radius:999px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10.5px;font-weight:500;line-height:1.5;white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis;border:0;font-family:inherit;cursor:pointer;transition:background-color .18s ease,color .18s ease}
.fm-bot-fold-summary:hover,.fm-bot-fold-summary:focus-visible{background:var(--fm-accent);color:var(--dsw-alias-label-primary-foreground,#fff);outline:none}
.fm-bot-fold-group[data-collapsed="true"] .fm-bot-fold-toggle .fm-icon{transform:rotate(-90deg)}
.fm-bot-fold-toggle .fm-icon{transition:transform .2s ease}
/* 项目设置长卡片折叠 */
.fm-card-fold-summary{margin-left:6px;padding:1px 6px;border-radius:999px;background:var(--fm-accent-soft);color:var(--fm-accent);font-size:10.5px;font-weight:500;line-height:1.5;white-space:nowrap}
.fm-card-fold-toggle .fm-icon{transition:transform .2s ease}
.fm-card[data-collapsed="true"] .fm-card-fold-toggle .fm-icon{transform:rotate(-90deg)}
.fm-card-fold-body[hidden]{display:none!important}
.fm-card[data-collapsed="true"]>.fm-card-head{margin-bottom:0}
.fm-card .fm-card-head{align-items:center}
/* 弹窗 / 菜单 / 空态 / 历史 / 回收站 沿用统一圆角、间距与控件尺度 */
.fm-announce-modal,.fm-import-modal-card{border-radius:var(--fm-radius-card)}
.fm-announce-modal{border:1px solid var(--fm-border-card);box-shadow:var(--fm-shadow-card-hover);background:var(--fm-surface-card)}
.fm-import-modal-card{border:1px solid var(--fm-border-card);box-shadow:var(--fm-shadow-card-hover);background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-announce-modal-head,.fm-import-modal-card .fm-import-card.is-modal{padding:16px 18px 12px}
.fm-announce-modal-body{padding:12px 18px}
.fm-announce-modal-foot{padding:10px 18px 14px}
.fm-hmenu{border-radius:var(--fm-radius-card);border:1px solid var(--fm-border-card);box-shadow:var(--fm-shadow-card-hover)}
.fm-toast{border-radius:var(--fm-radius-pill);border:1px solid var(--fm-border-card);box-shadow:var(--fm-shadow-card-hover)}
.fm-empty{border-radius:var(--fm-radius-card)}
.fm-empty-icon{border-radius:var(--fm-radius-control)}
.fm-empty-title{font-size:var(--fm-font-title)}
.fm-recycle-item{border-radius:var(--fm-radius-control)}
.fm-graph-canvas-wrap{border-radius:var(--fm-radius-card)}
.fm-graph-state{border-radius:var(--fm-radius-card)}
@media (max-width:700px){.fm-root .fm-wrap{padding:0 16px}.fm-root .fm-card{padding:14px 15px}.fm-root .fm-btn{min-height:28px;padding:3px 9px}}
/* 统一页面语言：项目详情、关系图和设置共用同一组层次、焦点和悬停反馈。 */
.fm-root .fm-card{background:linear-gradient(145deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 34%,var(--dsw-alias-bg-layer-1,#fff)));box-shadow:0 5px 18px -18px rgba(15,23,42,.6),0 1px 1px rgba(15,23,42,.025)}
.fm-root .fm-card:hover{border-color:color-mix(in srgb,var(--fm-accent) 23%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 14px 30px -24px color-mix(in srgb,var(--fm-accent) 38%,rgba(15,23,42,.35))}
.fm-root .fm-hero{border-color:color-mix(in srgb,var(--fm-accent) 20%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 15px 36px -27px color-mix(in srgb,var(--fm-accent) 55%,rgba(15,23,42,.38))}
.fm-root .fm-tabs{box-shadow:0 8px 24px -22px rgba(15,23,42,.65)}
.fm-root .fm-tab-ind{background:linear-gradient(135deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--fm-accent) 7%,var(--dsw-alias-bg-layer-1,#fff)));box-shadow:0 5px 12px -8px color-mix(in srgb,var(--fm-accent) 45%,rgba(15,23,42,.35))}
.fm-root .fm-tab.on{letter-spacing:.01em}
.fm-root .fm-main>.fm-card,.fm-root .fm-main>.fm-layout,.fm-root .fm-main>.fm-settings{animation:fm-page-settle .32s var(--fm-ease) both}
@keyframes fm-page-settle{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
/* 项目详情：让目录、详情和元信息形成清晰的工作台关系。 */
.fm-root .fm-layout.split{gap:16px}.fm-root .fm-tree-card{position:relative;overflow:hidden}.fm-root .fm-tree-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--fm-accent),transparent 78%);opacity:.6}.fm-root .fm-detail{border-color:color-mix(in srgb,var(--fm-accent) 20%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 16px 32px -28px color-mix(in srgb,var(--fm-accent) 52%,rgba(15,23,42,.4))}.fm-root .fm-detail-meta{border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));background:linear-gradient(135deg,var(--fm-accent-soft),color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 72%,transparent))}.fm-root .fm-item{transition:background-color .18s ease,border-color .18s ease,transform .22s var(--fm-spring),box-shadow .2s ease}.fm-root .fm-item.on{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fm-accent) 18%,transparent),0 7px 18px -17px var(--fm-accent)}.fm-root .fm-item.on::before{box-shadow:0 0 10px var(--fm-accent)}
/* 关系图：将画布变成独立的沉浸式工作区，并强化焦点路径。 */
.fm-root .fm-graph-card{border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 14px 32px -28px color-mix(in srgb,var(--fm-accent) 48%,rgba(15,23,42,.4))}.fm-root .fm-graph-head{background:linear-gradient(110deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff) 48%)}.fm-root .fm-graph-toolbar{padding:2px 2px 4px}.fm-root .fm-graph-search:focus-within{border-color:var(--fm-accent-line);box-shadow:0 0 0 3px var(--fm-accent-soft);transform:translateY(-1px)}.fm-root .fm-graph-canvas-wrap{min-height:clamp(300px,46vh,560px);border-color:color-mix(in srgb,var(--fm-accent) 18%,var(--dsw-alias-border-l1,rgba(15,23,42,.09)));box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 14px 28px -25px color-mix(in srgb,var(--fm-accent) 35%,transparent)}.fm-root .fm-graph-node.is-focused circle{filter:drop-shadow(0 0 12px color-mix(in srgb,var(--fm-accent) 55%,transparent));transform:scale(1.12)}.fm-root .fm-graph-edge.is-focused path{stroke-width:2.2;filter:drop-shadow(0 0 4px color-mix(in srgb,var(--fm-accent) 48%,transparent))}.fm-root .fm-graph-foot{padding:0 3px}.fm-root .fm-graph-zoom-value{font-weight:700;color:var(--fm-accent)}
/* 设置页：导航、卡片和字段状态统一为同一套产品语言。 */
.fm-root .fm-settings{gap:2px}.fm-root .fm-settings .fm-card{border-radius:17px;background:linear-gradient(145deg,var(--dsw-alias-bg-layer-1,#fff),color-mix(in srgb,var(--fm-accent) 2.5%,var(--dsw-alias-bg-layer-1,#fff)));}.fm-root .fm-settings .fm-card-head{padding-bottom:10px;border-bottom:1px solid color-mix(in srgb,var(--fm-accent) 10%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)))}.fm-root .fm-settings .fm-card-title .fm-icon{width:26px;height:26px;border-radius:8px;background:var(--fm-accent-soft);opacity:1}.fm-root .fm-set-nav{border-color:color-mix(in srgb,var(--fm-accent) 20%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));box-shadow:0 12px 28px -24px color-mix(in srgb,var(--fm-accent) 60%,rgba(15,23,42,.5))}.fm-root .fm-set-nav-link[data-active="true"]{background:linear-gradient(135deg,var(--fm-accent-soft),var(--dsw-alias-bg-layer-1,#fff));box-shadow:inset 0 0 0 1px var(--fm-accent-line),0 8px 14px -12px var(--fm-accent)}.fm-root .fm-set-row{padding:11px 0;border-bottom-color:color-mix(in srgb,var(--fm-accent) 8%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)))}.fm-root .fm-set-row:focus-within{padding-left:8px;padding-right:8px;border-radius:10px;background:var(--fm-accent-soft)}.fm-root .fm-preset:hover,.fm-root .fm-style-chip:hover,.fm-root .fm-swatch:hover{transform:translateY(-2px);box-shadow:0 8px 15px -12px var(--fm-accent)}.fm-root .fm-preset.on,.fm-root .fm-style-chip.on{box-shadow:inset 0 0 0 1px var(--fm-accent-line),0 7px 15px -12px var(--fm-accent)}
.fm-root[data-theme="dark"] .fm-card{background:linear-gradient(145deg,var(--dsw-alias-bg-layer-1,#151922),color-mix(in srgb,var(--fm-accent) 4%,var(--dsw-alias-bg-layer-1,#151922)))}.fm-root[data-theme="dark"] .fm-graph-head{background:linear-gradient(110deg,color-mix(in srgb,var(--fm-accent) 14%,var(--dsw-alias-bg-layer-1,#151922)),var(--dsw-alias-bg-layer-1,#151922) 62%)}
@media (prefers-reduced-motion:reduce){.fm-root .fm-main>.fm-card,.fm-root .fm-main>.fm-layout,.fm-root .fm-main>.fm-settings{animation:none}.fm-root .fm-card:hover,.fm-root .fm-set-row:focus-within{transform:none}}
/* 克制配色：降低渐变和光晕存在感，避免页面产生泛化的 AI 产品观感。 */
.fm-root{--fm-accent:#53657d;--fm-accent-soft:rgba(83,101,125,.075);--fm-accent-line:rgba(83,101,125,.28);--fm-g-node:#5d718b;--fm-graph-reference:#60748d;--fm-graph-star:rgba(83,101,125,.14)}
.fm-root[data-accent="violet"]{--fm-accent:#5d6476;--fm-accent-soft:rgba(93,100,118,.075);--fm-accent-line:rgba(93,100,118,.28)}
.fm-root[data-accent="amber"]{--fm-accent:#826c4c;--fm-accent-soft:rgba(130,108,76,.08);--fm-accent-line:rgba(130,108,76,.28)}
/* 深色主题恢复足够亮的强调色，避免末尾的克制配色覆盖前面的可读性令牌。 */
.fm-root[data-theme="dark"]{--fm-accent:#7c93ff;--fm-accent-soft:rgba(124,147,255,.16);--fm-accent-line:rgba(124,147,255,.46);--fm-g-node:#8ea8ff;--fm-graph-reference:#8ea8ff;--fm-graph-star:rgba(142,168,255,.44)}
.fm-root[data-theme="dark"][data-accent="violet"]{--fm-accent:#a79bff;--fm-accent-soft:rgba(167,155,255,.17);--fm-accent-line:rgba(167,155,255,.48)}
.fm-root[data-theme="dark"][data-accent="amber"]{--fm-accent:#e4b25c;--fm-accent-soft:rgba(228,178,92,.17);--fm-accent-line:rgba(228,178,92,.48)}
.fm-root[data-theme="dark"][data-accent="teal"]{--fm-accent:#3ec8b4;--fm-accent-soft:rgba(62,200,180,.17);--fm-accent-line:rgba(62,200,180,.48)}
.fm-root[data-theme="dark"][data-accent="rose"]{--fm-accent:#f27fa3;--fm-accent-soft:rgba(242,127,163,.17);--fm-accent-line:rgba(242,127,163,.48)}
.fm-root[data-theme="dark"][data-accent="mist"]{--fm-accent:#7fb3ff;--fm-accent-soft:rgba(127,179,255,.14);--fm-accent-line:rgba(127,179,255,.40)}
.fm-root .fm-hero{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 8px 24px -24px rgba(15,23,42,.38)}
.fm-root .fm-hero::before{display:none}
.fm-root .fm-chip-status{background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-tab-ind{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 2px 7px rgba(15,23,42,.08)}
.fm-root .fm-card,.fm-root .fm-settings .fm-card{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 2px 10px -9px rgba(15,23,42,.45)}
.fm-root .fm-card:hover{box-shadow:0 8px 20px -18px rgba(15,23,42,.42)}
.fm-root .fm-detail-meta{background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-graph-head{background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root .fm-graph-canvas-wrap{background:var(--fm-graph-bg,#f8f9fc);box-shadow:inset 0 1px 0 rgba(15,23,42,.04)}
.fm-root .fm-graph-canvas-wrap::after{opacity:.2;animation:none}
.fm-root .fm-graph-node.is-focused circle{filter:drop-shadow(0 0 6px color-mix(in srgb,var(--fm-accent) 25%,transparent));transform:scale(1.07)}
.fm-root .fm-graph-edge.is-focused path{filter:none}
.fm-root .fm-set-nav-link[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 4px rgba(15,23,42,.10),inset 0 0 0 1px var(--fm-accent-line)}
.fm-root .fm-settings .fm-card-title .fm-icon{background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-set-row:focus-within{background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
/* 其余功能页统一打磨：历史、学习、导入、回收站、健康、神经流、规则、更新和习惯。 */
.fm-root .fm-hist-toolbar,.fm-root .fm-hist-fold-bar,.fm-root .fm-import-panel-head,.fm-root .fm-recycle-toolbar{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-radius:11px}
.fm-root .fm-hist-row,.fm-root .fm-hist-change,.fm-root .fm-recycle-item,.fm-root .fm-import-item,.fm-root .fm-learn-option,
.fm-root .fm-hist-row:hover,.fm-root .fm-recycle-item:hover,.fm-root .fm-import-item:hover,.fm-root .fm-learn-option:hover,
.fm-root .fm-hist-row.on,.fm-root .fm-import-item.is-picked,.fm-root .fm-learn-option.enabled{background:var(--fm-accent-soft);border-color:var(--fm-accent-line)}
.fm-root .fm-hist-search-row{margin-bottom:10px}.fm-root .fm-hist-filter:focus-within{box-shadow:0 0 0 3px var(--fm-accent-soft);border-radius:10px}
.fm-root .fm-hist-density{padding:7px 8px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-hist-density-cell{border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1,rgba(0,0,0,.08)) 75%,transparent)}
.fm-root .fm-hist-detail{border:1px solid color-mix(in srgb,var(--fm-accent) 16%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));background:var(--dsw-alias-bg-layer-1,#fff)}.fm-root .fm-hist-change-head{background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-import-card,.fm-root .fm-recycle-card,.fm-root .fm-rules-card,.fm-root .fm-flow-card{overflow:hidden}.fm-root .fm-import-text{min-height:150px;resize:vertical;transition:border-color .18s ease,box-shadow .18s ease,background-color .18s ease}.fm-root .fm-import-text.is-dragging{border-color:var(--fm-accent);background:var(--fm-accent-soft);box-shadow:inset 0 0 0 2px var(--fm-accent-line),0 0 0 4px var(--fm-accent-soft)}.fm-root .fm-import-item{padding:10px 11px}.fm-root .fm-import-item input{accent-color:var(--fm-accent)}.fm-root .fm-import-exists{color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-recycle-item{padding:11px 12px;border-radius:12px}.fm-root .fm-recycle-item+.fm-recycle-item{margin-top:7px}.fm-root .fm-recycle-actions .danger{color:#9b4c4c}.fm-root .fm-recycle-empty{border:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.14));border-radius:12px;background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-health-card,.fm-root .fm-inject-card,.fm-root .fm-tidy-report{border-color:color-mix(in srgb,var(--fm-accent) 16%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));background:var(--dsw-alias-bg-layer-1,#fff)}.fm-root .fm-health-card .fm-card-head,.fm-root .fm-inject-card .fm-card-head,.fm-root .fm-tidy-report .fm-card-head{border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));padding-bottom:9px}.fm-root .fm-fresh-bar,.fm-root .fm-inject-meter{background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-inject-meter-seg{filter:none}.fm-root .fm-decay-chip{background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-decay-chip:hover{border-color:var(--fm-accent-line);background:var(--fm-accent-soft)}
.fm-root .fm-rule-preview,.fm-root .fm-rule-edit-area{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-radius:10px}.fm-root .fm-rule-reveal{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-rule-btn{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-root .fm-updates .fm-update-row{border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-update-progress-bar{background:var(--fm-accent)}.fm-root .fm-update-command{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa)}
.fm-root .fm-habits-manager{border-top-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-habits-textarea{min-height:160px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08))}.fm-root .fm-habits-textarea:focus{background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root[data-theme="dark"] .fm-hist-row,.fm-root[data-theme="dark"] .fm-hist-change,.fm-root[data-theme="dark"] .fm-recycle-item,.fm-root[data-theme="dark"] .fm-import-item,.fm-root[data-theme="dark"] .fm-learn-option{background:var(--dsw-alias-bg-layer-1,#151922)}
@media (prefers-reduced-motion:reduce){.fm-root .fm-hist-row:hover,.fm-root .fm-recycle-item:hover,.fm-root .fm-import-item:hover,.fm-root .fm-learn-option:hover{transform:none}
/* 小元专属收敛：保留角色识别度，减少霓虹、玻璃和过度发光。 */
.fm-root .fm-bot-studio-card{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.10));background:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root .fm-bot-stage{background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.10));box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}
.fm-root .fm-bot-stage::before{display:none}.fm-root .fm-bot-stage-face{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.12));box-shadow:0 5px 14px -12px rgba(15,23,42,.5)}.fm-root .fm-bot-stage-face:not(:disabled):hover{box-shadow:0 9px 18px -14px rgba(15,23,42,.48)}
.fm-root .fm-bot-tabs{background:var(--dsw-alias-bg-layer-2,#f6f8fa);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));box-shadow:none}.fm-root .fm-bot-tab-ind{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 4px rgba(15,23,42,.12)}.fm-root .fm-bot-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-root .fm-bot-behavior-item,.fm-root .fm-bot-placement,.fm-root .fm-bot-mood,.fm-root .fm-bubble-style-card{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.09));box-shadow:none}.fm-root .fm-bot-behavior-item:hover,.fm-root .fm-bot-placement:hover,.fm-root .fm-bot-mood:hover,.fm-root .fm-bubble-style-card:hover{box-shadow:0 5px 12px -12px rgba(15,23,42,.5)}
.fm-root .fm-bot-bubble{--fm-bubble-border:var(--dsw-alias-border-l2,rgba(0,0,0,.18));--fm-bubble-bg:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 7px 16px -14px rgba(15,23,42,.55);font-weight:550}.fm-root .fm-bot-bubble[data-bubble-style="glass"]{background:var(--dsw-alias-bg-layer-1,#fff);backdrop-filter:none;-webkit-backdrop-filter:none;outline:none}.fm-root .fm-bot-bubble[data-bubble-style="terminal"]{box-shadow:none}.fm-root .fm-bot-bubble[data-mood="lively"],.fm-root .fm-bot-bubble[data-mood="chuuni"]{--fm-bubble-border:var(--dsw-alias-border-l2,rgba(0,0,0,.18));--fm-bubble-bg:var(--dsw-alias-bg-layer-1,#fff)}
.fm-root .fm-bot-color-dot[data-botcolor="blue"]{background:#667892}.fm-root .fm-bot-color-dot[data-botcolor="violet"]{background:#777487}.fm-root .fm-bot-color-dot[data-botcolor="teal"]{background:#5d8984}.fm-root .fm-bot-color-dot[data-botcolor="amber"]{background:#9a8059}.fm-root .fm-bot-color-dot[data-botcolor="rose"]{background:#a47782}.fm-root .fm-bot-color-dot[data-botcolor="indigo"]{background:#687392}.fm-root .fm-bot-color-dot[data-botcolor="plum"]{background:#89718b}
.fm-root .fm-empty-bot{background:var(--dsw-alias-bg-layer-2,#f6f8fa);box-shadow:0 6px 14px -14px rgba(15,23,42,.45);animation:none}.fm-root .fm-hero-icon.fm-hero-bot::after{display:none}
.fm-root .fm-hbtn-liquid{opacity:0!important}.fm-root .fm-hbtn[data-liquid-fill="true"]{color:inherit;border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.10))}.fm-root .fm-hbtn[data-liquid-fill="true"] .fm-hbtn-label,.fm-root .fm-hbtn[data-liquid-fill="true"] .fm-hbtn-chevron{color:inherit}.fm-root .fm-hbtn[data-liquid-fill="true"] .fm-hbtn-dot{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.fm-root .fm-bot-stage-face:not(:disabled):hover,.fm-root .fm-bot-behavior-item:hover,.fm-root .fm-bot-placement:hover,.fm-root .fm-bot-mood:hover,.fm-root .fm-bubble-style-card:hover{transform:none}}
/* 采用热力图：近 4 周按天展示采用/未采用反馈。 */
.fm-root .fm-feedback-heat .fm-heat-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:8px;max-width:260px}
.fm-root .fm-heat-cell{display:block;aspect-ratio:1/1;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-root .fm-heat-cell[data-level="adopted"]{background:var(--fm-accent);border-color:var(--fm-accent)}
.fm-root .fm-heat-cell[data-level="rejected"]{background:repeating-linear-gradient(45deg,var(--dsw-alias-bg-layer-2,#f6f8fa),var(--dsw-alias-bg-layer-2,#f6f8fa) 2px,rgba(190,70,60,.35) 2px,rgba(190,70,60,.35) 4px);border-color:rgba(190,70,60,.45)}
.fm-root .fm-heat-cell[data-level="mixed"]{background:linear-gradient(135deg,var(--fm-accent) 50%,rgba(190,70,60,.5) 50%);border-color:var(--fm-accent-line)}
.fm-root .fm-heat-legend{display:flex;gap:12px;align-items:center;margin-top:8px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root .fm-heat-legend-item{display:inline-flex;align-items:center;gap:5px}
.fm-root .fm-heat-legend .fm-heat-cell{width:12px;height:12px;aspect-ratio:auto}
/* 合并预览只读弹窗。 */
.fm-root .fm-merge-open{flex:none}
.fm-root .fm-merge-modal-card{width:min(760px,100%);padding:0 0 4px}
.fm-root .fm-merge-head{align-items:center;padding:14px 16px 8px;display:flex;justify-content:space-between;gap:10px}
.fm-root .fm-merge-readonly{margin:0 16px 8px}
.fm-root .fm-merge-body{padding:4px 16px 14px;display:flex;flex-direction:column;gap:10px}
.fm-root .fm-merge-runid{display:flex;gap:8px;align-items:center;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root .fm-merge-runid code{font-family:var(--fm-font-code);font-size:11.5px}
.fm-root .fm-merge-group{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:12px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);display:flex;flex-direction:column;gap:6px}
.fm-root .fm-merge-group-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.fm-root .fm-merge-type.is-duplicate{background:var(--fm-accent-soft);color:var(--fm-accent)}
.fm-root .fm-merge-type.is-conflict{color:#b04a3a}
.fm-root .fm-merge-titles{flex:1;min-width:0;font-size:12px;font-weight:600;overflow-wrap:anywhere}
.fm-root .fm-merge-overlap{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.fm-root .fm-merge-draft-wrap{display:flex;flex-direction:column;gap:4px}
.fm-root .fm-merge-draft{max-height:220px;overflow:auto;font-family:var(--fm-font-body);font-size:12px}
@media (max-width:560px){.fm-root .fm-merge-body,.fm-root .fm-merge-head{padding-left:12px;padding-right:12px}.fm-root .fm-heat-grid{max-width:none}}

/* ---- 导入来源管理 ---- */
.fm-import-origins{margin:6px 0 10px;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);display:flex;flex-direction:column;gap:8px}
.fm-import-origins-head{display:flex;align-items:center;gap:6px}
.fm-import-origins-title{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600}
.fm-import-origin{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08))}
.fm-import-origin-info{display:flex;flex-direction:column;min-width:0;gap:2px}
.fm-import-origin-name{font-size:12.5px;font-weight:600;word-break:break-all}
.fm-import-origin-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.fm-import-origin-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.fm-import-origin-confirm{display:inline-flex;align-items:center;gap:4px}

/* ---- 未保存修改确认 ---- */
.fm-unsaved-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:8px;background:rgba(217,154,43,.10);color:var(--dsw-alias-label-primary,#1f2328);font-size:12px}
.fm-unsaved-confirm-text{font-weight:600}
.fm-unsaved-confirm-actions{display:inline-flex;gap:6px;flex-wrap:wrap}

/* ---- 分类模板包：kind 颜色/符号 + 掌握状态 ---- */
.fm-root .fm-kind-badge,.fm-root .fm-mastery-badge{display:inline-flex;align-items:center;gap:4px;border-color:var(--fm-kind-tone,#94a3b8);color:var(--fm-kind-tone,#374151)}
.fm-root .fm-mastery-badge{border-color:var(--fm-mastery-tone,#94a3b8);color:var(--fm-mastery-tone,#374151)}
.fm-kind-symbol,.fm-mastery-symbol{font-size:11px;line-height:1}
.fm-root .fm-item-kind{display:inline-flex;align-items:center;justify-content:center;width:16px;flex:none;color:var(--fm-kind-tone,#94a3b8)}
.fm-root .fm-item-mastery{display:inline-flex;align-items:center;gap:3px;border:1px solid var(--fm-mastery-tone,#94a3b8);color:var(--fm-mastery-tone,#374151);font-size:10.5px;line-height:1.4;padding:0 5px;border-radius:999px}
.fm-root .fm-item-main{display:inline-flex;align-items:center;gap:4px;min-width:0}
.fm-cat-kinds{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px}
.fm-cat-kind{display:inline-flex;align-items:center;gap:2px;font-size:10.5px;color:var(--fm-kind-tone,#57606a);font-weight:600}
.fm-cat-node[data-kind="fact"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#3b82f6)}
.fm-cat-node[data-kind="decision"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#8b5cf6)}
.fm-cat-node[data-kind="preference"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#eab308)}
.fm-cat-node[data-kind="constraint"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#ef4444)}
.fm-cat-node[data-kind="task"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#10b981)}
.fm-cat-node[data-kind="other"]{box-shadow:inset 2px 0 0 var(--fm-kind-tone,#94a3b8)}

/* ---- 历史月历视图 + 热力图点击 ---- */
.fm-root button.fm-hist-density-cell{appearance:none;border:1px solid transparent;padding:0;cursor:pointer;position:relative}
.fm-root button.fm-hist-density-cell.is-selected{outline:2px solid var(--fm-accent);outline-offset:1px}
.fm-hist-day-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fm-hist-day-filter-text{font-weight:600}
.fm-hist-calendar{border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));border-radius:12px;padding:10px 12px;margin:8px 0 10px;background:var(--dsw-alias-bg-layer-1,#fff);max-width:420px}
.fm-cal-head{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:6px}
.fm-cal-month{font-size:13px;font-weight:600;flex:1;min-width:90px;text-align:center}
.fm-cal-weekdays,.fm-cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.fm-cal-weekday{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#6b7280);text-align:center;padding:2px 0}
.fm-root .fm-cal-cell{appearance:none;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:34px;border-radius:8px;border:1px solid transparent;background:transparent;padding:2px 0;font-size:12px;color:var(--dsw-alias-label-primary,#1f2328);cursor:pointer}
.fm-root .fm-cal-cell.is-blank{visibility:hidden;cursor:default}
.fm-root .fm-cal-cell:hover{border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12))}
.fm-root .fm-cal-cell.has-data{background:var(--fm-accent-soft);font-weight:600}
.fm-root .fm-cal-cell.is-today{border-color:var(--fm-accent-line)}
.fm-root .fm-cal-cell.is-selected{background:var(--fm-accent);color:#fff}
.fm-cal-dot{font-size:9.5px;line-height:1;border-radius:999px;padding:0 4px;background:var(--fm-accent);color:#fff}
.fm-root .fm-cal-cell.is-selected .fm-cal-dot{background:rgba(255,255,255,.25)}

/* ---- 合并预览：勾选与确认应用 ---- */
.fm-merge-check{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;cursor:pointer;user-select:none}
.fm-merge-checkbox{width:14px;height:14px;accent-color:var(--fm-accent);cursor:pointer}
.fm-merge-group.is-selected{border-color:var(--fm-accent-line);background:var(--fm-accent-soft)}
.fm-merge-conflict-note{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.fm-merge-apply-bar{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08))}
.fm-merge-apply-bar .fm-health-hint{margin:0;flex:1;min-width:180px}
.fm-merge-confirm-warn{flex:1 1 100%;margin:0}

/* ---- 记忆账本统计小卡 ---- */
.fm-ledger-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.fm-ledger-cell{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));min-width:0}
.fm-ledger-label{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280)}
.fm-ledger-value{font-size:12.5px;font-weight:600;word-break:break-word}
.fm-ledger-sub{font-size:11px;color:var(--dsw-alias-label-secondary,#57606a);word-break:break-word}

/* ---- 状态菜单：本条打分说明 ---- */
.fm-root .fm-hmenu-recall-score-toggle{font-size:10.5px;padding:0 6px;line-height:1.6}
.fm-hmenu-recall-item.is-score-open{border-color:var(--fm-accent-line)}
.fm-hmenu-recall-scores{flex-basis:100%;display:flex;flex-direction:column;gap:3px;margin-top:4px;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);font-size:11px;line-height:1.45}
.fm-score-path{font-weight:600;margin-bottom:2px}
.fm-score-row{display:flex;justify-content:space-between;gap:8px}
.fm-score-row.is-muted .fm-score-label,.fm-score-row.is-muted .fm-score-value{color:var(--dsw-alias-label-tertiary,#6b7280)}
.fm-score-label{color:var(--dsw-alias-label-secondary,#57606a);flex:none}
.fm-score-value{font-weight:600;text-align:right}
.fm-score-note{margin-top:2px;color:var(--dsw-alias-label-secondary,#57606a)}
@media (max-width:520px){.fm-hist-calendar{max-width:none}.fm-merge-apply-bar{justify-content:stretch}.fm-merge-apply-bar .fm-btn{flex:1}}


/* ===== 成品化交互修复批次：主题配色、折叠动效、小元布局、总览与历史、关系图、无障碍 ===== */
/* 1) 恢复主题强调色，不再把浅色主题全部压成灰色。 */
.fm-root{--fm-accent:var(--dsw-alias-state-business-primary,#4f6bed);--fm-accent-soft:rgba(79,107,237,.11);--fm-accent-line:rgba(79,107,237,.40);--fm-g-node:var(--fm-accent);--fm-graph-reference:var(--fm-accent)}
.fm-root[data-accent="mist"]{--fm-accent:#3b82f6;--fm-accent-soft:rgba(59,130,246,.10);--fm-accent-line:rgba(59,130,246,.38)}
.fm-root[data-accent="violet"]{--fm-accent:#6558d9;--fm-accent-soft:rgba(101,88,217,.11);--fm-accent-line:rgba(101,88,217,.42)}
.fm-root[data-accent="amber"]{--fm-accent:#c07a12;--fm-accent-soft:rgba(192,122,18,.12);--fm-accent-line:rgba(192,122,18,.42)}
.fm-root[data-accent="teal"]{--fm-accent:#0f8f80;--fm-accent-soft:rgba(15,143,128,.12);--fm-accent-line:rgba(15,143,128,.42)}
.fm-root[data-accent="rose"]{--fm-accent:#d4466f;--fm-accent-soft:rgba(212,70,111,.12);--fm-accent-line:rgba(212,70,111,.42)}
.fm-root[data-theme="dark"]{--fm-accent:#7c93ff;--fm-accent-soft:rgba(124,147,255,.16);--fm-accent-line:rgba(124,147,255,.46)}
.fm-root[data-theme="dark"][data-accent="mist"]{--fm-accent:#7fb3ff;--fm-accent-soft:rgba(127,179,255,.14);--fm-accent-line:rgba(127,179,255,.40)}
.fm-root[data-theme="dark"][data-accent="violet"]{--fm-accent:#a79bff;--fm-accent-soft:rgba(167,155,255,.17);--fm-accent-line:rgba(167,155,255,.48)}
.fm-root[data-theme="dark"][data-accent="amber"]{--fm-accent:#e4b25c;--fm-accent-soft:rgba(228,178,92,.17);--fm-accent-line:rgba(228,178,92,.48)}
.fm-root[data-theme="dark"][data-accent="teal"]{--fm-accent:#3ec8b4;--fm-accent-soft:rgba(62,200,180,.17);--fm-accent-line:rgba(62,200,180,.48)}
.fm-root[data-theme="dark"][data-accent="rose"]{--fm-accent:#f27fa3;--fm-accent-soft:rgba(242,127,163,.17);--fm-accent-line:rgba(242,127,163,.48)}
.fm-root .fm-bot-color-dot[data-botcolor="blue"]{background:#5574f2}
.fm-root .fm-bot-color-dot[data-botcolor="violet"]{background:#806ef0}
.fm-root .fm-bot-color-dot[data-botcolor="teal"]{background:#19a394}
.fm-root .fm-bot-color-dot[data-botcolor="amber"]{background:#d3932b}
.fm-root .fm-bot-color-dot[data-botcolor="rose"]{background:#dd5f88}
.fm-root .fm-bot-color-dot[data-botcolor="plum"]{background:#9a4bcf}

/* 2) 通用折叠：grid 行高动画，头整行可点，关闭时不可见。 */
.fm-fold-collapse{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;overflow:hidden;transition:grid-template-rows .36s var(--fm-spring,cubic-bezier(.3,1.25,.5,1)),opacity .22s ease,visibility 0s linear .36s}
.fm-fold-collapse[data-open="true"]{grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;overflow:visible;transition:grid-template-rows .36s var(--fm-spring,cubic-bezier(.3,1.25,.5,1)),opacity .22s ease,visibility 0s linear 0s}
.fm-fold-collapse>.fm-fold-collapse-inner{min-height:0}
.fm-fold-collapse[data-open="false"]>.fm-fold-collapse-inner{overflow:hidden}
.fm-fold-collapse[data-open="true"]>.fm-fold-collapse-inner{overflow:visible}
.fm-bot-fold-group .fm-bot-fold-body{display:grid!important;grid-template-rows:minmax(0,0fr)}
.fm-bot-fold-group .fm-bot-fold-body[data-open="true"]{grid-template-rows:minmax(0,1fr)}
.fm-fold-head{cursor:pointer;border-radius:10px;transition:background-color .18s ease}
.fm-fold-head:hover{background:color-mix(in srgb,var(--fm-accent-soft) 62%,transparent)}
.fm-fold-head:focus-within{background:color-mix(in srgb,var(--fm-accent-soft) 48%,transparent)}
.fm-bot-studio-card[data-collapsed="true"]>.fm-card-head{margin-bottom:0}
.fm-bot-card-body{min-height:0}
.fm-card[data-collapsed="true"]>.fm-card-head{margin-bottom:0}
.fm-root[data-motion-cards="off"] .fm-fold-collapse,.fm-root[data-motion="reduced"] .fm-fold-collapse{transition:none!important}
.fm-set-section{display:block;min-width:0}
.fm-set-section-label{display:flex;align-items:center;gap:6px;margin:2px 2px 8px;font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--dsw-alias-label-tertiary,#8b949e);text-transform:uppercase}
.fm-set-section-label::after{content:'';height:1px;flex:1;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}

/* 3) 小元卡片：顶部标签切换带方向滑动，外观页两栏。 */
.fm-bot-tab:active{transform:none!important}
.fm-bot-section:not([hidden]){animation:none}
.fm-bot-section[data-dir="right"]:not([hidden]){animation:fm-bot-slide-right .3s cubic-bezier(.22,.8,.26,1) both}
.fm-bot-section[data-dir="left"]:not([hidden]){animation:fm-bot-slide-left .3s cubic-bezier(.22,.8,.26,1) both}
@keyframes fm-bot-slide-right{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
@keyframes fm-bot-slide-left{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
.fm-bot-section-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px!important;align-items:start}
.fm-root .fm-bot-section-pair>.fm-bot-fold-group{margin-top:0;min-width:0}
.fm-bot-section-pair .fm-bot-fold-body .fm-bot-shapes,
.fm-bot-section-pair .fm-bot-fold-body .fm-bot-color-row{grid-column:1/-1}
.fm-bot-section-pair .fm-bot-shapes{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.fm-bot-section-pair .fm-bot-shape-option{padding:5px 2px 4px;gap:2px}
.fm-bot-section-pair .fm-bot-shape-preview{width:34px;height:34px}
.fm-bot-section-pair .fm-bot-shape-preview .fm-bot-face{width:28px;height:28px}
.fm-bot-section-pair .fm-bot-color-row{flex-wrap:wrap;gap:6px}
.fm-bot-section-pair .fm-bot-color-row .fm-bot-colors{flex:1 1 100%;flex-wrap:wrap;gap:5px}
.fm-bot-section-pair .fm-bot-color-row .fm-bot-color{height:28px;padding:0 8px;font-size:11px}
.fm-bot-section-pair .fm-bot-more-colors{flex:1 1 100%;min-width:0;max-width:none}
.fm-bot-section-pair .fm-bot-more-colors .fm-select{max-width:none;width:100%}
/* 表情与细节：左四个小方形按钮，右表情形变与活跃度，下方瞳孔两栏。 */
.fm-bot-features-layout{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:10px 14px;align-items:start}
.fm-bot-features-left,.fm-bot-features-right{min-width:0}
.fm-bot-features-right{display:flex;flex-direction:column;gap:10px}
.fm-bot-features-bottom{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px;align-items:start}
.fm-bot-features-layout .fm-bot-field{gap:5px}
.fm-bot-features-layout .fm-bot-detail-modes{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important}
.fm-bot-features-layout .fm-bot-detail-option{flex-direction:column!important;align-items:center!important;justify-content:flex-start!important;min-height:0!important;padding:6px 2px 5px!important;gap:4px!important;text-align:center!important;border-radius:10px!important}
.fm-bot-features-layout .fm-bot-detail-preview{width:30px!important;height:30px!important;flex:none;border-radius:9px!important}
.fm-bot-features-layout .fm-bot-detail-option .fm-bot-detail-name{flex:1 1 auto;min-width:0;width:100%;font-size:10px!important;text-align:center!important;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 装扮预览放大并更清晰 */
.fm-bot-outfits{grid-template-columns:repeat(2,minmax(0,1fr))!important}
.fm-bot-outfit-option{min-height:64px;padding:7px 9px!important;gap:10px!important}
.fm-bot-outfit-preview{width:54px!important;height:54px!important;border-radius:14px!important}
.fm-bot-outfit-preview .fm-bot-face{width:44px!important;height:44px!important}
.fm-bot-outfit-preview .fm-bot-outfit{inset:-16%}
.fm-bot-detail-preview{width:44px;height:44px}
.fm-bot-detail-preview .fm-bot-face{width:36px;height:36px}
/* 小元音效三段与气泡节奏：内部滑动指示器 */
.fm-root .fm-yuan-timbres,.fm-lit-options{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0!important;padding:3px!important;border-radius:999px!important;background:var(--dsw-alias-bg-layer-2,#f6f8fa)!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));overflow:hidden;isolation:isolate;min-width:0}
.fm-yuan-tone-ind,.fm-lit-ind{position:absolute;left:3px;top:3px;bottom:3px;width:calc((100% - 6px) / var(--fm-yuan-tone-count,3));border-radius:999px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 4px rgba(15,23,42,.14),inset 0 0 0 1px var(--dsw-alias-border-l1,rgba(0,0,0,.06));z-index:0;pointer-events:none;transition:transform .36s var(--fm-spring,cubic-bezier(.3,1.25,.5,1));transform:translateX(calc(var(--fm-yuan-tone-index,0) * 100%))}
.fm-lit-ind{width:calc((100% - 6px) / var(--fm-lit-count,4));transform:translateX(calc(var(--fm-lit-index,0) * 100%))}
.fm-root .fm-yuan-timbres .fm-yuan-tone,.fm-lit-options .fm-lit-btn{position:relative;z-index:1;min-height:28px;height:28px;padding:0 12px;border:0!important;border-radius:999px!important;background:transparent!important;box-shadow:none!important;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:11.5px;font-weight:600;white-space:nowrap;cursor:pointer;transition:color .18s ease}
.fm-root .fm-yuan-timbres .fm-yuan-tone[aria-pressed="true"],.fm-lit-options .fm-lit-btn.is-on{color:var(--fm-accent);font-weight:700}
.fm-root .fm-yuan-timbres .fm-yuan-tone:hover:not([disabled]),.fm-lit-options .fm-lit-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary,#1f2328)}
.fm-lit-options{width:100%;max-width:420px}
.fm-lit-options .fm-lit-btn{width:100%;min-width:0}
/* 外观模式分段器与通用分段器：取消点击缩小/变色；颜色只由滑块承担 */
.fm-seg button,.fm-seg button:active,.fm-seg button:hover{transform:none!important}
.fm-seg button:not(.on){color:var(--dsw-alias-label-secondary,#57606a)}
.fm-seg button.on{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-tab:active{transform:none!important}
.fm-tab{transition:color .18s ease,background-color .18s ease}
.fm-bot-color[aria-checked="true"]{border-color:transparent;background:var(--fm-accent-soft);box-shadow:inset 0 0 0 1px var(--fm-accent-line)}
.fm-select-menu{border-radius:12px}
.fm-select-option{border:1px solid transparent;border-radius:9px}
.fm-select-option.is-selected{border-color:var(--fm-accent-line);background:var(--fm-accent-soft)}
.fm-select-option:active{transform:none}
/* 字体预览 */
.fm-font-control{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;min-width:0}
.fm-font-preview{display:inline-flex;align-items:baseline;gap:5px;flex:none;padding:4px 9px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.09));background:var(--dsw-alias-bg-layer-2,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font-size:13px;line-height:1.3;white-space:nowrap}
.fm-font-preview b{font-weight:700}.fm-font-preview i{font-style:italic}
.fm-font-preview-num{font-variant-numeric:tabular-nums}
.fm-font-preview-sample{font-size:11px;color:var(--dsw-alias-label-secondary,#57606a);max-width:92px;overflow:hidden;text-overflow:ellipsis}

/* 4) 更新卡片与公告：确认按钮态不挤动左列；公告展开默认只显示最新一条。 */
.fm-root .fm-update-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px}
.fm-update-actions{flex-wrap:nowrap!important;justify-content:flex-end;min-width:0}
.fm-update-install,.fm-update-install-btn,.fm-update-row .fm-update-install{min-width:116px;white-space:nowrap;justify-content:center}
.fm-update-row .fm-btn{white-space:nowrap}
@media (max-width:560px){.fm-root .fm-update-row{grid-template-columns:minmax(0,1fr)}.fm-update-actions{flex-wrap:wrap!important;justify-content:flex-start}}

/* 5) 总览：信任提示柔和圆角、两栏均衡、热力图在右栏、下方两栏面板。 */
.fm-hf-card .fm-trust-notice{margin:12px 14px 0;border:1px solid color-mix(in srgb,var(--fm-accent) 22%,transparent);border-bottom:1px solid color-mix(in srgb,var(--fm-accent) 22%,transparent);border-radius:13px;padding:10px 12px;background:linear-gradient(120deg,color-mix(in srgb,var(--fm-accent-soft) 82%,transparent),var(--dsw-alias-bg-layer-2,#f6f8fa));box-shadow:none}
.fm-hf-card .fm-trust-notice.is-trusted{border-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-layer-2,#f6f8fa);padding:7px 10px;justify-content:flex-start}
.fm-hf-card .fm-trust-notice.is-trusted .fm-trust-copy{flex:1;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-trust-icon{display:inline-grid;place-items:center;width:26px;height:26px;flex:none;border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--fm-accent);box-shadow:0 1px 2px rgba(15,23,42,.06)}
.fm-hf-card .fm-trust-notice.is-trusted .fm-trust-icon{width:22px;height:22px;border-radius:7px;color:var(--dsw-alias-label-tertiary,#8b949e);box-shadow:none}
.fm-trust-copy{flex:1;min-width:0}
.fm-hf-card .fm-trust-action{flex:none}
.fm-hf-grid{align-items:stretch}
.fm-hf-health{display:flex;flex-direction:column;gap:10px}
.fm-hf-overview{display:flex;align-items:center;gap:13px}
.fm-hf-emblem{position:relative;width:64px;height:64px;flex:none;display:grid;place-items:center;border-radius:20px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));isolation:isolate}
.fm-hf-emblem.is-good{background:color-mix(in srgb,var(--fm-fresh-soft,#eefaf5) 75%,var(--dsw-alias-bg-layer-1,#fff));border-color:rgba(47,157,120,.25)}
.fm-hf-emblem.is-warn{background:color-mix(in srgb,var(--fm-fresh-warn-soft,#fff7e6) 75%,var(--dsw-alias-bg-layer-1,#fff));border-color:rgba(217,154,43,.3)}
.fm-hf-emblem.is-bad{background:rgba(207,34,46,.08);border-color:rgba(207,34,46,.25)}
.fm-hf-emblem-halo{position:absolute;inset:-5px;border-radius:24px;border:1px solid currentColor;opacity:.14;z-index:-1}
.fm-hf-emblem-icon{display:grid;place-items:center;color:var(--fm-fresh,#2f9d78)}
.fm-hf-emblem.is-warn .fm-hf-emblem-icon{color:#b7791f}.fm-hf-emblem.is-bad .fm-hf-emblem-icon{color:#cf222e}
.fm-hf-emblem-cap{position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);padding:1px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));font-size:9.5px;font-weight:700;white-space:nowrap;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-summary{min-width:0;flex:1}
.fm-hf-summary-title{font-size:14px;font-weight:700;line-height:1.35}
.fm-hf-summary-sub{margin-top:2px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-side{display:flex;flex-direction:column;gap:12px;align-items:stretch}
.fm-hf-side .fm-feedback-heat,.fm-hf-side .fm-health-risks,.fm-hf-side .fm-ledger-grid{margin-top:0}
.fm-root .fm-hf-side .fm-health-risks,.fm-root .fm-hf-health .fm-recall-ledger{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))!important;background:var(--dsw-alias-bg-layer-1,#fff)!important;border-radius:11px!important;padding:10px!important;margin-top:0!important}
.fm-root .fm-hf-side .fm-health-risks .fm-health-subtitle,.fm-root .fm-hf-health .fm-recall-ledger .fm-health-subtitle{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-root .fm-hf-side .fm-health-risks .fm-health-subtitle .fm-icon,.fm-root .fm-hf-health .fm-recall-ledger .fm-health-subtitle .fm-icon{color:var(--fm-accent)}
.fm-root .fm-hf-health .fm-recall-ledger .fm-health-hint{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-root .fm-hf-health .fm-merge-card .fm-health-subtitle{color:var(--dsw-alias-label-primary,#1f2328)}
.fm-root .fm-hf-health .fm-merge-card .fm-health-subtitle .fm-icon{color:var(--fm-accent)}
.fm-root .fm-hf-health .fm-merge-card{padding:12px 13px!important;border-radius:12px!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))!important;background:var(--dsw-alias-bg-layer-1,#fff)!important;display:flex;flex-direction:column;gap:6px;margin-top:auto!important}
.fm-root .fm-hf-health .fm-merge-card .fm-tidy-report-actions{margin-top:2px}
.fm-root .fm-hf-health .fm-merge-card .fm-tidy-report-actions .fm-btn{white-space:nowrap}
.fm-root .fm-hf-health .fm-merge-card .fm-health-hint{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-side .fm-health-hint{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-hf-lower{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;padding:0 15px 15px}
.fm-hf-lower>*{min-width:0;margin-top:0!important}
.fm-hf-lower .fm-health-risks{margin-top:0}
.fm-root .fm-health-card .fm-hf-head{border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));padding:14px 16px 10px;margin-bottom:0;display:flex;align-items:center;justify-content:space-between;gap:10px}
.fm-hf-card .fm-hf-grid{border-top:0}
.fm-hf-health{padding:14px 16px 15px}
.fm-hf-side{padding:14px 16px 15px;border-left:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 42%,transparent)}
@media (max-width:760px){
  .fm-hf-grid{grid-template-columns:minmax(0,1fr)!important}
  .fm-hf-side{border-left:0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
  .fm-hf-lower{grid-template-columns:minmax(0,1fr)}
}
/* 本地注入预览：去掉与卡片头重复的小飞机图标 */
.fm-inject-budget-title .fm-icon{display:none}
.fm-inject-budget-dot{width:7px;height:7px;border-radius:50%;background:var(--fm-accent);box-shadow:0 0 0 3px var(--fm-accent-soft);flex:none}
/* 目录与关系图二级标签：滑动指示器，与分段器一致 */
.fm-root .fm-subtabs{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);overflow:hidden;isolation:isolate;gap:0}
.fm-subtab-ind{position:absolute;left:3px;top:3px;bottom:3px;width:calc((100% - 6px) / 2);z-index:0;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 4px rgba(15,23,42,.14),inset 0 0 0 1px var(--dsw-alias-border-l1,rgba(0,0,0,.06));pointer-events:none;transform:translateX(calc(var(--fm-sub-index,0) * 100%));transition:transform .36s var(--fm-spring,cubic-bezier(.3,1.25,.5,1))}
.fm-root .fm-subtab{position:relative;z-index:1;min-width:88px;background:transparent!important;color:var(--dsw-alias-label-secondary,#57606a);transition:color .18s ease}
.fm-root .fm-subtab.is-on{background:transparent!important;color:var(--fm-accent)}
.fm-root[data-theme="dark"] .fm-subtab-ind{background:rgba(255,255,255,.10);box-shadow:0 1px 3px rgba(0,0,0,.3)}

/* 6) 历史热力图：整月 7 列大格，显示日期与次数。 */
.fm-hist-density-wrap{margin:8px 0 10px}
.fm-hist-heat-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.fm-hist-heat-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2328)}
.fm-hist-heat-range{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-hist-weekdays{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin:4px 0 5px}
.fm-hist-weekday{text-align:center;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-root .fm-hist-density.is-heatmap{display:grid!important;grid-template-columns:repeat(7,minmax(0,1fr))!important;grid-auto-rows:auto!important;gap:8px!important;width:100%;padding:0!important;margin:0!important;overflow:visible}
.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell{position:relative;box-sizing:border-box;min-width:0;width:100%!important;height:auto!important;min-height:66px;aspect-ratio:auto!important;border-radius:11px!important;padding:8px 9px!important;display:flex;flex-direction:column;align-items:stretch;justify-content:space-between;gap:4px;text-align:left;background:color-mix(in srgb,var(--fm-accent,#4f6bed) calc(var(--fm-heat,0) * 28%),var(--dsw-alias-bg-layer-2,#f6f8fa))!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))!important;color:var(--dsw-alias-label-primary,#1f2328);transition:transform .18s var(--fm-spring),border-color .16s ease,background-color .18s ease,box-shadow .18s ease}
.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell.has-data{border-color:color-mix(in srgb,var(--fm-accent) 28%,transparent)!important}
.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell:hover,.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell:focus-visible{transform:translateY(-2px);border-color:var(--fm-accent-line)!important;box-shadow:0 8px 18px -14px color-mix(in srgb,var(--fm-accent) 55%,transparent);z-index:6}
.fm-heat-cell-top{display:flex;align-items:center;justify-content:space-between;gap:4px;min-width:0}
.fm-heat-date{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-heat-count{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--fm-accent);color:#fff;font-size:10.5px;font-weight:700;font-variant-numeric:tabular-nums}
.fm-heat-preview{font-size:9.5px;line-height:1.35;color:var(--dsw-alias-label-secondary,#57606a);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell.is-today{box-shadow:inset 0 0 0 1px var(--fm-accent-line)}
.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell.is-selected{outline:2px solid var(--fm-accent);outline-offset:1px}
.fm-root .fm-hist-density.is-heatmap .fm-heat-tip{min-width:150px;max-width:230px}
.fm-hist-slice-hint{padding:6px 9px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
@media (max-width:700px){.fm-root .fm-hist-density.is-heatmap{gap:5px!important}.fm-root .fm-hist-density.is-heatmap .fm-hist-density-cell{min-height:52px;padding:6px}.fm-heat-preview{display:none}.fm-hist-weekdays{gap:5px}}

/* 7) 关系图：入场动画作用在节点内层，动态加强、状态有文字标记。 */
.fm-graph-node{animation:none!important;transition:opacity .2s ease}
.fm-graph-node-core{transform-box:fill-box;transform-origin:center;animation:fm-graph-pop-core .38s cubic-bezier(.22,1,.36,1) backwards,fm-graph-breathe 5.4s ease-in-out calc(.45s + var(--fm-graph-i,0) * 130ms) infinite}
@keyframes fm-graph-pop-core{from{opacity:0;transform:scale(.72)}to{opacity:1;transform:scale(1)}}
@keyframes fm-graph-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.fm-graph-node-halo{fill:var(--fm-accent);opacity:.08;transform-box:fill-box;transform-origin:center;animation:fm-graph-halo 4.2s ease-in-out calc(var(--fm-graph-i,0) * 140ms) infinite}
@keyframes fm-graph-halo{0%,100%{opacity:.06;transform:scale(.92)}50%{opacity:.2;transform:scale(1.08)}}
.fm-graph-node:hover .fm-graph-node-core,.fm-graph-node.is-focused .fm-graph-node-core{animation:none;transform:scale(1.14);transition:transform .24s var(--fm-spring);filter:drop-shadow(0 4px 9px color-mix(in srgb,var(--fm-accent) 35%,transparent))}
.fm-graph-node.is-dim{opacity:.22}
.fm-graph-node-badge{font-size:9px;font-weight:700;fill:var(--dsw-alias-label-secondary,#57606a);paint-order:stroke;stroke:var(--dsw-alias-bg-base,#fff);stroke-width:3px;stroke-linejoin:round;pointer-events:none}
.fm-graph-node.is-superseded .fm-graph-node-dot{fill:var(--dsw-alias-label-tertiary,#8b949e);opacity:.72}
.fm-graph-node.is-review-due .fm-graph-node-dot{stroke:#d3932b!important;stroke-width:2.5px!important}
.fm-graph-node.is-superseded .fm-graph-node-label{fill:var(--dsw-alias-label-tertiary,#8b949e)}
.fm-graph-edge.is-related path,.fm-graph-edge.is-reference path{stroke-dasharray:5 7;animation:fm-graph-edge-flow 8s linear infinite}
@keyframes fm-graph-edge-flow{to{stroke-dashoffset:-48}}
.fm-graph-edge.is-focused path{stroke-width:2;opacity:1}
.fm-graph-edge.is-dim{opacity:.22}
.fm-graph-toolbar{flex-wrap:wrap;gap:6px}
.fm-graph-open-selected{white-space:nowrap}
@media (prefers-reduced-motion:reduce){.fm-graph-node-core,.fm-graph-node-halo,.fm-graph-edge path{animation:none!important}}
.fm-root[data-motion="reduced"] .fm-graph-node-core,.fm-root[data-motion="reduced"] .fm-graph-node-halo,.fm-root[data-motion="reduced"] .fm-graph-edge path{animation:none!important}

/* 8) 分类卡片更紧凑，避免大字框占空间 */
.fm-root .fm-cat-node{flex:1 1 158px;max-width:206px;padding:9px 10px 9px;gap:5px;border-radius:12px}
.fm-root .fm-cat-node .fm-cat-count{font-size:15px}
.fm-root .fm-cat-node .fm-cat-kind{font-size:10px}
.fm-root .fm-cat-node .fm-cat-kinds{gap:4px}
.fm-root .fm-cat-node .fm-cat-actions{gap:4px}
.fm-root .fm-cat-node .fm-btn{min-height:24px;padding:1px 6px;font-size:10.5px}

/* 9) 总控台项目卡：当前/点击闪烁与折叠 */
.fm-root .fm-projects-head{cursor:pointer}
.fm-projects-toggle{display:inline-grid;place-items:center;width:26px;height:26px;padding:0;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a);cursor:pointer;transition:transform .28s var(--fm-spring),background-color .18s ease,color .18s ease}
.fm-projects-toggle .fm-icon{transition:transform .28s var(--fm-spring)}
.fm-projects-card[data-collapsed="true"] .fm-projects-toggle .fm-icon{transform:rotate(-90deg)}
.fm-projects-toggle:hover,.fm-projects-toggle:focus-visible{background:var(--fm-accent-soft);color:var(--fm-accent);border-color:var(--fm-accent-line);outline:none}
.fm-project-shell.is-current .fm-project{border-color:var(--fm-accent-line);box-shadow:inset 0 0 0 1px var(--fm-accent-line)}
.fm-project-shell.is-current .fm-project::after{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;border-radius:3px;background:var(--fm-accent)}
.fm-project-shell.is-flashing .fm-project{animation:fm-project-flash .34s ease both}
@keyframes fm-project-flash{0%{background:var(--fm-accent-soft);box-shadow:0 0 0 0 color-mix(in srgb,var(--fm-accent) 45%,transparent),inset 0 0 0 1px var(--fm-accent)}70%{background:color-mix(in srgb,var(--fm-accent-soft) 70%,transparent);box-shadow:0 0 0 7px color-mix(in srgb,var(--fm-accent) 0%,transparent),inset 0 0 0 1px var(--fm-accent-line)}100%{box-shadow:inset 0 0 0 1px var(--fm-accent-line)}}

/* 10) 小元拖拽：以抓取点为原点，沿鼠标方向连续拉伸，松手弹性回弹。 */
.fm-bot-face[data-bot-draggable="true"]{transform-origin:var(--fm-bot-pull-origin-x,50%) var(--fm-bot-pull-origin-y,58%);touch-action:none}
.fm-bot-face[data-bot-draggable="true"][data-bot-dragging="true"]{transition:none}
.fm-bot-face[data-bot-draggable="true"]:not([data-bot-dragging="true"]){transition:transform .58s cubic-bezier(.2,1.4,.32,1)}

/* 11) 响应式：小元两栏在窄容器折叠为单栏 */
@container fm (max-width:760px){
  .fm-bot-section-pair{grid-template-columns:minmax(0,1fr)}
  .fm-bot-section-pair .fm-bot-shapes{grid-template-columns:repeat(6,minmax(0,1fr))}
  .fm-bot-features-layout{grid-template-columns:minmax(0,1fr)}
  .fm-bot-features-bottom{grid-template-columns:minmax(0,1fr)}
  .fm-font-control{justify-content:flex-start}
}
@media (max-width:760px){
  .fm-bot-section-pair{grid-template-columns:minmax(0,1fr)}
  .fm-bot-section-pair .fm-bot-shapes{grid-template-columns:repeat(6,minmax(0,1fr))}
  .fm-bot-features-layout{grid-template-columns:minmax(0,1fr)}
  .fm-bot-features-bottom{grid-template-columns:minmax(0,1fr)}
  .fm-font-control{justify-content:flex-start}
  .fm-root .fm-cat-node{max-width:none}
}

/* ===== 1.4.1 后的界面收敛：统一折叠、稳定开关与设置/概览排版 ===== */
/* 设置页单双栏：短卡片成对双栏、长配置单栏铺满；卡片高度变化不再触发换栏跳动。 */
.fm-set-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start;margin-bottom:14px}
.fm-set-pair.is-single{grid-template-columns:minmax(0,1fr)}
.fm-set-pair-col{min-width:0}
.fm-set-pair-col>.fm-card{margin-bottom:0!important;height:auto}
.fm-settings-stack>.fm-card{margin-bottom:0!important}
.fm-settings-stack{margin-bottom:14px}
@container fm (max-width:760px){.fm-set-pair{grid-template-columns:minmax(0,1fr)}}
@media (max-width:760px){.fm-set-pair{grid-template-columns:minmax(0,1fr)}}

/* 卡片头统一垂直居中，标题和图标不再偏上。 */
.fm-root .fm-card-head,.fm-root .fm-card-head.fm-fold-head{display:flex;align-items:center!important;min-height:30px}
.fm-root .fm-card-head.fm-fold-head>*{align-self:center}
.fm-root .fm-card-title{display:inline-flex;align-items:center;min-height:26px;line-height:1.25}
.fm-root .fm-card-title>.fm-help-tip{flex:none}
.fm-root .fm-card-head .fm-grow{min-width:0}
.fm-root .fm-set-nav-link{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:32px;line-height:1}
.fm-root .fm-set-nav-link .fm-icon{flex:none}

/* 统一折叠交互：整行可点、只有小角标、无蓝色悬停条、展开收起同一动画。 */
.fm-fold-collapse{display:grid;grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;overflow:hidden;transition:grid-template-rows .28s cubic-bezier(.22,.8,.28,1),opacity .2s ease,visibility 0s linear .28s}
.fm-fold-collapse[data-open="true"]{grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;overflow:visible;transition:grid-template-rows .28s cubic-bezier(.22,.8,.28,1),opacity .2s ease,visibility 0s linear 0s}
.fm-fold-collapse>.fm-fold-collapse-inner{min-height:0;overflow:hidden}
.fm-fold-head{cursor:pointer;border-radius:10px;transition:background-color .16s ease,color .16s ease}
.fm-fold-head:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#1f2328) 4%,transparent)!important}
.fm-fold-head:focus-within{background:transparent!important}
.fm-fold-head:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}
.fm-settings .fm-card[data-collapsed="true"]>.fm-card-head{padding-bottom:0!important;margin-bottom:0!important;border-bottom-color:transparent!important}
.fm-card[data-collapsed="true"]>.fm-card-head{margin-bottom:0!important}
.fm-fold-toggle,.fm-card-fold-toggle,.fm-bot-collapse,.fm-bot-fold-toggle{display:inline-grid!important;place-items:center!important;width:24px!important;min-width:24px!important;height:24px!important;min-height:24px!important;padding:0!important;border:0!important;border-radius:7px!important;background:transparent!important;box-shadow:none!important;color:var(--dsw-alias-label-tertiary,#8b949e)!important;flex:none;cursor:pointer;transform:none!important;transition:color .16s ease,background-color .16s ease!important}
.fm-fold-toggle:hover,.fm-card-fold-toggle:hover,.fm-bot-collapse:hover,.fm-bot-fold-toggle:hover,.fm-fold-toggle:focus-visible,.fm-card-fold-toggle:focus-visible,.fm-bot-collapse:focus-visible,.fm-bot-fold-toggle:focus-visible{background:transparent!important;border:0!important;color:var(--fm-accent)!important;transform:none!important;outline:none}
.fm-fold-head:hover .fm-fold-toggle,.fm-fold-head:hover .fm-card-fold-toggle,.fm-fold-head:hover .fm-bot-collapse,.fm-fold-head:hover .fm-bot-fold-toggle{color:var(--fm-accent)!important}
.fm-fold-toggle .fm-icon,.fm-card-fold-toggle .fm-icon,.fm-bot-collapse .fm-icon,.fm-bot-fold-toggle .fm-icon{display:block;transform:none;transition:transform .26s cubic-bezier(.3,1.25,.5,1)!important}
.fm-fold-toggle[aria-expanded="true"] .fm-icon,.fm-card-fold-toggle[aria-expanded="true"] .fm-icon,.fm-bot-collapse[aria-expanded="true"] .fm-icon,.fm-bot-fold-toggle[aria-expanded="true"] .fm-icon{transform:rotate(90deg)!important}
.fm-fold-toggle[aria-expanded="false"] .fm-icon,.fm-card-fold-toggle[aria-expanded="false"] .fm-icon,.fm-bot-collapse[aria-expanded="false"] .fm-icon,.fm-bot-fold-toggle[aria-expanded="false"] .fm-icon{transform:none!important}
.fm-root[data-motion="reduced"] .fm-fold-toggle .fm-icon,.fm-root[data-motion-cards="off"] .fm-fold-toggle .fm-icon,.fm-root[data-motion-buttons="off"] .fm-fold-toggle .fm-icon,.fm-root[data-motion="reduced"] .fm-card-fold-toggle .fm-icon,.fm-root[data-motion="reduced"] .fm-bot-collapse .fm-icon,.fm-root[data-motion="reduced"] .fm-bot-fold-toggle .fm-icon{transition:none!important}
.fm-bot-fold-group .fm-bot-fold-body{display:grid!important;grid-template-rows:minmax(0,0fr)}
.fm-bot-fold-group .fm-bot-fold-body[data-open="true"]{grid-template-rows:minmax(0,1fr)}

/* 开关点击不缩放不位移；焦点进入设置行不再改变内边距。 */
.fm-root .fm-switch:hover:not(:disabled),.fm-root .fm-switch:active:not(:disabled){transform:none!important}
.fm-root .fm-set-row:focus-within{padding-left:0!important;padding-right:0!important;border-radius:0!important;background:transparent!important}
.fm-root .fm-switch:focus-visible{outline:2px solid var(--fm-accent);outline-offset:2px}

/* 效率模式：为回执预留固定高度，按钮定宽，开关不引起抖动。 */
.fm-theme-preset-box{align-items:flex-start!important;gap:8px 12px!important}
.fm-theme-preset-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.fm-theme-preset-note{flex:0 0 100%;min-height:17px;line-height:17px;margin:0;font-size:11px;overflow-wrap:anywhere}

/* 状态按钮显示：标题、模式、宽度与预览构成同一组，宽度行不再单独漂浮。 */
.fm-status-block{display:flex;flex-direction:column;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))}
.fm-status-title{display:flex;align-items:center;gap:4px;font-size:12.5px;font-weight:650}
.fm-status-block .fm-seg{display:flex;flex-wrap:wrap;width:100%}
.fm-status-block .fm-seg button{flex:1 1 auto}
.fm-status-width-row{display:flex;align-items:center;gap:10px;margin-top:0!important;padding-top:0!important;border-top:0!important}
.fm-status-width-row .fm-set-label{flex:none;min-width:64px;margin:0;font-size:12px;font-weight:600}
.fm-status-width-slider{flex:1;min-width:80px}
.fm-status-showcase{margin-top:4px!important}

/* 强调色：整行铺开，色块网格对齐，不再把自选挤到孤零零下一行。 */
.fm-accent-row{gap:8px!important}
.fm-accent-settings{display:flex!important;flex-direction:column;align-items:stretch!important;gap:8px!important;width:100%;min-width:0}
.fm-accent-row .fm-swatches{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important;width:100%;justify-content:stretch!important}
.fm-accent-row .fm-swatch{width:100%;min-width:0;justify-content:center;padding:0 6px}
.fm-accent-row .fm-contrast-readout{align-self:flex-start}

/* 小元定制：全宽分组、统一折叠头、造型与状态预览严格居中。 */
.fm-bot-section-pair{display:flex!important;flex-direction:column!important;gap:10px!important;align-items:stretch!important}
.fm-bot-section-pair>.fm-bot-fold-group{width:100%!important;min-width:0}
.fm-bot-fold-group{padding:0!important;border-radius:12px!important;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 38%,var(--dsw-alias-bg-layer-1,#fff))!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))!important}
.fm-bot-fold-group .fm-bot-group-head{padding:9px 12px!important;margin:0!important;min-height:42px;align-items:center!important;gap:8px!important}
.fm-root #fm-set-appearance-motion .fm-bot-group-body{display:flex!important;flex-direction:column!important;gap:0!important}
.fm-root .fm-bot-fold-group .fm-bot-group-title{flex:1 1 auto!important;min-width:0}
@media (max-width:700px){
  .fm-root .fm-bot-fold-group .fm-bot-group-head{flex-direction:row!important;align-items:center!important;justify-content:space-between!important;flex-wrap:nowrap!important}
  .fm-root .fm-bot-fold-group .fm-bot-group-title{flex-wrap:wrap!important}
}
.fm-bot-fold-group .fm-bot-group-title{font-size:12px!important;line-height:1.25;min-width:0;flex-wrap:wrap;row-gap:3px}
.fm-bot-fold-group .fm-bot-fold-body .fm-bot-group-body{padding:2px 12px 12px!important;gap:12px 16px!important}
.fm-bot-fold-summary{background:var(--dsw-alias-bg-layer-2,#f6f8fa)!important;color:var(--dsw-alias-label-secondary,#57606a)!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07))!important;max-width:min(60%,360px);line-height:1.45!important}
.fm-bot-fold-summary:hover,.fm-bot-fold-summary:focus-visible{background:var(--fm-accent-soft)!important;color:var(--fm-accent)!important;border-color:var(--fm-accent-line)!important;outline:none}
.fm-bot-toggle-master{background:var(--dsw-alias-bg-layer-2,#f6f8fa)!important;border-color:var(--fm-accent-line)!important}
.fm-bot-section-pair .fm-bot-shapes{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:8px!important}
.fm-bot-shape-option{display:flex;flex-direction:column;align-items:center!important;justify-content:center!important;min-height:64px;padding:8px 4px 7px!important;gap:4px!important}
.fm-bot-shape-preview{display:flex!important;align-items:center!important;justify-content:center!important;width:38px!important;height:38px!important;margin:0 auto!important;padding:0!important;line-height:0!important;overflow:visible!important}
.fm-bot-shape-preview .fm-bot-face{display:block!important;width:32px!important;height:32px!important;margin:0!important;flex:none;transform:none!important}
.fm-bot-shape-name{line-height:1.3!important;text-align:center}
.fm-bot-stage{align-items:center!important;justify-content:flex-start!important}
.fm-bot-stage-state{display:inline-flex!important;align-items:center!important;justify-content:center!important;padding:0!important;line-height:0!important}
.fm-bot-stage-state .fm-bot-face{display:block!important;width:19px!important;height:19px!important;margin:0!important;transform:none!important}
.fm-bot-stage-face{display:inline-flex!important;align-items:center!important;justify-content:center!important;line-height:0!important}
.fm-bot-stage-face .fm-bot-wrap{width:100%!important;height:100%!important;display:flex!important;align-items:center!important;justify-content:center!important;line-height:0!important;overflow:visible!important}
.fm-bot-stage-face .fm-bot-face{width:42px!important;height:42px!important;max-width:42px!important;max-height:42px!important;margin:0!important;flex:none!important}
.fm-bot-stage-state .fm-bot-wrap{width:100%!important;height:100%!important;display:flex!important;align-items:center!important;justify-content:center!important;line-height:0!important;overflow:visible!important}
.fm-bot-features-layout{gap:14px 20px!important}
.fm-bot-features-right{gap:14px!important}
.fm-bot-features-bottom{gap:14px 20px!important}
.fm-bot-detail-modes{gap:8px!important}
.fm-bubble-style-grid{grid-template-columns:repeat(auto-fit,minmax(118px,1fr))!important;gap:8px!important}
.fm-bot-group-body .fm-bot-toggle-row{padding:9px 11px!important}
.fm-bot-model-box{gap:8px!important}
.fm-bot-controls{gap:12px!important}
.fm-bot-tabs-row{gap:8px!important;margin-bottom:2px}
@media (max-width:700px){.fm-bot-section-pair .fm-bot-shapes{grid-template-columns:repeat(4,minmax(0,1fr))!important}}

/* 概览：默认信任不再显示顶部条；只有显式取消信任后才显示，并保持图标/文案/按钮居中。 */
.fm-hf-card .fm-trust-notice{margin:12px 14px 0!important;padding:10px 12px!important;display:flex;align-items:center!important;justify-content:space-between!important;gap:10px!important;border-radius:12px!important;border:1px solid var(--fm-accent-line)!important;background:var(--fm-accent-soft)!important;box-shadow:none!important}
.fm-trust-icon{display:inline-grid!important;place-items:center!important;width:28px!important;height:28px!important;padding:0!important;line-height:0!important;border-radius:9px!important;flex:none!important;background:var(--dsw-alias-bg-layer-1,#fff)!important;color:var(--fm-accent)!important;box-shadow:none!important}
.fm-trust-copy{display:flex!important;flex-direction:column;gap:2px!important;flex:1;min-width:0}
.fm-trust-copy strong{font-size:12px;line-height:1.3}
.fm-trust-copy span{font-size:11.5px;line-height:1.4;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-trust-action{flex:none;white-space:nowrap}

/* 概览右侧：采用热力图铺满栏宽，不再左侧一小块右侧大片空白。 */
.fm-root .fm-feedback-heat .fm-heat-grid{max-width:none!important;width:100%!important;grid-template-columns:repeat(7,minmax(0,1fr))!important;gap:6px!important;margin-top:8px!important}
.fm-root .fm-heat-cell{aspect-ratio:auto!important;height:26px!important;border-radius:7px!important}
.fm-root .fm-heat-legend{justify-content:flex-end;margin-top:8px!important}
.fm-root .fm-hf-side{gap:12px!important;min-width:0}
.fm-root .fm-hf-side>*{min-width:0}

/* 概览底部：合并预览/整理记录等自适应双栏，只有一项时占满整行，卡片内容不再互相挤压。 */
.fm-root .fm-hf-lower{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))!important;gap:12px!important;align-items:stretch!important;padding:0 15px 15px!important}
.fm-root .fm-hf-lower>*{min-width:0;width:100%;box-sizing:border-box;margin-top:0!important}
.fm-root .fm-hf-lower>*:only-child{grid-column:1/-1}
.fm-root .fm-hf-lower .fm-health-risks,.fm-root .fm-hf-lower .fm-merge-card,.fm-root .fm-hf-lower .fm-tidy-report{margin-top:0!important;padding:12px 13px!important;border-radius:12px!important;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))!important;background:var(--dsw-alias-bg-layer-1,#fff)!important}
.fm-root .fm-hf-lower .fm-merge-card{display:flex;flex-direction:column;gap:6px}
.fm-root .fm-hf-lower .fm-merge-card .fm-tidy-report-actions{margin-top:2px}
.fm-root .fm-hf-lower .fm-tidy-report-head{margin-bottom:4px}
.fm-root .fm-hf-lower .fm-tidy-report-row{min-height:22px}
.fm-root .fm-hf-lower .fm-tidy-report-actions .fm-btn{white-space:nowrap}

/* 内容分类：改为横向长条，统一用强调色与中性表面，不再出现绿配紫、黄配深蓝。 */
.fm-root .fm-flow-card .fm-cat-rail{display:flex!important;gap:10px!important;padding:4px 2px 8px!important;align-items:stretch!important;overflow-x:auto;overflow-y:hidden}
.fm-root .fm-cat-node{--fm-cat-c:var(--fm-accent)!important;flex:1 1 176px!important;max-width:none!important;min-width:168px;display:grid!important;grid-template-columns:30px minmax(0,1fr) 18px!important;grid-template-areas:"icon body arrow"!important;align-items:center!important;gap:8px 10px!important;padding:10px 12px!important;min-height:62px;border-radius:12px!important;border:1px solid color-mix(in srgb,var(--fm-accent) 14%,var(--dsw-alias-border-l1,rgba(0,0,0,.1)))!important;background:var(--dsw-alias-bg-layer-1,#fff)!important;box-shadow:none!important;overflow:hidden!important;flex-direction:row!important}
.fm-root .fm-cat-node::before,.fm-root .fm-cat-node::after{display:none!important}
.fm-root .fm-cat-node:hover{background:var(--dsw-alias-bg-layer-2,#f6f8fa)!important;border-color:var(--fm-accent-line)!important;box-shadow:none!important;transform:translateY(-1px)!important}
.fm-root .fm-cat-node:active{transform:translateY(0)!important}
.fm-root .fm-cat-node .fm-cat-icon{grid-area:icon;width:30px!important;height:30px!important;border-radius:9px!important;background:var(--fm-accent-soft)!important;color:var(--fm-accent)!important;box-shadow:none!important}
.fm-root .fm-cat-node .fm-cat-body{grid-area:body;display:flex!important;flex-direction:column;gap:1px!important;min-width:0;text-align:left}
.fm-root .fm-cat-node .fm-cat-name{font-size:12.5px!important;font-weight:650!important;line-height:1.35!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-root .fm-cat-node .fm-cat-count{font-size:10.5px!important;text-align:left!important;line-height:1.3}
.fm-root .fm-cat-node .fm-cat-titles{display:block!important;min-height:0!important;margin-top:1px!important;font-size:10.5px!important;line-height:1.35!important;color:var(--dsw-alias-label-tertiary,#8b949e)!important;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis}
.fm-root .fm-cat-node .fm-cat-arrow{grid-area:arrow;display:grid!important;place-items:center;width:18px!important;height:18px!important;border-radius:0!important;background:transparent!important;color:var(--dsw-alias-label-tertiary,#8b949e)!important;box-shadow:none!important;transition:transform .18s ease,color .18s ease}
.fm-root .fm-cat-node:hover .fm-cat-arrow{transform:translateX(2px);color:var(--fm-accent)!important}
.fm-root .fm-cat-node .fm-cat-kinds{margin-top:1px!important;gap:4px!important}
.fm-root .fm-cat-node .fm-cat-kind{color:var(--dsw-alias-label-tertiary,#8b949e)!important}
@media (max-width:520px){.fm-root .fm-cat-node{min-width:156px;flex-basis:156px!important}}

/* 最近变化与规则文件：列表只纵向滚动，悬停不再触发横向滚动条。 */
.fm-root .fm-cr-split{min-width:0}
.fm-root .fm-recent-pane{min-width:0;overflow:hidden}
.fm-root .fm-recent-list{overflow-x:hidden!important;overflow-y:auto!important;width:100%;box-sizing:border-box;padding-right:4px!important}
.fm-root .fm-recent-item{width:100%!important;max-width:100%;min-width:0;box-sizing:border-box;transform:none!important}
.fm-root .fm-recent-item:hover{transform:none!important;background:var(--dsw-alias-bg-layer-2,#f6f8fa)!important;border-color:var(--fm-accent-line)!important}
.fm-root .fm-recent-item>*{min-width:0}

/* 历史快照：整个小板块都是按钮，点任意位置都能展开/收起差异。 */
.fm-root button.fm-hist-row{appearance:none;width:100%;box-sizing:border-box;font:inherit;color:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px}
.fm-root button.fm-hist-row:hover{background:color-mix(in srgb,var(--fm-accent-soft) 65%,var(--dsw-alias-bg-layer-1,#fff))!important;border-color:var(--fm-accent-line)!important}
.fm-root button.fm-hist-row.on{background:var(--fm-accent-soft)!important;border-color:var(--fm-accent-line)!important}
.fm-root button.fm-hist-row:disabled{opacity:.6;cursor:default}
.fm-root .fm-hist-row-main{display:flex;flex-wrap:wrap;align-items:center;gap:4px 9px;min-width:0;flex:1}
.fm-root .fm-hist-row-action{pointer-events:none;flex:none;display:inline-flex;align-items:center;gap:4px;min-height:26px;padding:0 8px;font-size:11.5px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#57606a)}
.fm-root button.fm-hist-row:hover .fm-hist-row-action,.fm-root button.fm-hist-row.on .fm-hist-row-action{border-color:var(--fm-accent-line);color:var(--fm-accent)}

/* ===== 交互与排版修复批次：去灰影、统一折叠/动效、状态预览、小元、设置与关系图 ===== */
/* 1) 折叠头与卡片：悬停只用强调色柔光，不用暗灰背景/投影；选中和点击后不残留灰影。 */
.fm-root .fm-card{box-shadow:none!important;transition:border-color .2s ease,background-color .2s ease,box-shadow .2s ease}
.fm-root .fm-card:hover,.fm-root[data-theme="dark"] .fm-card:hover{box-shadow:none!important;border-color:color-mix(in srgb,var(--fm-accent) 26%,var(--dsw-alias-border-l1,rgba(0,0,0,.08)))!important}
.fm-root .fm-recycle-card,.fm-root .fm-hist-entry .fm-hist-detail,.fm-root .fm-learn-fold,.fm-root .fm-learn-storage{box-shadow:none!important}
.fm-root .fm-fold-head{transition:background-color .18s ease,color .18s ease,transform .22s var(--fm-spring,cubic-bezier(.2,1.16,.3,1))}
.fm-root .fm-fold-head:hover,.fm-root .fm-card-head.fm-fold-head:hover{background:color-mix(in srgb,var(--fm-accent) 8%,transparent)!important;box-shadow:none!important}
.fm-root .fm-fold-head:focus-within,.fm-root .fm-fold-head:active,.fm-root .fm-card-head.fm-fold-head:focus-within{background:color-mix(in srgb,var(--fm-accent) 4%,transparent)!important;box-shadow:none!important}
.fm-root .fm-fold-head:focus,.fm-root .fm-fold-head:focus-visible{outline:none!important}
.fm-root .fm-fold-head:focus-visible{outline:2px solid var(--fm-accent)!important;outline-offset:2px}
.fm-root .fm-fold-head .fm-card-title,.fm-root .fm-fold-head .fm-set-label{display:inline-flex;align-items:center;gap:4px}
.fm-root .fm-help-tip{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;top:0;flex:none}
.fm-root .fm-set-row{align-items:center}
.fm-root .fm-set-row-col{align-items:stretch;min-width:0}
.fm-root .fm-set-info{min-width:0}
.fm-root .fm-set-label{display:inline-flex;align-items:center;gap:4px;line-height:1.4}
.fm-card-fold-body .fm-card-fold-inner,.fm-bot-studio-fold .fm-bot-studio{min-width:0}
.fm-card-fold-body[data-open="true"]>.fm-fold-collapse-inner{animation:fm-soft-in .24s ease both}
@keyframes fm-soft-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
.fm-root[data-motion-cards="off"] .fm-card-fold-body[data-open="true"]>.fm-fold-collapse-inner,.fm-root[data-motion="reduced"] .fm-card-fold-body[data-open="true"]>.fm-fold-collapse-inner{animation:none!important}

/* 2) 全局外观与动效：去除效率模式后的紧凑操作行 + 两列动效开关。 */
.fm-theme-preset-row{display:flex;justify-content:flex-end;align-items:center;gap:6px;margin:0 0 4px}
.fm-theme-preset-row .fm-theme-preset-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.fm-theme-preset-row .fm-theme-preset-note{margin:0;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-motion-section{display:grid;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}
.fm-motion-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.fm-motion-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.fm-motion-item{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f6f8fa);transition:border-color .18s ease,background-color .18s ease}
.fm-motion-item:hover{border-color:var(--fm-accent-line);background:color-mix(in srgb,var(--fm-accent-soft) 55%,var(--dsw-alias-bg-layer-2,#f6f8fa))}
.fm-motion-item.is-disabled{opacity:.55}
.fm-motion-item-label{font-size:12px;color:var(--dsw-alias-label-primary,#1f2328);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-motion-disabled-hint{margin:0}
@media (max-width:560px){.fm-motion-grid{grid-template-columns:minmax(0,1fr)}}

/* 3) 状态按钮显示：预览在分割器下方，宽度滑块在其下一层；极简切换用过渡而非瞬移。 */
.fm-root .fm-status-block{gap:8px}
.fm-root .fm-status-showcase{margin-top:0!important;padding:12px 13px;transition:padding .26s ease,min-height .26s ease}
.fm-root .fm-status-showcase[data-mode="minimal"]{padding:10px 13px}
.fm-root .fm-status-width-wrap{display:grid;grid-template-rows:minmax(0,1fr);opacity:1;visibility:visible;transition:grid-template-rows .28s cubic-bezier(.22,.8,.28,1),opacity .2s ease,margin-top .28s cubic-bezier(.22,.8,.28,1),visibility 0s linear 0s}
.fm-root .fm-status-width-wrap.is-collapsed{grid-template-rows:minmax(0,0fr);opacity:0;visibility:hidden;pointer-events:none;margin-top:-8px;transition:grid-template-rows .28s cubic-bezier(.22,.8,.28,1),opacity .18s ease,margin-top .28s cubic-bezier(.22,.8,.28,1),visibility 0s linear .28s}
.fm-root .fm-status-block[data-mode="minimal"] .fm-status-dot-legend{margin-top:0;padding-top:0;border-top:0}
.fm-root .fm-status-width-wrap>.fm-status-width-row{min-height:0;overflow:hidden;margin-top:0!important;padding-top:0!important;border-top:0!important}
.fm-root .fm-status-showcase .fm-status-preview-pill{overflow:visible!important;transition:width .28s cubic-bezier(.22,.8,.28,1),min-width .28s cubic-bezier(.22,.8,.28,1),max-width .28s cubic-bezier(.22,.8,.28,1),height .24s ease,padding .24s ease,gap .24s ease,border-radius .24s ease,background-color .2s ease}
.fm-root .fm-status-showcase .fm-status-preview-label{min-width:0;overflow:hidden}
.fm-root .fm-status-showcase[data-mode="text"] .fm-status-preview-label{min-width:0;width:auto}
.fm-root .fm-status-showcase[data-mode="both"] .fm-status-preview-label{overflow:hidden}
.fm-root .fm-status-showcase[data-mode="status"] .fm-status-preview-pill{overflow:visible!important}
.fm-root .fm-status-preview-pill .fm-hbtn-dot{flex:none;margin:0}
.fm-root .fm-status-dot-legend .fm-hbtn-dot,.fm-root .fm-dot-legend-item .fm-hbtn-dot{flex:none!important;overflow:visible}
.fm-root .fm-status-dot-legend .fm-hbtn-dot[data-state="success"],.fm-root .fm-status-dot-legend .fm-hbtn-dot[data-state="ready"]{box-shadow:0 0 0 3px var(--fm-accent-soft)}

/* 4) 设置页：记忆写法示例不溢出、文本域收窄、项目召回别名折叠统一。 */
.fm-root .fm-style-chips{display:flex;flex-wrap:wrap;gap:6px;max-width:100%;min-width:0}
.fm-root .fm-style-detail{min-width:0;max-width:100%;overflow:hidden;box-sizing:border-box}
.fm-root .fm-style-detail-desc,.fm-root .fm-style-example{max-width:100%;min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal}
.fm-root .fm-style-example{display:flex;flex-wrap:wrap;align-items:flex-start;gap:4px 8px;padding:8px 10px;border-radius:10px;box-sizing:border-box}
.fm-root .fm-style-example-label{flex:none}
.fm-root .fm-style-example-text{flex:1 1 220px;min-width:0;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.fm-root .fm-set-row-col .fm-input,.fm-root .fm-set-row-col .fm-textarea{width:100%;max-width:100%;box-sizing:border-box}
.fm-root .fm-recall-fold{margin-bottom:10px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 45%,var(--dsw-alias-bg-layer-1,#fff));overflow:hidden}
.fm-root .fm-recall-fold-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:10px 12px;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:650;text-align:left;cursor:pointer;transition:background-color .18s ease}
.fm-root .fm-recall-fold-head:hover{background:color-mix(in srgb,var(--fm-accent) 8%,transparent)}
.fm-root .fm-recall-fold-title{display:inline-flex;align-items:center;gap:4px;min-width:0}
.fm-root .fm-recall-fold-arrow{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .24s cubic-bezier(.3,1.25,.5,1),color .18s ease}
.fm-root .fm-recall-fold-arrow.is-open{transform:rotate(180deg);color:var(--fm-accent)}
.fm-root .fm-recall-fold-inner{display:flex;flex-direction:column;gap:8px;padding:0 12px 12px}
.fm-root .fm-recall-fold-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}

/* 5) 小元定制：预览框固定高度、下拉菜单不被折叠组裁切、表情细节全宽不截断。 */
.fm-root .fm-bot-stage{height:72px;min-height:72px;box-sizing:border-box;padding:8px 12px!important;align-items:center!important;overflow:visible}
.fm-root .fm-bot-stage-face{width:54px!important;height:54px!important;flex:none}
.fm-root .fm-bot-stage-info{height:100%;justify-content:center;min-width:0}
.fm-root .fm-bot-fold-group{overflow:visible!important}
.fm-root .fm-bot-fold-group .fm-bot-fold-body{overflow:visible!important}
.fm-root .fm-bot-fold-group .fm-bot-group-body{padding-bottom:12px!important}
.fm-root .fm-select-wrap.is-open{z-index:60}
.fm-root .fm-select-menu{z-index:80;max-height:min(300px,50vh);overflow-y:auto;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));box-shadow:0 16px 32px -18px rgba(15,23,42,.45)}
.fm-root .fm-bot-group-body>.fm-bot-features-layout{grid-column:1/-1;width:100%!important}
.fm-root .fm-bot-features-layout{display:flex!important;flex-direction:column!important;gap:12px!important;align-items:stretch!important}
.fm-root .fm-bot-features-left,.fm-root .fm-bot-features-right,.fm-root .fm-bot-features-bottom{display:flex!important;flex-direction:column;gap:8px;min-width:0;width:100%!important;max-width:100%!important;box-sizing:border-box}
.fm-root .fm-bot-detail-modes{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important;width:100%!important}
.fm-root .fm-bot-detail-modes>*{min-width:0;white-space:normal!important;overflow-wrap:anywhere;line-height:1.35!important;padding:8px 6px!important;height:auto!important}
.fm-root .fm-bot-detail-option .fm-bot-detail-name{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;line-height:1.35!important;font-size:10.5px!important}
.fm-root .fm-bot-detail-option .fm-bot-detail-name{word-break:break-word}
.fm-root .fm-bot-features-bottom{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px 14px!important;align-items:start}
.fm-root .fm-bot-features-bottom .fm-bot-select-box{min-width:0;width:100%}
@media (max-width:620px){
  .fm-root .fm-bot-detail-modes{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .fm-root .fm-bot-features-bottom{grid-template-columns:minmax(0,1fr)!important}
  .fm-root .fm-bot-stage{height:auto;min-height:72px}
}
@media (max-width:520px){
  .fm-root .fm-bot-stage{height:auto;min-height:72px;flex-wrap:wrap}
}

/* 6) 回收站：统一折叠头/折叠体，去掉多余暗影和悬停蓝条。 */
.fm-root .fm-recycle-card{overflow:visible!important;padding:0!important}
.fm-root .fm-recycle-head{padding:13px 16px;margin:0!important}
.fm-root .fm-recycle-head-main{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.fm-root .fm-recycle-head .fm-card-title{margin:0}
.fm-root .fm-recycle-head .fm-graph-chevron{transition:transform .24s cubic-bezier(.3,1.25,.5,1),color .18s ease}
.fm-root .fm-recycle-fold-inner{padding:0 14px 14px}
.fm-root .fm-recycle-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}
.fm-root .fm-recycle-card[data-collapsed="true"] .fm-recycle-head .fm-graph-chevron{transform:rotate(-90deg)}
.fm-root .fm-recycle-fold-inner .fm-recycle-body>.fm-recycle-item:first-child{margin-top:0}

/* 7) 学习页折叠统一（含少数仍用原生 details 的子面板）。 */
.fm-root .fm-learn-fold:not(.fm-learn-preview):not(.fm-learn-sources){margin-top:12px;padding:0!important;border:1px solid var(--learn-border,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 40%,var(--dsw-alias-bg-layer-1,#fff));overflow:hidden}
.fm-root .fm-learn-fold-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:11px 12px;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:650;text-align:left;cursor:pointer;transition:background-color .18s ease}
.fm-root .fm-learn-fold-head:hover{background:color-mix(in srgb,var(--fm-accent) 8%,transparent)}
.fm-root .fm-learn-fold-title{display:inline-flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap}
.fm-root .fm-learn-fold-arrow{flex:none;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .24s cubic-bezier(.3,1.25,.5,1),color .18s ease}
.fm-root .fm-learn-fold-arrow.is-open{transform:rotate(180deg);color:var(--fm-accent)}
.fm-root .fm-learn-fold-body>.fm-learn-fold-inner{display:flex;flex-direction:column;gap:9px;padding:0 12px 12px}
.fm-root .fm-learn-preview,.fm-root .fm-learn-sources{margin-top:6px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#f6f8fa) 35%,var(--dsw-alias-bg-layer-1,#fff));overflow:hidden}
.fm-root .fm-learn-preview>.fm-learn-fold-inner,.fm-root .fm-learn-sources>.fm-learn-fold-inner{display:flex;flex-direction:column;gap:9px;padding:0 12px 12px}
.fm-root .fm-learn-preview textarea{width:100%;box-sizing:border-box;min-height:72px}
.fm-root .fm-learn-scenes .fm-preset[aria-current="true"]{cursor:default;display:inline-flex;align-items:center;justify-content:center}
.fm-root details.fm-learn-fold>summary{display:flex;align-items:center;gap:6px;padding:11px 12px;border-radius:10px;cursor:pointer;font-weight:650;list-style:none;transition:background-color .18s ease}
.fm-root details.fm-learn-fold>summary::-webkit-details-marker{display:none}
.fm-root details.fm-learn-fold>summary::after{content:'▾';margin-left:auto;color:var(--dsw-alias-label-tertiary,#8b949e);transition:transform .24s cubic-bezier(.3,1.25,.5,1)}
.fm-root details.fm-learn-fold[open]>summary{background:color-mix(in srgb,var(--fm-accent) 6%,transparent)}
.fm-root details.fm-learn-fold[open]>summary::after{transform:rotate(180deg);color:var(--fm-accent)}
.fm-root details.fm-learn-fold>summary:hover{background:color-mix(in srgb,var(--fm-accent) 8%,transparent)}
.fm-root details.fm-learn-fold[open]>*:not(summary){padding-left:12px;padding-right:12px;animation:fm-soft-in .24s ease both}
.fm-root details.fm-learn-fold[open]>*:not(summary):last-child{padding-bottom:12px}
.fm-root .fm-learn-fold-head .fm-help-tip{font-weight:400}

/* 8) 总览：账本整行铺开，左栏不再被右栏长内容拉出大片留白。 */
.fm-root .fm-hf-lower .fm-ledger-card,.fm-root .fm-hf-lower .fm-recall-ledger{grid-column:1/-1}
.fm-root .fm-hf-lower .fm-ledger-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important}
.fm-root .fm-hf-health{display:flex;flex-direction:column;min-width:0}
.fm-root .fm-hf-health>.fm-hf-overview{flex:none}
.fm-root .fm-hf-side{justify-content:flex-start}
@media (max-width:760px){.fm-root .fm-hf-lower .fm-ledger-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media (max-width:520px){.fm-root .fm-hf-lower .fm-ledger-grid{grid-template-columns:minmax(0,1fr)!important}}

/* 9) 目录详情只读元信息提示。 */
.fm-root .fm-detail-meta-readonly{display:flex;align-items:flex-start;gap:6px;margin-top:8px;padding:8px 10px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-2,#f6f8fa);font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.fm-root .fm-detail-meta-readonly .fm-icon{flex:none;margin-top:2px;color:var(--fm-accent)}

/* 10) 关系图与目录/关系图切换：保留两栏避免重新挂载抖动，补悬停与切换过渡。 */
.fm-root .fm-dir-pane[data-active="true"]{animation:fm-pane-in .26s cubic-bezier(.22,.8,.28,1) both}
@keyframes fm-pane-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.fm-root .fm-dir-pane[hidden]{display:none!important}
.fm-root .fm-graph-canvas-wrap{min-height:300px;transition:opacity .24s ease,border-color .2s ease,box-shadow .24s ease}
.fm-root .fm-graph-node,.fm-root .fm-graph-edge,.fm-root .fm-graph-node-label,.fm-root .fm-graph-edge-label{transition:opacity .2s ease,transform .22s cubic-bezier(.2,1.16,.3,1),fill .18s ease,stroke .18s ease,stroke-width .18s ease}
.fm-root .fm-graph-node{transform-box:fill-box;transform-origin:center}
.fm-root .fm-graph-node:hover,.fm-root .fm-graph-node.is-focused{transform:scale(1.06)}
.fm-root .fm-graph-edge{transition:opacity .2s ease,stroke .18s ease,stroke-width .18s ease}
.fm-root .fm-graph-edge:hover{stroke-width:2.4px}
.fm-root .fm-graph-zoom-btn,.fm-root .fm-graph-reset,.fm-root .fm-subtab,.fm-root .fm-graph-toggle{transition:background-color .18s ease,color .18s ease,border-color .18s ease,transform .2s cubic-bezier(.2,1.16,.3,1),box-shadow .2s ease}
.fm-root .fm-graph-zoom-btn:active:not(:disabled),.fm-root .fm-graph-reset:active:not(:disabled),.fm-root .fm-subtab:active{transform:scale(.95)}
.fm-root .fm-subtabs .fm-subtab-ind{transition:transform .28s cubic-bezier(.3,1.25,.5,1),opacity .2s ease}
@media (max-width:760px){.fm-root .fm-graph-canvas-wrap{min-height:240px}}

/* 11) 历史热力图切换与通用悬停/按压过渡。 */
.fm-root .fm-hist-density-cell{transition:background-color .2s ease,box-shadow .22s ease,transform .22s cubic-bezier(.2,1.16,.3,1),border-color .2s ease}
.fm-root .fm-hist-density-cell:hover{transform:translateY(-2px) scale(1.03);z-index:2}
.fm-root .fm-hist-density-cell.is-selected{transform:translateY(-1px);box-shadow:0 0 0 2px var(--fm-accent-soft),0 8px 14px -10px var(--fm-accent-line)}
.fm-root .fm-hist-list-anim{animation:fm-hist-switch .26s cubic-bezier(.22,.8,.28,1) both}
@keyframes fm-hist-switch{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.fm-root .fm-btn{transition:background-color .18s ease,color .18s ease,border-color .18s ease,box-shadow .2s ease,transform .2s cubic-bezier(.2,1.16,.3,1),opacity .18s ease}
.fm-root .fm-btn:hover:not(:disabled){transform:translateY(-1px)}
.fm-root .fm-btn:active:not(:disabled){transform:translateY(0) scale(.97)}
.fm-root .fm-switch{transition:background-color .2s ease,border-color .18s ease,box-shadow .2s ease}
.fm-root .fm-switch::after{transition:transform .26s cubic-bezier(.3,1.25,.5,1),box-shadow .2s ease}
.fm-root .fm-seg button{transition:background-color .2s ease,color .2s ease,transform .2s cubic-bezier(.2,1.16,.3,1)}
.fm-root .fm-seg button:active{transform:scale(.97)}
.fm-root .fm-seg-ind{transition:transform .3s cubic-bezier(.3,1.25,.5,1),width .3s cubic-bezier(.3,1.25,.5,1),opacity .2s ease}
.fm-root .fm-select{transition:border-color .18s ease,background-color .18s ease,box-shadow .2s ease,transform .2s cubic-bezier(.2,1.16,.3,1)}
.fm-root .fm-select:hover:not(:disabled){border-color:var(--fm-accent-line);transform:translateY(-1px)}
.fm-root .fm-select:active:not(:disabled){transform:translateY(0) scale(.99)}
.fm-root .fm-icon{transition:transform .22s cubic-bezier(.3,1.25,.5,1),color .18s ease,opacity .18s ease}
.fm-root[data-motion="reduced"] .fm-dir-pane[data-active="true"],.fm-root[data-motion="reduced"] .fm-hist-list-anim{animation:none!important}
.fm-root[data-motion="reduced"] .fm-card-fold-body[data-open="true"]>.fm-fold-collapse-inner{animation:none!important}

`

    async function request(url, timeout = 15000, init = {}) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          ...init,
          headers: { accept: 'application/json', ...(init.headers ?? {}) },
          signal: controller.signal,
        })
        let data = null
        try { data = await response.json() } catch { data = null }
        if (!response?.ok || data?.ok === false || data === null) {
          const reason = (data && (data.message || data.error || data.failure?.message)) || (response ? `HTTP ${response.status}` : 'network')
          const error = new Error(reason)
          error.status = response ? response.status : 0
          error.code = data?.code ?? data?.failure?.code ?? ''
          error.regressed = Array.isArray(data?.regressed) ? data.regressed : []
          error.command = typeof data?.command === 'string' ? data.command : ''
          throw error
        }
        return data
      } catch (error) {
        if (error instanceof Error && error.status !== undefined) throw error
        const wrapped = new Error(error instanceof Error ? error.message : String(error))
        wrapped.status = 0
        wrapped.code = error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK'
        throw wrapped
      } finally {
        clearTimeout(timer)
      }
    }

    function safeErrorMessage(failure) {
      const raw = typeof failure?.message === 'string' ? failure.message : ''
      const firstLine = raw.split(/[\r\n]+/u)[0] || (typeof failure === 'string' ? failure : '')
      if (firstLine === '') return ''
      let text = firstLine.replace(/[A-Za-z]:\\[^\s"'`]+/gu, '…').replace(/(^|\s)\/[^\s"'`]+/gu, '$1…')
      text = text.replace(/(\b(?:token|api[_-]?key|secret|password|authorization))\s*[:=]\s*[^\s,;]+/giu, '$1=…')
      text = text.replace(/\s+/gu, ' ').trim()
      if (text.length > 160) text = `${text.slice(0, 157)}…`
      return text
    }

    function errorTextFor(t, failure) {
      const status = Number(failure?.status ?? 0)
      if (failure?.code === 'DISABLED') return t('error.disabled')
      if (failure?.code === 'FORBIDDEN') return t('error.forbidden')
      if (failure?.code === 'SETTINGS_UNAVAILABLE') return t('error.settingsUnavailable')
      if (failure?.code === 'WORKSPACE_UNTRUSTED') return t('error.workspaceUntrusted')
      if (failure?.code === 'TIMEOUT') return t('error.timeout')
      if (failure?.code === 'NETWORK') return t('error.network')
      if (status === 401 || status === 403) return t('error.auth', { status })
      if (status === 404 && !failure?.code) return t('error.route')
      const safe = safeErrorMessage(failure)
      return t('error.load', { message: safe !== '' ? safe : t('error.unknown') })
    }

    async function copyText(value) {
      const text = String(value ?? '')
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch { /* 回退到选择复制 */ }
      try {
        if (typeof document === 'undefined' || !document.body) return false
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    // ---- DeepSeek 输入框桥接（官方 conversation.input.left 槽位）----
    // 宿主通过标准 props 把当前会话的 inputActions 与 useInput 注入槽位；
