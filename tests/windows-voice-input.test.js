const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { buildVoiceInputScript, startWindowsVoiceInput } = require('../src/windows-voice-input');

const handle = Buffer.from('0100000000000000', 'hex');

test('voice launcher requires a real numeric native handle and a Windows host', async () => {
  for (const value of [null, '1; arbitrary code', Buffer.alloc(0), Buffer.alloc(8), Buffer.alloc(8, 255)]) {
    assert.throws(() => buildVoiceInputScript(value), /聊天窗口/);
  }
  await assert.rejects(startWindowsVoiceInput(handle, { platform: 'darwin' }), /Windows/);
});

test('voice launcher passes only a fixed encoded script to a hidden process and reports foreground failures', async () => {
  let command;
  await startWindowsVoiceInput(handle, { platform: 'win32', validateOnly: true, execFileImpl: (file, args, options, callback) => {
    command = { file, args, options };
    callback(null, '', '');
  } });
  assert.ok(command.file.endsWith('powershell.exe'));
  assert.equal(command.options.windowsHide, true);
  assert.ok(!command.options.shell);
  const script = Buffer.from(command.args.at(-1), 'base64').toString('utf16le');
  assert.ok(script.indexOf('GetForegroundWindow() !=') < script.indexOf('SendInput(4,'));
  assert.ok(script.includes('if (validateOnly) return;'));
  assert.ok(script.includes('::Start([long]1, $true)'));
  await assert.rejects(startWindowsVoiceInput(handle, { platform: 'win32', execFileImpl: (_file, _args, _options, callback) => {
    callback(new Error('failed'), '', 'DESKTOPET_NOT_FOREGROUND');
  } }), /保持聊天窗口在前台/);
});

test('native input declarations compile with the Windows ABI and validate-only never injects keys', { skip: process.platform !== 'win32' }, async () => {
  const script = buildVoiceInputScript(handle, { validateOnly: true }).split('[DesktopetVoiceInput]::Start')[0]
    + '$foreground = [DesktopetVoiceInput]::GetForegroundWindow().ToInt64(); [DesktopetVoiceInput]::Start($foreground, $true); [System.Runtime.InteropServices.Marshal]::SizeOf([type]"DesktopetVoiceInput+INPUT")';
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { windowsHide: true, timeout: 15000 }, (error, stdout) => error ? reject(error) : resolve(stdout.trim())));
  assert.equal(Number(output), process.arch === 'x64' ? 40 : 28);
  await assert.rejects(startWindowsVoiceInput(handle, { validateOnly: true }), /保持聊天窗口在前台/);
});
