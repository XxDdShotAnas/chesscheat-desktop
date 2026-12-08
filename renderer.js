const webview = document.getElementById("chessView");
const toggleBtn = document.getElementById("toggleBtn");
const useEloCheck = document.getElementById("useEloCheck");
const eloInput = document.getElementById("eloInput");
const depthInput = document.getElementById("depthInput");
const autoCheck = document.getElementById("autoCheck");
const statusEl = document.getElementById("status");

let running = false;
let lastFen = "";
let timerId = null;

const LICHESS_READER_SCRIPT = `
(() => {
  const wrap = document.querySelector(".cg-wrap");
  const board = document.querySelector("cg-board");
  if (!wrap || !board) return null;

  const rect = board.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const isFlipped = wrap.classList.contains("orientation-black");
  const sqSize = rect.width / 8;

  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));

  const pieceMap = {
    pawn: "p",
    knight: "n",
    bishop: "b",
    rook: "r",
    queen: "q",
    king: "k"
  };

  const pieces = board.querySelectorAll("piece");
  for (const el of pieces) {
    const cls = Array.from(el.classList);
    const color = cls.includes("white") ? "w" : cls.includes("black") ? "b" : null;
    const typeName = cls.find((c) => pieceMap[c]);
    if (!color || !typeName) continue;

    const pRect = el.getBoundingClientRect();
    const centerX = (pRect.left + pRect.right) / 2 - rect.left;
    const centerY = (pRect.top + pRect.bottom) / 2 - rect.top;

    let col = Math.floor(centerX / sqSize);
    let row = Math.floor(centerY / sqSize);

    if (col < 0 || col > 7 || row < 0 || row > 7) continue;

    if (isFlipped) {
      col = 7 - col;
      row = 7 - row;
    }

    const sym = pieceMap[typeName];
    grid[row][col] = color === "w" ? sym.toUpperCase() : sym;
  }

  let fenRows = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let rowStr = "";
    for (let c = 0; c < 8; c++) {
      const piece = grid[r][c];
      if (!piece) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += empty;
          empty = 0;
        }
        rowStr += piece;
      }
    }
    if (empty > 0) rowStr += empty;
    fenRows.push(rowStr);
  }

  const turn = isFlipped ? "b" : "w";
  return fenRows.join("/") + " " + turn + " - - 0 1";
})();
`;

function highlightLichessMoveScript(bestMove) {
  return `
    (() => {
      document.querySelectorAll(".cheat-move-marker").forEach((el) => el.remove());
      const wrap = document.querySelector(".cg-wrap");
      const board = document.querySelector("cg-board");
      if (!wrap || !board || !"${bestMove || ""}") return;

      const move = "${bestMove || ""}";
      if (move.length < 4) return;

      const files = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7 };
      const isFlipped = wrap.classList.contains("orientation-black");
      const rect = board.getBoundingClientRect();
      const sqSize = rect.width / 8;

      const toCenter = (sqStr) => {
        const f = files[sqStr[0]];
        const r = 8 - Number(sqStr[1]);
        if (f === undefined || Number.isNaN(r)) return null;

        const drawCol = isFlipped ? 7 - f : f;
        const drawRow = isFlipped ? 7 - r : r;

        return {
          x: (drawCol + 0.5) * sqSize,
          y: (drawRow + 0.5) * sqSize
        };
      };

      const startPt = toCenter(move.slice(0, 2));
      const endPt = toCenter(move.slice(2, 4));
      if (!startPt || !endPt) return;

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.classList.add("cheat-move-marker");
      svg.setAttribute("viewBox", \`0 0 \${rect.width} \${rect.height}\`);
      svg.style.cssText = [
        "position:absolute",
        "inset:0",
        "width:100%",
        "height:100%",
        "pointer-events:none",
        "z-index:60"
      ].join(";");

      const defs = document.createElementNS(svgNS, "defs");
      const marker = document.createElementNS(svgNS, "marker");
      marker.setAttribute("id", "cheat-arrow-head");
      marker.setAttribute("markerWidth", "4");
      marker.setAttribute("markerHeight", "4");
      marker.setAttribute("refX", "2.1");
      marker.setAttribute("refY", "2");
      marker.setAttribute("orient", "auto");

      const poly = document.createElementNS(svgNS, "polygon");
      poly.setAttribute("points", "0 0, 4 2, 0 4");
      poly.setAttribute("fill", "rgba(255, 170, 0, 0.92)");

      marker.appendChild(poly);
      defs.appendChild(marker);
      svg.appendChild(defs);

      const angle = Math.atan2(endPt.y - startPt.y, endPt.x - startPt.x);
      const shortenBy = sqSize * 0.24;
      const adjustedEndX = endPt.x - Math.cos(angle) * shortenBy;
      const adjustedEndY = endPt.y - Math.sin(angle) * shortenBy;

      const line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", startPt.x);
      line.setAttribute("y1", startPt.y);
      line.setAttribute("x2", adjustedEndX);
      line.setAttribute("y2", adjustedEndY);
      line.setAttribute("stroke", "rgba(255, 170, 0, 0.92)");
      line.setAttribute("stroke-width", String(Math.max(5, sqSize * 0.14)));
      line.setAttribute("stroke-linecap", "round");
      line.setAttribute("marker-end", "url(#cheat-arrow-head)");

      svg.appendChild(line);
      board.appendChild(svg);
    })();
  `;
}

async function tickAnalysis() {
  if (!running) return;
  try {
    const fen = await webview.executeJavaScript(LICHESS_READER_SCRIPT, true);
    if (!fen) {
      statusEl.textContent = "افتح رقعة لعب على Lichess.org...";
      return;
    }

    const boardPart = fen.split(" ")[0] || "";
    if (!boardPart.includes("K") || !boardPart.includes("k")) {
      statusEl.textContent = `بانتظار اكتمال القطع | FEN: ${boardPart}`;
      return;
    }

    if (autoCheck.checked && fen === lastFen) return;
    lastFen = fen;

    statusEl.textContent = `جاري الحساب (${boardPart})...`;
    const bestMove = await window.chessBridge.analyzePosition({
      fen,
      elo: Number(eloInput.value),
      depth: Number(depthInput.value),
      useElo: useEloCheck.checked
    });

    await webview.executeJavaScript(highlightLichessMoveScript(bestMove), true);
    statusEl.textContent = bestMove
      ? `أفضل نقلة: ${bestMove}`
      : `لا توجد نقلة متاحة (${boardPart})`;
  } catch (err) {
    statusEl.textContent = `خطأ: ${err.message}`;
  }
}

async function toggleAnalysis() {
  running = !running;
  if (running) {
    toggleBtn.textContent = "إيقاف التحليل";
    toggleBtn.classList.add("stop");
    lastFen = "";
    await tickAnalysis();
    timerId = setInterval(tickAnalysis, 600);
  } else {
    toggleBtn.textContent = "تشغيل التحليل";
    toggleBtn.classList.remove("stop");
    clearInterval(timerId);
    timerId = null;
    lastFen = "";
    await webview.executeJavaScript(highlightLichessMoveScript(null), true);
    statusEl.textContent = "تم إيقاف التحليل";
  }
}

toggleBtn.addEventListener("click", toggleAnalysis);

window.addEventListener("keydown", (event) => {
  const isF9 = event.key === "F9";
  const isCtrlShiftA =
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    event.key.toLowerCase() === "a";

  if (isF9 || isCtrlShiftA) {
    event.preventDefault();
    toggleAnalysis();
  }
});