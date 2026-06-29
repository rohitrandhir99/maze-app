import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  StatusBar,
  Animated,
  Vibration,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// ─── Maze Config ─────────────────────────────────────────────────────────────
const COLS = 11;
const ROWS = 11;
// Reserve space: header ~80, controls ~220, newBtn ~52, safeArea ~80
const AVAILABLE_HEIGHT = SCREEN_HEIGHT - 80 - 220 - 52 - 80;
const CELL_BY_WIDTH = Math.floor((SCREEN_WIDTH - 48) / COLS);
const CELL_BY_HEIGHT = Math.floor(AVAILABLE_HEIGHT / ROWS);
const CELL = Math.min(CELL_BY_WIDTH, CELL_BY_HEIGHT);

// ─── Types ────────────────────────────────────────────────────────────────────
interface Cell {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  visited: boolean;
}

type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";
type Pos = { r: number; c: number };

// ─── Maze Generator (recursive backtracker) ──────────────────────────────────
function generateMaze(rows: number, cols: number): Cell[][] {
  const grid: Cell[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({
      top: true,
      right: true,
      bottom: true,
      left: true,
      visited: false,
    })),
  );

  const stack: Pos[] = [];
  const start: Pos = { r: 0, c: 0 };
  grid[start.r][start.c].visited = true;
  stack.push(start);

  const neighbors = (r: number, c: number): { pos: Pos; dir: string }[] => {
    const dirs = [
      { pos: { r: r - 1, c }, dir: "top" },
      { pos: { r: r + 1, c }, dir: "bottom" },
      { pos: { r, c: c - 1 }, dir: "left" },
      { pos: { r, c: c + 1 }, dir: "right" },
    ];
    return dirs.filter(
      ({ pos }) =>
        pos.r >= 0 &&
        pos.r < rows &&
        pos.c >= 0 &&
        pos.c < cols &&
        !grid[pos.r][pos.c].visited,
    );
  };

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const ns = neighbors(cur.r, cur.c);
    if (ns.length === 0) {
      stack.pop();
    } else {
      const { pos: next, dir } = ns[Math.floor(Math.random() * ns.length)];
      grid[cur.r][cur.c][dir as keyof Cell] = false as never;
      const opposite = {
        top: "bottom",
        bottom: "top",
        left: "right",
        right: "left",
      } as const;
      grid[next.r][next.c][
        opposite[dir as keyof typeof opposite] as keyof Cell
      ] = false as never;
      grid[next.r][next.c].visited = true;
      stack.push(next);
    }
  }
  return grid;
}

