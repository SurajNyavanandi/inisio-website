/**
 * Inisio Capital Advisory - Concurrent Development Runner
 * Starts Backend API and Frontend Vite App together using resolved .env/config ports.
 * Usage:
 *   node scripts/dev.js       (from repo root)
 *   npm run dev               (from repo root)
 */

'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const backendDir = fs.existsSync(path.join(root, 'server'))
  ? path.join(root, 'server')
  : path.join(root, 'Backend');
const frontendDir = fs.existsSync(path.join(root, 'client'))
  ? path.join(root, 'client')
  : path.join(root, 'Frontend');

const isWin = process.platform === 'win32';

const C = {
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
  bold: '\x1b[1m',
  reset: '\x1b[0m',
};

function stripAnsi(str) {
  return String(str || '').replace(/\x1b\[[0-9;]*m/g, '');
}

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;

  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function parsePortNumber(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : fallback;
}

function resolveViteConfiguredPort() {
  const viteConfigPath = path.join(frontendDir, 'vite.config.ts');
  if (!fs.existsSync(viteConfigPath)) return 5173;
  try {
    const src = fs.readFileSync(viteConfigPath, 'utf8');
    const match = src.match(/server\s*:\s*\{[\s\S]*?port\s*:\s*(\d{2,5})/);
    if (match) return parsePortNumber(match[1], 5173);
  } catch {}
  return 5173;
}

const rootEnv = parseEnvFile(path.join(root, '.env'));
const serverEnv = parseEnvFile(path.join(backendDir, '.env'));
const clientEnv = parseEnvFile(path.join(frontendDir, '.env'));

const backendPort = parsePortNumber(
  process.env.PORT || process.env.APP_PORT || serverEnv.PORT || serverEnv.APP_PORT || rootEnv.PORT,
  5000
);

const frontendPort = parsePortNumber(
  process.env.VITE_PORT || clientEnv.VITE_PORT || rootEnv.VITE_PORT,
  resolveViteConfiguredPort()
);

const PINO_LEVELS = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL',
};

function formatServerLogLine(line) {
  const clean = stripAnsi(line).trim();
  if (!clean.startsWith('{') || !clean.endsWith('}')) return line;

  try {
    const parsed = JSON.parse(clean);
    if (typeof parsed !== 'object' || parsed === null) return line;
    const levelLabel = PINO_LEVELS[parsed.level] || String(parsed.level || 'INFO').toUpperCase();
    const msg = parsed.msg || parsed.message || '';
    const status = parsed.res?.statusCode ? ` ${parsed.res.statusCode}` : '';
    const methodUrl =
      parsed.req?.method && parsed.req?.url ? ` ${parsed.req.method} ${parsed.req.url}` : '';
    const duration =
      typeof parsed.responseTime === 'number' ? ` (${Math.round(parsed.responseTime)}ms)` : '';
    const text = [levelLabel, msg + methodUrl + status + duration].filter(Boolean).join(' ');
    return text || line;
  } catch {
    return line;
  }
}

function attachLineStream(stream, onLine) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const cleaned = rawLine.replace(/\r/g, '');
      if (cleaned.trim().length > 0) {
        onLine(cleaned);
      }
    }
  });
  stream.on('end', () => {
    const cleaned = buffer.replace(/\r/g, '').trim();
    if (cleaned.length > 0) {
      onLine(cleaned);
    }
  });
}

function startProcess(label, cmd, args, cwd, color, extraEnv, onFormattedLine) {
  const c = C[color] || C.reset;

  const proc = spawn(cmd, args, {
    cwd,
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: false,
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
  });

  const handleLine = (line, isErr = false) => {
    const formatted = label.trim() === 'Server' ? formatServerLogLine(line) : line;
    const printer = isErr ? console.error : console.log;
    printer(`${c}[${label}]${C.reset} ${formatted}`);
    if (onFormattedLine) onFormattedLine(stripAnsi(formatted));
  };

  attachLineStream(proc.stdout, (line) => handleLine(line, false));
  attachLineStream(proc.stderr, (line) => handleLine(line, true));

  proc.on('exit', (code) => {
    console.log(`${c}[${label}]${C.reset} process exited (${code})`);
  });

  proc.on('error', (err) => {
    console.error(`${C.red}[${label} Error]${C.reset} ${err.message}`);
  });

  return proc;
}

