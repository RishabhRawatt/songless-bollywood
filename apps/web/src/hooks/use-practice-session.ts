/**
 * Multi-round practice session.
 *
 * Wraps `useGame` to orchestrate five consecutive practice rounds, track
 * results, and surface the score card at the end. Each round is an independent
 * server session — this hook just strings them together.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PRACTICE_ROUNDS } from '@bs/shared';
import type { DecadeKey, GameStateResponse } from '@bs/shared';
import { useGame } from './use-game';
import type { GameController } from './use-game';

export type RoundResult = {
  won: boolean;
  answer: GameStateResponse['answer'];
};

export type PracticeSession = {
  /** Which round we are on, 1-indexed. */
  round: number;
  /** Results of completed rounds. */
  results: RoundResult[];
  /** Whether all rounds are done. */
  sessionFinished: boolean;
  /** The inner game controller for the current round. */
  game: GameController;
  /** The currently selected decade filter. */
  decade: DecadeKey;
  /** Set the decade filter for the next session. */
  setDecade: (decade: DecadeKey) => void;
  /** Advance to the next round after the current one finishes. */
  nextRound: () => void;
  /** Start a fresh session from round 1. */
  restart: () => void;
};

export function usePracticeSession(): PracticeSession {
  const game = useGame();
  const [round, setRound] = useState(1);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [decade, setDecade] = useState<DecadeKey>('all');

  // Track whether we already recorded this round's result so a re-render does
  // not push a duplicate when `game.state?.finished` stays true.
  const recordedRef = useRef<string | null>(null);

  // Record the result the moment the current round finishes.
  useEffect(() => {
    if (game.state === null || !game.state.finished) return;
    // Keyed on the token so we record exactly once per round.
    if (recordedRef.current === game.state.sessionToken) return;
    recordedRef.current = game.state.sessionToken;

    const won = game.state.attempts.at(-1)?.verdict === 'CORRECT';
    setResults((prev) => [...prev, { won, answer: game.state?.answer ?? null }]);
  }, [game.state]);

  // Once the final result is in, mark the session as done.
  useEffect(() => {
    if (results.length === PRACTICE_ROUNDS) {
      setSessionFinished(true);
    }
  }, [results.length]);

  const nextRound = useCallback(() => {
    if (round >= PRACTICE_ROUNDS) return;
    recordedRef.current = null;
    setRound((r) => r + 1);
    game.startPractice(decade);
  }, [round, game, decade]);

  const restart = useCallback(() => {
    recordedRef.current = null;
    setRound(1);
    setResults([]);
    setSessionFinished(false);
    game.startPractice(decade);
  }, [game, decade]);

  return {
    round,
    results,
    sessionFinished,
    game,
    decade,
    setDecade,
    nextRound,
    restart,
  };
}
