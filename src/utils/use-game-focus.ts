import { useEffect, useRef } from 'react';

/**
 * Keeps keyboard focus in a sensible place as a game changes state (WCAG 2.4.3):
 * - when play starts, focus moves to the game board (the Start button disappears);
 * - when the game ends, focus moves to "Play Again" (board controls become disabled).
 */
export function useGameFocus(isPlaying: boolean, isOver: boolean) {
  const boardRef = useRef<HTMLElement | null>(null);
  const againRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setTimeout(() => boardRef.current?.focus(), 50);
    return () => window.clearTimeout(id);
  }, [isPlaying]);

  useEffect(() => {
    if (!isOver) return;
    const id = window.setTimeout(() => againRef.current?.focus(), 50);
    return () => window.clearTimeout(id);
  }, [isOver]);

  return { boardRef, againRef };
}
