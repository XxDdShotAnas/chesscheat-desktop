# ChessCheat Desktop (Lichess)

Standalone Electron desktop application for Lichess.org with Stockfish UCI integration, ELO/Depth controls, keyboard shortcut toggle (`F9` or `Ctrl+Shift+A`), and arrow move overlays.

## Features

- Embedded Lichess.org view inside an Electron desktop window.
- Real-time board reading from `cg-wrap` and `cg-board` to generate FEN.
- Stockfish engine support via `stockfish.exe` in the project folder or the `stockfish` npm package.
- Configurable `UCI_Elo` or `Depth` plus auto-analysis toggle.
- Arrow overlay drawn on the board from the source square to the target square.
- Quick toggle hotkey: `F9` or `Ctrl+Shift+A`.

## Setup & Run

```bash
npm install
npm start
```

## Instances / Profiles

Preset configurations are stored under `instances/`:

- `instances/bullet-fast.json`: Fast calculation for quick games.
- `instances/blitz-balanced.json`: Balanced ELO and analysis speed.
- `instances/deep-analysis.json`: Deeper search for positions and study.
