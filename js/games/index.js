import NeonRunner from "./runner.js";
import CubeSnake from "./snake.js";
import FlappyCube from "./flappy.js";
import StackTower from "./stack.js";
import StarBlaster from "./shooter.js";
import BlockBreaker from "./breaker.js";
import MemoryMatrix from "./memory.js";
import MindGrid from "./tictactoe.js";

export const GAMES = [NeonRunner, CubeSnake, FlappyCube, StackTower, StarBlaster, BlockBreaker, MemoryMatrix, MindGrid];

export function getGame(id) {
  return GAMES.find((g) => g.meta.id === id) || null;
}

export const GAME_COUNT = GAMES.length;
