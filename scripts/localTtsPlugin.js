import { spawn } from 'node:child_process';

const MAX_CACHE_ENTRIES = 100;

/**
 * Persistent PowerShell script hosting Windows' official documented WinRT
 * Windows.Media.SpeechSynthesis.SpeechSynthesizer (accessing OneCore Indian voices
 * like "Microsoft Ravi" (en-IN) & "Microsoft Heera" (en-IN) with full SSML pitch/rate!).
 */
const PS_WORKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]

Function AwaitOp($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$allVoices = @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices)
$voiceInfo = @($allVoices | ForEach-Object {
  @{ name = $_.DisplayName; lang = $_.Language; gender = "$($_.Gender)" }
})
Write-Output (@{ ready = $true; voices = $voiceInfo } | ConvertTo-Json -Compress -Depth 4)

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  try {
    $req = $line | ConvertFrom-Json
    $targetName = [string]$req.voice
    $chosen = $allVoices | Where-Object { $_.DisplayName -eq $targetName } | Select-Object -First 1
    if ($null -eq $chosen) {
      $chosen = $allVoices | Where-Object { $_.DisplayName -like "*$targetName*" } | Select-Object -First 1
    }
    if ($null -eq $chosen) {
      $chosen = $allVoices | Where-Object { $_.Language -like "en-IN*" } | Select-Object -First 1
    }
    if ($null -eq $chosen) {
      $chosen = $allVoices[0]
    }
    $synth.Voice = $chosen

    $pitchPct = [int]$req.pitchPct
    if ($pitchPct -lt -45) { $pitchPct = -45 }
    if ($pitchPct -gt 45) { $pitchPct = 45 }
    $pitchStr = if ($pitchPct -ge 0) { "+$pitchPct%" } else { "$pitchPct%" }

    $rateVal = [double]$req.rate
    if ($rateVal -lt 0.65) { $rateVal = 0.65 }
    if ($rateVal -gt 1.65) { $rateVal = 1.65 }
    $rateStr = $rateVal.ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)

    $xmlLang = [string]$chosen.Language
    if ([string]::IsNullOrWhiteSpace($xmlLang)) { $xmlLang = "en-IN" }

    $rawText = [string]$req.text
    $escaped = [System.Security.SecurityElement]::Escape($rawText)
    # Add crisp broadcast pause beats after exclamations and dashes
    $escaped = $escaped -replace '!\\s+', '!<break time="115ms"/> '
    $escaped = $escaped -replace '—', '<break time="95ms"/>'

    $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$xmlLang'><prosody pitch='$pitchStr' rate='$rateStr'>$escaped</prosody></speak>"

    $stream = AwaitOp ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $size = [uint32]$stream.Size
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    [void](AwaitOp ($reader.LoadAsync($size)) ([uint32]))
    $bytes = New-Object byte[] $size
    $reader.ReadBytes($bytes)
    $reader.Dispose()
    $stream.Dispose()

    $b64 = [Convert]::ToBase64String($bytes)
    Write-Output (@{
      id = $req.id
      ok = $true
      voice = $chosen.DisplayName
      lang = $chosen.Language
      wavBase64 = $b64
    } | ConvertTo-Json -Compress)
  } catch {
    Write-Output (@{
      id = if ($req) { $req.id } else { 0 }
      ok = $false
      error = "$($_.Exception.Message)"
    } | ConvertTo-Json -Compress)
  }
}
`;

class LocalWinRtTtsWorker {
  constructor() {
    this.proc = null;
    this.readyPromise = null;
    this.voices = [];
    this.nextId = 1;
    this.pending = new Map();
    this.stdoutBuf = '';
    this.cache = new Map();
    this.isAvailable = process.platform === 'win32';
  }

  async ensureStarted() {
    if (!this.isAvailable) {
      return { available: false, voices: [] };
    }
    if (this.proc && this.voices.length > 0) {
      return { available: true, voices: this.voices };
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise((resolve) => {
      try {
        const encoded = Buffer.from(PS_WORKER_SCRIPT, 'utf16le').toString('base64');
        const proc = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
          { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
        );
        this.proc = proc;

        const startupTimeout = setTimeout(() => {
          resolve({ available: this.voices.length > 0, voices: this.voices });
        }, 6000);

        proc.stdout.on('data', (chunk) => {
          this.stdoutBuf += chunk.toString('utf8');
          let nl = this.stdoutBuf.indexOf('\n');
          while (nl !== -1) {
            const line = this.stdoutBuf.slice(0, nl).trim();
            this.stdoutBuf = this.stdoutBuf.slice(nl + 1);
            if (line.startsWith('{')) {
              try {
                const msg = JSON.parse(line);
                if (msg.ready) {
                  clearTimeout(startupTimeout);
                  this.voices = Array.isArray(msg.voices) ? msg.voices : [];
                  resolve({ available: this.voices.length > 0, voices: this.voices });
                } else if (msg.id && this.pending.has(msg.id)) {
                  const entry = this.pending.get(msg.id);
                  this.pending.delete(msg.id);
                  clearTimeout(entry.timer);
                  if (msg.ok && msg.wavBase64) {
                    entry.resolve({
                      wav: Buffer.from(msg.wavBase64, 'base64'),
                      voice: msg.voice,
                      lang: msg.lang,
                    });
                  } else {
                    entry.reject(new Error(msg.error || 'WinRT TTS failed'));
                  }
                }
              } catch {
                // Ignore non-JSON log lines
              }
            }
            nl = this.stdoutBuf.indexOf('\n');
          }
        });

        proc.on('exit', () => {
          this.proc = null;
          this.readyPromise = null;
          for (const [, entry] of this.pending) {
            clearTimeout(entry.timer);
            entry.reject(new Error('Local TTS worker exited'));
          }
          this.pending.clear();
        });

        proc.on('error', () => {
          clearTimeout(startupTimeout);
          this.isAvailable = false;
          this.proc = null;
          this.readyPromise = null;
          resolve({ available: false, voices: [] });
        });
      } catch {
        this.isAvailable = false;
        resolve({ available: false, voices: [] });
      }
    });

    return this.readyPromise;
  }

  async synthesize({ text, voice = 'Microsoft Ravi', pitchPct = 0, rate = 1.0 }) {
    const cleanText = String(text || '').trim().slice(0, 380);
    if (!cleanText) {
      throw new Error('Empty text');
    }

    const cacheKey = `${voice}|${pitchPct}|${Number(rate).toFixed(2)}|${cleanText}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    const status = await this.ensureStarted();
    if (!status.available || !this.proc) {
      throw new Error('Local WinRT TTS unavailable');
    }

    const id = this.nextId++;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('TTS synthesis timed out'));
      }, 5000);
      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({
        id,
        text: cleanText,
        voice: String(voice || 'Microsoft Ravi'),
        pitchPct: Math.round(Number(pitchPct) || 0),
        rate: Number(rate) || 1.0,
      });
      this.proc.stdin.write(`${payload}\n`);
    });

    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(cacheKey, result);
    return result;
  }

  dispose() {
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // Ignore shutdown errors
      }
      this.proc = null;
    }
  }
}