function killPorts(ports, cb) {
  const uniquePorts = [...new Set(ports.map((p) => parsePortNumber(p, 5000)))];
  if (uniquePorts.length === 0) return cb();

  if (!isWin) {
    const cmds = uniquePorts.map((p) => `fuser -k ${p}/tcp || lsof -ti :${p} | xargs -r kill -9`).join('; ');
    const killer = spawn('sh', ['-c', cmds], { stdio: 'ignore', shell: false });
    killer.on('exit', () => cb());
    killer.on('error', () => cb());
    return;
  }

  const psPorts = uniquePorts.join(',');
  const killer = spawn(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `foreach ($p in @(${psPorts})) { $ids = (Get-NetTCPConnection -LocalPort $p -ErrorAction SilentlyContinue).OwningProcess | Sort-Object -Unique; foreach ($id in $ids) { if ($id -and $id -ne 0) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } } }`,
    ],
    { stdio: 'ignore', shell: false, windowsHide: true }
  );
  killer.on('exit', () => cb());
  killer.on('error', () => cb());
}

function resolveServerRunner() {
  const localNodemon = path.join(backendDir, 'node_modules', 'nodemon', 'bin', 'nodemon.js');
  const rootNodemon = path.join(root, 'node_modules', 'nodemon', 'bin', 'nodemon.js');
  const nodemonBin = fs.existsSync(localNodemon)
    ? localNodemon
    : fs.existsSync(rootNodemon)
    ? rootNodemon
    : null;

  if (nodemonBin) {
    return {
      cmd: process.execPath,
      args: [nodemonBin, '--watch', 'src', '--ext', 'js,json', 'src/server.js'],
    };
  }
  return { cmd: process.execPath, args: ['src/server.js'] };
}

function resolveClientRunner() {
  const localViteBin = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const rootViteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (fs.existsSync(localViteBin)) return { cmd: process.execPath, args: [localViteBin] };
  if (fs.existsSync(rootViteBin)) return { cmd: process.execPath, args: [rootViteBin] };
  if (isWin) return { cmd: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', 'npm run dev'] };
  return { cmd: 'npm', args: ['run', 'dev'] };
}

console.log(`${C.bold}${C.blue}====================================================${C.reset}`);
console.log(`${C.bold}${C.blue}Inisio Capital Advisory - Concurrent Dev Runner${C.reset}`);
console.log(`${C.bold}${C.blue}====================================================${C.reset}`);
console.log(`  ${C.gray}Starting Backend & Frontend... waiting for actual bound ports.${C.reset}\n`);

let liveBackendUrl = null;
let liveFrontendUrl = null;
let printedReadySummary = false;

function maybePrintLiveUrls() {
  if (printedReadySummary || !liveBackendUrl || !liveFrontendUrl) return;
  printedReadySummary = true;
  console.log(`\n${C.bold}${C.green}[Ready]${C.reset} Live development servers:`);
  console.log(`  ${C.green}*${C.reset} Backend API  : ${liveBackendUrl}`);
  console.log(`  ${C.cyan}*${C.reset} Frontend App : ${liveFrontendUrl}\n`);
}

killPorts([backendPort, frontendPort], () => {
  const serverRunner = resolveServerRunner();
  const backend = startProcess(
    'Server',
    serverRunner.cmd,
    serverRunner.args,
    backendDir,
    'green',
    {
      PORT: String(backendPort),
      DISABLE_EMBEDDED_VITE: 'true',
      DOTENV_CONFIG_QUIET: 'true',
    },
    (plainLine) => {
      const match = plainLine.match(/running on port\s+(\d{2,5})/i);
      if (match && !liveBackendUrl) {
        liveBackendUrl = `http://localhost:${match[1]}`;
        console.log(`${C.green}[Server Ready]${C.reset} Actual Backend URL  : ${liveBackendUrl}`);
        maybePrintLiveUrls();
      }
    }
  );

  const clientRunner = resolveClientRunner();
  const frontend = startProcess(
    'Client',
    clientRunner.cmd,
    clientRunner.args,
    frontendDir,
    'cyan',
    {
      VITE_PORT: String(frontendPort),
      PORT: String(frontendPort),
      VITE_BACKEND_URL: clientEnv.VITE_BACKEND_URL || `http://127.0.0.1:${backendPort}`,
    },
    (plainLine) => {
      const match = plainLine.match(/Local:\s+(https?:\/\/[^\s]+)/i);
      if (match && !liveFrontendUrl) {
        liveFrontendUrl = match[1].replace(/\/$/, '');
        console.log(`${C.cyan}[Client Ready]${C.reset} Actual Frontend URL : ${liveFrontendUrl}`);
        maybePrintLiveUrls();
      }
    }
  );

  let isShuttingDown = false;
  function shutdown() {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n${C.yellow}Shutting down Inisio dev servers...${C.reset}`);
    try {
      backend.kill('SIGTERM');
    } catch {}
    try {
      frontend.kill('SIGTERM');
    } catch {}

    setTimeout(() => {
      try {
        backend.kill('SIGKILL');
      } catch {}
      try {
        frontend.kill('SIGKILL');
      } catch {}
      process.exit(0);
    }, 1200);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
});