// ─── Colors ───────────────────────────────────────────────────────────────────
const C = {
  bg: "#F7F7F5",
  surface: "#FFFFFF",
  wall: "#0F0F1A",
  player: "#5B5FEF",
  playerGlow: "#5B5FEF30",
  exit: "#22C55E",
  exitGlow: "#22C55E25",
  trail: "#5B5FEF18",
  btn: "#1A1A2E",
  btnText: "#FFFFFF",
  btnShadow: "#1A1A2E30",
  accent: "#5B5FEF",
  muted: "#9CA3AF",
  border: "#E5E5E0",
  win: "#22C55E",
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function MazeGame() {
  const [maze, setMaze] = useState<Cell[][]>(() => generateMaze(ROWS, COLS));
  const [player, setPlayer] = useState<Pos>({ r: 0, c: 0 });
  const [trail, setTrail] = useState<Set<string>>(new Set(["0,0"]));
  const [moves, setMoves] = useState(0);
  const [won, setWon] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);

  const playerScale = useRef(new Animated.Value(1)).current;
  const winScale = useRef(new Animated.Value(0)).current;
  const winOpacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (running && !won) {
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [running, won]);

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const pulsePlayer = () => {
    Animated.sequence([
      Animated.timing(playerScale, {
        toValue: 0.8,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.spring(playerScale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 200,
        friction: 5,
      }),
    ]).start();
  };

  const showWin = () => {
    Animated.parallel([
      Animated.spring(winScale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 60,
        friction: 7,
      }),
      Animated.timing(winOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const move = useCallback(
    (dir: Direction) => {
      if (won) return;
      setPlayer((prev) => {
        const { r, c } = prev;
        const cell = maze[r][c];
        let nr = r,
          nc = c;
        if (dir === "UP" && !cell.top) nr = r - 1;
        else if (dir === "DOWN" && !cell.bottom) nr = r + 1;
        else if (dir === "LEFT" && !cell.left) nc = c - 1;
        else if (dir === "RIGHT" && !cell.right) nc = c + 1;

        if (nr === r && nc === c) {
          if (Platform.OS !== "web") Vibration.vibrate(30);
          return prev;
        }

        pulsePlayer();
        setMoves((m) => m + 1);
        setTrail((t) => new Set([...t, `${nr},${nc}`]));

        if (nr === ROWS - 1 && nc === COLS - 1) {
          setWon(true);
          setRunning(false);
          setTimeout(showWin, 100);
          if (Platform.OS !== "web") Vibration.vibrate([0, 50, 50, 100]);
        }

        return { r: nr, c: nc };
      });
    },
    [maze, won],
  );

  const restart = () => {
    const newMaze = generateMaze(ROWS, COLS);
    setMaze(newMaze);
    setPlayer({ r: 0, c: 0 });
    setTrail(new Set(["0,0"]));
    setMoves(0);
    setElapsed(0);
    setWon(false);
    setRunning(true);
    winScale.setValue(0);
    winOpacity.setValue(0);
  };

  const mazeWidth = COLS * CELL;
  const mazeHeight = ROWS * CELL;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.logo}>MAZE</Text>
        <View style={styles.stats}>
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>MOVES</Text>
            <Text style={styles.statValue}>{moves}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statChip}>
            <Text style={styles.statLabel}>TIME</Text>
            <Text style={styles.statValue}>{formatTime(elapsed)}</Text>
          </View>
        </View>
      </View>

      {/* Maze */}
      <View style={styles.mazeWrapper}>
        <View
          style={[
            styles.mazeSurface,
            { width: mazeWidth + 4, height: mazeHeight + 4 },
          ]}
        >
          <View
            style={{
              width: mazeWidth,
              height: mazeHeight,
              position: "relative",
            }}
          >
            {/* Trail cells */}
            {Array.from(trail).map((key) => {
              const [tr, tc] = key.split(",").map(Number);
              return (
                <View
                  key={`trail-${key}`}
                  style={[
                    styles.trailCell,
                    {
                      position: "absolute",
                      left: tc * CELL,
                      top: tr * CELL,
                      width: CELL,
                      height: CELL,
                    },
                  ]}
                />
              );
            })}

            {/* Exit marker */}
            <View
              style={[
                styles.exitCell,
                {
                  position: "absolute",
                  left: (COLS - 1) * CELL,
                  top: (ROWS - 1) * CELL,
                  width: CELL,
                  height: CELL,
                },
              ]}
            >
              <Text style={styles.exitIcon}>⬛</Text>
            </View>

            {/* Walls */}
            {maze.map((row, r) =>
              row.map((cell, c) => {
                const x = c * CELL;
                const y = r * CELL;
                return (
                  <React.Fragment key={`${r}-${c}`}>
                    {cell.top && (
                      <View
                        style={[
                          styles.wallH,
                          {
                            position: "absolute",
                            left: x,
                            top: y,
                            width: CELL + 1,
                          },
                        ]}
                      />
                    )}
                    {cell.left && (
                      <View
                        style={[
                          styles.wallV,
                          {
                            position: "absolute",
                            left: x,
                            top: y,
                            height: CELL + 1,
                          },
                        ]}
                      />
                    )}
                    {r === ROWS - 1 && cell.bottom && (
                      <View
                        style={[
                          styles.wallH,
                          {
                            position: "absolute",
                            left: x,
                            top: y + CELL,
                            width: CELL + 1,
                          },
                        ]}
                      />
                    )}
                    {c === COLS - 1 && cell.right && (
                      <View
                        style={[
                          styles.wallV,
                          {
                            position: "absolute",
                            left: x + CELL,
                            top: y,
                            height: CELL + 1,
                          },
                        ]}
                      />
                    )}
                  </React.Fragment>
                );
              }),
            )}

            {/* Player */}
            <Animated.View
              style={[
                styles.player,
                {
                  position: "absolute",
                  left: player.c * CELL + CELL / 2 - CELL * 0.28,
                  top: player.r * CELL + CELL / 2 - CELL * 0.28,
                  width: CELL * 0.56,
                  height: CELL * 0.56,
                  borderRadius: CELL * 0.28,
                  transform: [{ scale: playerScale }],
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Controls */}
      <View style={styles.controls}>
        <View style={styles.row}>
          <DPadBtn label="▲" onPress={() => move("UP")} />
        </View>
        <View style={styles.row}>
          <DPadBtn label="◀" onPress={() => move("LEFT")} />
          <View style={styles.dpadCenter} />
          <DPadBtn label="▶" onPress={() => move("RIGHT")} />
        </View>
        <View style={styles.row}>
          <DPadBtn label="▼" onPress={() => move("DOWN")} />
        </View>
      </View>

      {/* New Game */}
      <TouchableOpacity
        style={styles.newBtn}
        onPress={restart}
        activeOpacity={0.8}
      >
        <Text style={styles.newBtnText}>NEW MAZE</Text>
      </TouchableOpacity>

      {/* Win Overlay */}
      {won && (
        <Animated.View style={[styles.winOverlay, { opacity: winOpacity }]}>
          <Animated.View
            style={[styles.winCard, { transform: [{ scale: winScale }] }]}
          >
            <Text style={styles.winEmoji}>🏆</Text>
            <Text style={styles.winTitle}>Solved!</Text>
            <View style={styles.winStats}>
              <View style={styles.winStat}>
                <Text style={styles.winStatVal} numberOfLines={1}>
                  {moves}
                </Text>
                <Text style={styles.winStatLabel}>Moves</Text>
              </View>
              <View style={styles.winStatDivider} />
              <View style={styles.winStat}>
                <Text style={styles.winStatVal} numberOfLines={1}>
                  {formatTime(elapsed)}
                </Text>
                <Text style={styles.winStatLabel}>Time</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.winBtn}
              onPress={restart}
              activeOpacity={0.85}
            >
              <Text style={styles.winBtnText}>PLAY AGAIN</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

// ─── D-Pad Button ─────────────────────────────────────────────────────────────
function DPadBtn({ label, onPress }: { label: string; onPress: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;

  const press = () => {
    Animated.sequence([
      Animated.timing(scale, {
        toValue: 0.88,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        useNativeDriver: true,
        tension: 300,
        friction: 8,
      }),
    ]).start();
    onPress();
  };

  return (
    <TouchableOpacity onPress={press} activeOpacity={1}>
      <Animated.View style={[styles.dpadBtn, { transform: [{ scale }] }]}>
        <Text style={styles.dpadLabel}>{label}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const BTN_SIZE = 58;

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: "center",
  },
  header: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
  },
  logo: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 6,
    color: C.wall,
  },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: C.wall,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  statChip: { alignItems: "center", minWidth: 52 },
  statLabel: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.5,
    color: "#6B7280",
  },
  statValue: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F0F1A",
    marginTop: 1,
    fontVariant: ["tabular-nums"],
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: C.border,
    marginHorizontal: 10,
  },
  mazeWrapper: {
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 12,
  },
  mazeSurface: {
    backgroundColor: C.surface,
    borderRadius: 16,
    padding: 2,
    shadowColor: C.wall,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  trailCell: {
    backgroundColor: C.trail,
  },
  exitCell: {
    backgroundColor: C.exitGlow,
    justifyContent: "center",
    alignItems: "center",
  },
  exitIcon: {
    fontSize: CELL * 0.45,
  },
  wallH: {
    height: 2.5,
    backgroundColor: C.wall,
    borderRadius: 0,
  },
  wallV: {
    width: 2.5,
    backgroundColor: C.wall,
    borderRadius: 0,
  },
  player: {
    backgroundColor: C.player,
    shadowColor: C.player,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 6,
    elevation: 6,
  },
  controls: {
    alignItems: "center",
    marginVertical: 32,
    gap: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dpadBtn: {
    width: BTN_SIZE,
    height: BTN_SIZE,
    borderRadius: 14,
    backgroundColor: C.btn,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: C.wall,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  dpadLabel: {
    color: C.btnText,
    fontSize: 18,
    fontWeight: "700",
  },
  dpadCenter: {
    width: BTN_SIZE,
    height: BTN_SIZE,
  },
  newBtn: {
    marginBottom: 20,
    marginTop: 22,
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: C.accent,
    borderRadius: 12,
    paddingHorizontal: 28,
    paddingVertical: 10,
  },
  newBtnText: {
    color: C.accent,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 2.5,
  },
  winOverlay: {
    position: "absolute",
    top: -120,
    left: 0,
    right: 0,
    bottom: -120,
    backgroundColor: "rgba(247,247,245,0.95)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 100,
  },
  winCard: {
    backgroundColor: C.surface,
    borderRadius: 28,
    padding: 32,
    alignItems: "center",
    width: SCREEN_WIDTH - 48,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.12,
    shadowRadius: 32,
    elevation: 20,
  },
  winEmoji: { fontSize: 52, marginBottom: 8 },
  winTitle: {
    fontSize: 30,
    fontWeight: "900",
    color: C.wall,
    letterSpacing: -0.5,
    marginBottom: 24,
  },
  winStats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.bg,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 14,
    marginBottom: 28,
    width: "100%",
    justifyContent: "center",
  },
  winStat: { alignItems: "center", flex: 1 },
  winStatVal: {
    fontSize: 28,
    fontWeight: "800",
    color: C.wall,
    fontVariant: ["tabular-nums"],
  },
  winStatLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: C.muted,
    marginTop: 2,
    letterSpacing: 0.5,
  },
  winStatDivider: {
    width: 1,
    height: 36,
    backgroundColor: C.border,
    marginHorizontal: 16,
  },
  winBtn: {
    backgroundColor: C.wall,
    borderRadius: 14,
    paddingHorizontal: 36,
    paddingVertical: 14,
    width: "100%",
    alignItems: "center",
    shadowColor: C.wall,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  winBtnText: {
    color: "#FFF",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 2.5,
  },
});
