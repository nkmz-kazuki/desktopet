const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const project = path.resolve(__dirname, '..');

function region(window) {
  const buffer = window.getNativeWindowHandle();
  const handle = buffer.length === 8 ? buffer.readBigUInt64LE() : BigInt(buffer.readUInt32LE());
  const script = `$ProgressPreference='SilentlyContinue'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Probe {
 [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int a,int b,int c,int d);
 [DllImport("user32.dll")] public static extern int GetWindowRgn(IntPtr h,IntPtr r);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr r);
}
'@
$r=[Probe]::CreateRectRgn(0,0,0,0)
try { $kind=[Probe]::GetWindowRgn([IntPtr][long]${handle},$r); [pscustomobject]@{regionType=$kind; foreground=([Probe]::GetForegroundWindow().ToInt64() -eq [long]${handle})} | ConvertTo-Json -Compress } finally { [void][Probe]::DeleteObject($r) }`;
  return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, encoding: 'utf8', timeout: 10000 }));
}

async function worker() {
  const { app, BrowserWindow, screen, session } = require('electron');
  app.setPath('userData', process.env.DESKTOPET_OCCLUSION_PROFILE);
  await app.whenReady();
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*'] }, (_, callback) => callback({ cancel: true }));
  const area = screen.getPrimaryDisplay().workArea;
  const windows = [];
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const make = options => { const w = new BrowserWindow({ ...options, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); windows.push(w); return w; };
  try {
    const underlying = make({ x: area.x + 50, y: area.y + 50, width: 320, height: 240, title: 'Desktopet isolated animation check' });
    await underlying.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><body style="background:#eef1f6;font:18px sans-serif"><p>Animation verification</p><b id="counter"></b><script>window.framesSeen=0; window.states=[]; document.addEventListener('visibilitychange',()=>states.push(document.visibilityState)); function tick(){framesSeen++;document.querySelector('#counter').textContent=framesSeen;requestAnimationFrame(tick)}requestAnimationFrame(tick)</script>`));
    underlying.show(); underlying.focus(); await delay(1200);
    const sample = async name => {
      const before = await underlying.webContents.executeJavaScript('({frames:framesSeen,visibility:document.visibilityState})');
      await delay(1000);
      const after = await underlying.webContents.executeJavaScript('({frames:framesSeen,visibility:document.visibilityState,states:[...states]})');
      return { name, delta: after.frames - before.frames, before, after };
    };
    const results = [await sample('baseline')];
    const overlay = make({ ...area, transparent: true, frame: false, resizable: false, hasShadow: false, skipTaskbar: true, backgroundColor: '#00000000' });
    await overlay.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="margin:0;background:transparent"><div style="position:fixed;right:20px;bottom:20px;background:#e4e7f4;padding:20px">Desktopet overlay check</div>'));
    overlay.setAlwaysOnTop(true, 'pop-up-menu'); overlay.show(); overlay.focus(); overlay.setIgnoreMouseEvents(false);
    await delay(1600);
    results.push({ ...await sample('rectangular-overlay'), native: region(overlay), bounds: overlay.getBounds() });
    require('../src/window-layer').applyTransparentWindowRegion(overlay);
    await delay(1600);
    results.push({ ...await sample('shaped-overlay'), native: region(overlay), bounds: overlay.getBounds() });
    const output = { results, reproduced: results[1].delta < 5, shapeApplied: results[2].native.regionType === 3, animationAfterShape: results[2].delta > 20 };
    const outputDirectory = path.join(project, 'dist', 'window-occlusion-check');
    fs.mkdirSync(outputDirectory, { recursive: true });
    fs.writeFileSync(path.join(outputDirectory, 'results.json'), JSON.stringify(output, null, 2));
    console.log(JSON.stringify(output));
    assert.ok(results[0].delta > 20, 'The animation must run before testing occlusion.');
    assert.ok(output.shapeApplied, 'The native window region must be nonrectangular.');
    assert.ok(output.animationAfterShape && results[2].after.visibility === 'visible', 'Visible background animation must continue under the transparent companion.');
    assert.deepEqual(results[2].bounds, results[1].bounds, 'The fix must preserve the stable work-area frame.');
  } finally { windows.forEach(w => { if (!w.isDestroyed()) w.destroy(); }); app.quit(); }
}

if (process.versions.electron) worker().catch(error => { console.error(error); require('electron').app.exit(1); });
else {
  if (process.platform !== 'win32') throw new Error('Native occlusion validation requires Windows.');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'desktopet-occlusion-probe-'));
  try {
    const env = { ...process.env, DESKTOPET_OCCLUSION_PROFILE: temporary }; delete env.ELECTRON_RUN_AS_NODE;
    const child = spawnSync(require('electron'), [__filename], { cwd: project, env, stdio: 'inherit', windowsHide: true, timeout: 45000 });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  } finally {
    const resolved = path.resolve(temporary);
    if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('desktopet-occlusion-probe-')) throw new Error('Unsafe temporary profile path');
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