function attachTtsRoutes(middlewares, worker) {
  middlewares.use('/api/tts/status', async (req, res) => {
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end();
      return;
    }
    const status = await worker.ensureStarted();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(status));
  });

  middlewares.use('/api/tts', (req, res, next) => {
    if (req.url && req.url !== '/' && req.url !== '') {
      next();
      return;
    }
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end();
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString('utf8');
      if (body.length > 8192) {
        req.destroy();
      }
    });

    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const out = await worker.synthesize(parsed);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-TTS-Voice', out.voice || '');
        res.setHeader('X-TTS-Lang', out.lang || '');
        res.end(out.wav);
      } catch (err) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: false, error: err?.message || 'TTS error' }));
      }
    });
  });
}

export function localIndianTtsPlugin() {
  const worker = new LocalWinRtTtsWorker();

  const cleanup = () => worker.dispose();
  process.once('exit', cleanup);
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  return {
    name: 'local-indian-tts-plugin',
    configureServer(server) {
      attachTtsRoutes(server.middlewares, worker);
      // Warm up WinRT worker asynchronously so first commentary call is instant!
      worker.ensureStarted().catch(() => {});
      server.httpServer?.once('close', cleanup);
    },
    configurePreviewServer(server) {
      attachTtsRoutes(server.middlewares, worker);
      // Warm up WinRT worker in production preview mode too for instant ball-1 commentary!
      worker.ensureStarted().catch(() => {});
      server.httpServer?.once('close', cleanup);
    },
  };
}
