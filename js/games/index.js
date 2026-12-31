import NeonRunner from "./runner.js";
import CubeSnake from "./snake.js";
import FlappyCube from "./flappy.js";
import StackTower from "./stack.js";
import StarBlaster from "./shooter.js";
import BlockBreaker from "./breaker.js";
import MemoryMatrix from "./memory.js";
import MindGrid from "./tictactoe.js";
import Dariyabandha from "./dariyabandha.js";
import BaghChal from "./baghchal.js";
import Ludo3D from "./ludo.js";

export const GAMES = [
  // Bangladeshi traditional games lead the line-up.
  Dariyabandha,
  BaghChal,
  Ludo3D,
  NeonRunner,
  CubeSnake,
  FlappyCube,
  StackTower,
  StarBlaster,
  BlockBreaker,
  MemoryMatrix,
  MindGrid,
];

export function getGame(id) {
  return GAMES.find((g) => g.meta.id === id) || null;
}

export const GAME_COUNT = GAMES.length;
