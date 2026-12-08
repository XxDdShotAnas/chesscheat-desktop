const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

let mainWindow = null;
let engineProcess = null;
let pendingResolve = null;
let buffer = "";
let isEngineReady = false;
let readyCallbacks = [];

function getStockfishPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "stockfish.exe"),
    path.join(app.getAppPath(), "stockfish.exe"),
    path.join(process.cwd(), "stockfish.exe")
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return require.resolve("stockfish");
}

function waitForReady() {
  return new Promise((resolve) => {
    if (isEngineReady && engineProcess) {
      resolve();
      return;
    }
    readyCallbacks.push(resolve);
    if (engineProcess) {
      engineProcess.stdin.write("isready\n");
    }
  });
}

function startEngine() {
  if (engineProcess) return;
  isEngineReady = false;
  const sfPath = getStockfishPath();

  if (sfPath.endsWith(".js")) {
    engineProcess = spawn(process.execPath, [sfPath], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "pipe"]
    });
  } else {
    engineProcess = spawn(sfPath, [], {
      stdio: ["pipe", "pipe", "pipe"]
    });
  }

  engineProcess.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === "uciok") {
        engineProcess.stdin.write("isready\n");
      } else if (trimmed === "readyok") {
        isEngineReady = true;
        const cbs = readyCallbacks.splice(0, readyCallbacks.length);
        cbs.forEach((cb) => cb());
      } else if (trimmed.startsWith("bestmove") && pendingResolve) {
        const parts = trimmed.split(/\s+/);
        const rawMove = parts[1];
        const bestMove = rawMove && rawMove !== "(none)" ? rawMove : null;
        const resolve = pendingResolve;
        pendingResolve = null;
        resolve(bestMove);
      }
    }
  });

  engineProcess.on("exit", () => {
    engineProcess = null;
    isEngineReady = false;
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve(null);
    }
  });

  engineProcess.stdin.write("uci\n");
}

async function analyzeFen({ fen, elo = 1500, depth = 12, useElo = true }) {
  startEngine();
  await waitForReady();

  return new Promise((resolve, reject) => {
    try {
      if (pendingResolve) {
        pendingResolve(null);
        pendingResolve = null;
      }
      pendingResolve = resolve;

      const safeElo = Math.max(1320, Math.min(3190, Number(elo) || 1500));
      const safeDepth = Math.max(1, Math.min(30, Number(depth) || 12));

      if (useElo) {
        engineProcess.stdin.write("setoption name UCI_LimitStrength value true\n");
        engineProcess.stdin.write(`setoption name UCI_Elo value ${safeElo}\n`);
        engineProcess.stdin.write(`position fen ${fen}\n`);
        engineProcess.stdin.write("go movetime 150\n");
      } else {
        engineProcess.stdin.write("setoption name UCI_LimitStrength value false\n");
        engineProcess.stdin.write(`position fen ${fen}\n`);
        engineProcess.stdin.write(`go depth ${safeDepth}\n`);
      }
    } catch (err) {
      pendingResolve = null;
      reject(err);
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile("index.html");
}

ipcMain.handle("analyze-position", async (_event, payload) => {
  return await analyzeFen(payload);
});

app.whenReady().then(() => {
  startEngine();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (engineProcess) {
    try {
      engineProcess.stdin.write("quit\n");
      engineProcess.kill();
    } catch (_) {}
  }
  if (process.platform !== "darwin") app.quit();
});
