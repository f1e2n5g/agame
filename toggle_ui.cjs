const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

// Add states
code = code.replace(/const \[showHelpPanel, setShowHelpPanel\] = useState\(false\);/, 
  'const [showHelpPanel, setShowHelpPanel] = useState(false);\n  const [showStatsPanel, setShowStatsPanel] = useState(window.innerWidth > 768);\n  const [showRightPanels, setShowRightPanels] = useState(window.innerWidth > 768);');

// Wrap left panel (Stats)
code = code.replace(/<div className=\{\`absolute left-4 top-4 z-30 w-\[min\(23\.5rem,calc\(100vw-2rem\)\)\] space-y-3 \$\{!(.*)\} id="hud-stats-sheet">/g, 
  `{showStatsPanel && (
      <div className={\`absolute left-4 top-16 z-30 w-[min(23.5rem,calc(100vw-2rem))] space-y-3 \${!$1} id="hud-stats-sheet">`);

// Close left panel
code = code.replace(/(id="minimap-radar">)/, `  )}
      $1`);

// Wrap right panel (Map & Quests)
code = code.replace(/<div className="absolute right-4 top-4 z-30 hidden w-\[13\.75rem\] flex-col gap-3 md:flex" id="minimap-radar">/g, 
  `{showRightPanels && (
      <div className="absolute right-4 top-16 z-30 flex w-[13.75rem] flex-col gap-3" id="minimap-radar">`);

// Close right panel
code = code.replace(/(<div className="hud-panel absolute bottom-\[11\.25rem\] left-1\/2)/, `      )}
      $1`);

// Add Toggle Buttons to Top Bar
code = code.replace(/(<button\s*onClick=\{.*setShowHelpPanel\(true\).*>[\s\S]*?<\/button>)/, `$1
      <button
        onClick={() => setShowStatsPanel(p => !p)}
        className="absolute left-4 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/80 text-cyan-200 shadow-lg backdrop-blur transition hover:bg-slate-800"
        title="角色狀態"
      >
        <Activity className="h-5 w-5" />
      </button>

      <button
        onClick={() => setShowRightPanels(p => !p)}
        className="absolute right-16 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/80 text-cyan-200 shadow-lg backdrop-blur transition hover:bg-slate-800"
        title="任務與地圖"
      >
        <MapPin className="h-5 w-5" />
      </button>`);

// Fix settings panel which is also absolute
code = code.replace(/<section className="hud-panel pointer-events-auto absolute bottom-4 right-4 hidden w-\[19rem\] rounded-xl p-4 md:block" id="settings-panel">/g, 
  `{showRightPanels && (
        <section className="hud-panel pointer-events-auto absolute bottom-[5.5rem] right-4 w-[19rem] rounded-xl p-4" id="settings-panel">`);

code = code.replace(/(id="chat-logs-console">)/, `)}
        $1`);

fs.writeFileSync('src/App.tsx', code);
console.log("Patched App.tsx UI");
