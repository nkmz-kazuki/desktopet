const { execFile } = require('node:child_process');
const path = require('node:path');

function buildVoiceInputScript(handle, { validateOnly = false } = {}) {
  if (!Buffer.isBuffer(handle) || ![4, 8].includes(handle.length)) throw new Error('无法找到聊天窗口，请重新打开后再试。');
  const target = handle.length === 8 ? handle.readBigUInt64LE() : BigInt(handle.readUInt32LE());
  if (target <= 0n || target > 0x7fffffffffffffffn) throw new Error('无法找到聊天窗口，请重新打开后再试。');
  return `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DesktopetVoiceInput {
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT {
    public ushort wVk, wScan; public uint dwFlags, time; public UIntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT {
    public int dx, dy; public uint mouseData, dwFlags, time; public UIntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION {
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public MOUSEINPUT mi;
  }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION data; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  public static void Start(long target, bool validateOnly) {
    if (GetForegroundWindow() != new IntPtr(target)) throw new InvalidOperationException("DESKTOPET_NOT_FOREGROUND");
    foreach (int key in new int[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) {
      if ((GetAsyncKeyState(key) & 0x8000) != 0) throw new InvalidOperationException("DESKTOPET_MODIFIER_PRESSED");
    }
    if (Marshal.SizeOf(typeof(INPUT)) != (IntPtr.Size == 8 ? 40 : 28)) throw new InvalidOperationException("DESKTOPET_INPUT_LAYOUT");
    if (validateOnly) return;
    INPUT[] inputs = new INPUT[4];
    ushort[] keys = new ushort[] { 0x5B, 0x48, 0x48, 0x5B };
    for (int i = 0; i < inputs.Length; i++) {
      inputs[i].type = 1; inputs[i].data.ki.wVk = keys[i]; inputs[i].data.ki.dwFlags = i >= 2 ? 2u : 0u;
    }
    if (SendInput(4, inputs, Marshal.SizeOf(typeof(INPUT))) != 4) {
      SendInput(2, new INPUT[] { inputs[2], inputs[3] }, Marshal.SizeOf(typeof(INPUT)));
      throw new InvalidOperationException("DESKTOPET_SEND_FAILED");
    }
  }
}
'@
[DesktopetVoiceInput]::Start([long]${target}, $${validateOnly ? 'true' : 'false'})
`;
}

function startWindowsVoiceInput(handle, { platform = process.platform, execFileImpl = execFile, validateOnly = false } = {}) {
  if (platform !== 'win32') return Promise.reject(new Error('语音输入需要 Windows 10 或更新系统。'));
  let script;
  try { script = buildVoiceInputScript(handle, { validateOnly }); }
  catch (error) { return Promise.reject(error); }
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => {
    execFileImpl(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 15000, maxBuffer: 64 * 1024 }, (error, _stdout, stderr) => {
        if (!error) return resolve();
        if (String(stderr).includes('DESKTOPET_NOT_FOREGROUND')) return reject(new Error('请保持聊天窗口在前台，再点击语音输入。'));
        if (String(stderr).includes('DESKTOPET_MODIFIER_PRESSED')) return reject(new Error('请松开键盘上的组合键，再点击语音输入。'));
        reject(new Error('暂时无法打开 Windows 语音输入，请在输入框内按 Win + H，并检查麦克风和在线语音识别设置。'));
      });
  });
}

module.exports = { buildVoiceInputScript, startWindowsVoiceInput };
