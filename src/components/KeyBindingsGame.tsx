/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Keyboard,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Flame,
  Lightbulb,
  BookOpen,
  Zap,
  ArrowLeft,
  Search
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  BASH_KEY_BINDINGS,
  KEY_BINDING_CATEGORIES,
  BashKeyBinding,
  KeyBindingCategory
} from '../data/keyBindings';
import { soundEffects } from '../utils/sound';
import { ArcadeDifficultySwitcher, ArcadeDifficulty } from './ArcadeDifficultySwitcher';

interface KeyBindingsGameProps {
  onEarnXp?: (amount: number) => void;
  onBackToMissions?: () => void;
}

const TOTAL_ROUNDS = 8;

function getPoolForDifficulty(difficulty: ArcadeDifficulty): BashKeyBinding[] {
  if (difficulty === 'easy') {
    return BASH_KEY_BINDINGS.filter(b => b.tier === 'easy');
  }
  if (difficulty === 'medium') {
    return BASH_KEY_BINDINGS.filter(b => b.tier === 'easy' || b.tier === 'medium');
  }
  return BASH_KEY_BINDINGS;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildQuizDeck(difficulty: ArcadeDifficulty): BashKeyBinding[] {
  const pool = getPoolForDifficulty(difficulty);
  return shuffleArray(pool).slice(0, Math.min(TOTAL_ROUNDS, pool.length));
}

function buildOptions(target: BashKeyBinding, difficulty: ArcadeDifficulty): BashKeyBinding[] {
  const pool = getPoolForDifficulty(difficulty);
  const sameCategoryDistractors = shuffleArray(
    pool.filter(b => b.id !== target.id && b.category === target.category)
  );
  const otherDistractors = shuffleArray(
    pool.filter(b => b.id !== target.id && b.category !== target.category)
  );
  const distractors = [...sameCategoryDistractors, ...otherDistractors].slice(0, 3);
  return shuffleArray([target, ...distractors]);
}

function matchKeyboardEventToBinding(e: KeyboardEvent, chordArmed: boolean): string | null {
  const keyLower = e.key.toLowerCase();

  if (chordArmed) {
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt') return null;
    if (e.ctrlKey && keyLower === 'u') return 'ctrl_x_u';
    if (e.ctrlKey && keyLower === 'e') return 'ctrl_x_e';
    if (e.ctrlKey && keyLower === 'v') return 'ctrl_x_v';
    return 'chord_miss';
  }

  if (e.ctrlKey && !e.altKey) {
    if (keyLower === 'x') return 'arm_ctrl_x';
    if (keyLower === 'a') return 'ctrl_a';
    if (keyLower === 'b') return 'ctrl_b';
    if (keyLower === 'd') return 'ctrl_d';
    if (keyLower === 'e') return 'ctrl_e';
    if (keyLower === 'f') return 'ctrl_f';
    if (keyLower === 'g') return 'ctrl_g';
    if (keyLower === 'h') return 'ctrl_h';
    if (keyLower === 'j') return 'ctrl_j';
    if (keyLower === 'k') return 'ctrl_k';
    if (keyLower === 'l') return 'ctrl_l';
    if (keyLower === 'm') return 'ctrl_m';
    if (keyLower === 'n') return 'ctrl_n';
    if (keyLower === 'p') return 'ctrl_p';
    if (keyLower === 'r') return 'ctrl_r';
    if (keyLower === 's') return 'ctrl_s';
    if (keyLower === 't') return 'ctrl_t';
    if (keyLower === 'u') return 'ctrl_u';
    if (keyLower === 'w') return 'ctrl_w';
    if (keyLower === 'y') return 'ctrl_y';
    if (e.key === '_' || (e.shiftKey && (e.key === '-' || e.code === 'Minus'))) {
      return 'ctrl_underscore';
    }
  }

  if (e.altKey && !e.ctrlKey) {
    if (keyLower === 'b') return 'alt_b';
    if (keyLower === 'd') return 'alt_d';
    if (keyLower === 'f') return 'alt_f';
    if (keyLower === 't') return 'alt_t';
    if (keyLower === 'u') return 'alt_u';
    if (keyLower === 'l') return 'alt_l';
    if (keyLower === 'c') return 'alt_c';
    if (e.key === 'Backspace') return 'alt_backspace';
    if (e.key === '.') return 'alt_dot';
    if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) return 'alt_question';
  }

  return null;
}

export const KeyBindingsGame: React.FC<KeyBindingsGameProps> = ({
  onEarnXp,
  onBackToMissions
}) => {
  const [mode, setMode] = useState<'blitz' | 'study'>('blitz');
  const [difficulty, setDifficulty] = useState<ArcadeDifficulty>('easy');

  // Blitz Quiz State
  const [deck, setDeck] = useState<BashKeyBinding[]>(() => buildQuizDeck('easy'));
  const [roundIdx, setRoundIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [chordArmed, setChordArmed] = useState(false);
  const [roundFeedback, setRoundFeedback] = useState<{
    status: 'correct' | 'wrong';
    chosenShortcut: string;
  } | null>(null);
  const [isGameOver, setIsGameOver] = useState(false);

  // Study Lab State
  const [studyCategory, setStudyCategory] = useState<'all' | KeyBindingCategory>('all');
  const [studyQuery, setStudyQuery] = useState('');
  const [activeStudyBinding, setActiveStudyBinding] = useState<BashKeyBinding>(BASH_KEY_BINDINGS[0]);
  const [studyPreviewApplied, setStudyPreviewApplied] = useState(true);

  const currentQuestion = deck[roundIdx] || deck[0];

  const options = useMemo(() => {
    if (!currentQuestion) return [];
    return buildOptions(currentQuestion, difficulty);
  }, [currentQuestion?.id, difficulty, roundIdx]);

  const pointsPerHit = difficulty === 'hard' ? 30 : difficulty === 'medium' ? 20 : 15;
  const completionBonus = difficulty === 'hard' ? 80 : difficulty === 'medium' ? 50 : 35;

  const startNewGame = useCallback((diff: ArcadeDifficulty) => {
    setDeck(buildQuizDeck(diff));
    setRoundIdx(0);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setShowHint(false);
    setChordArmed(false);
    setRoundFeedback(null);
    setIsGameOver(false);
  }, []);

  const handleDifficultyChange = (newDiff: ArcadeDifficulty) => {
    setDifficulty(newDiff);
    startNewGame(newDiff);
  };

  const handleAnswer = useCallback(
    (chosenId: string, chosenLabel?: string) => {
      if (isGameOver || roundFeedback || !currentQuestion) return;
      setChordArmed(false);

      if (chosenId === currentQuestion.id) {
        soundEffects.playCommandSuccess();
        const nextStreak = streak + 1;
        const streakBonus = nextStreak >= 3 ? 10 : 0;
        const earned = pointsPerHit + streakBonus;

        setScore(prev => prev + earned);
        setStreak(nextStreak);
        setBestStreak(prev => Math.max(prev, nextStreak));
        setCorrectCount(prev => prev + 1);
        setRoundFeedback({
          status: 'correct',
          chosenShortcut: currentQuestion.shortcut
        });
        onEarnXp?.(earned);

        setTimeout(() => {
          setRoundFeedback(null);
          setShowHint(false);
          if (roundIdx + 1 >= deck.length) {
            setIsGameOver(true);
            soundEffects.playLevelComplete();
            confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
            onEarnXp?.(completionBonus);
          } else {
            setRoundIdx(prev => prev + 1);
          }
        }, 1250);
      } else {
        soundEffects.playTabCompletion();
        setStreak(0);
        const label =
          chosenLabel ||
          BASH_KEY_BINDINGS.find(b => b.id === chosenId)?.shortcut ||
          'Other key';
        setRoundFeedback({
          status: 'wrong',
          chosenShortcut: label
        });

        setTimeout(() => {
          setRoundFeedback(null);
        }, 900);
      }
    },
    [
      isGameOver,
      roundFeedback,
      currentQuestion,
      streak,
      pointsPerHit,
      completionBonus,
      onEarnXp,
      roundIdx,
      deck.length
    ]
  );

  // Physical Keyboard Listener in Blitz Mode
  useEffect(() => {
    if (mode !== 'blitz' || isGameOver || roundFeedback) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const matched = matchKeyboardEventToBinding(e, chordArmed);
      if (!matched) return;

      e.preventDefault();
      if (matched === 'arm_ctrl_x') {
        setChordArmed(true);
        return;
      }
      if (matched === 'chord_miss') {
        setChordArmed(false);
        handleAnswer('chord_miss', 'Ctrl+X, ?');
        return;
      }
      handleAnswer(matched);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, isGameOver, roundFeedback, chordArmed, handleAnswer]);

  const filteredStudyBindings = useMemo(() => {
    const q = studyQuery.trim().toLowerCase();
    return BASH_KEY_BINDINGS.filter(b => {
      const catMatch = studyCategory === 'all' || b.category === studyCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        b.shortcut.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.kidTip.toLowerCase().includes(q)
      );
    });
  }, [studyCategory, studyQuery]);

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 font-['Nunito',sans-serif]">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
            <Keyboard className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 font-['Fredoka',sans-serif] uppercase tracking-tight">
              KeyBinds Master
            </h2>
            <p className="text-xs text-slate-500 font-bold">
              Master all 33 Bash keyboard shortcuts — press real keys or tap cards!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('blitz')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer transition-all ${
                mode === 'blitz'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>Play Blitz</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('study')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer transition-all ${
                mode === 'study'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>Study 33 Keys</span>
            </button>
          </div>

          {mode === 'blitz' && (
            <ArcadeDifficultySwitcher
              difficulty={difficulty}
              onChange={handleDifficultyChange}
            />
          )}
        </div>
      </div>

      {mode === 'blitz' ? (
        isGameOver ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-4"
          >
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-3xl">
              ⌨️
            </div>
            <div>
              <h3 className="text-2xl font-black text-slate-900 font-['Fredoka',sans-serif] uppercase">
                KeyBinds Blitz Complete!
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-bold mt-1">
                You mastered {correctCount}/{deck.length} shortcuts on{' '}
                <span className="uppercase text-slate-900">{difficulty}</span> mode (+{completionBonus} bonus XP)!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Score</div>
                <div className="text-xl font-black text-emerald-600 font-mono">{score}</div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Accuracy</div>
                <div className="text-xl font-black text-blue-600 font-mono">
                  {Math.round((correctCount / Math.max(1, deck.length)) * 100)}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-400">Best Streak</div>
                <div className="text-xl font-black text-amber-600 font-mono">{bestStreak}</div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
              <button
                type="button"
                onClick={() => startNewGame(difficulty)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play New Set</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('study')}
                className="px-5 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Review All 33 Keys</span>
              </button>
              {onBackToMissions && (
                <button
                  type="button"
                  onClick={onBackToMissions}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Shell</span>
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {/* Score & Progress Bar */}
            <div className="flex items-center justify-between gap-3 flex-wrap bg-slate-50 px-3.5 py-2.5 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-4 text-xs font-black">
                <span className="text-slate-600">
                  Round <span className="text-slate-900 font-mono">{roundIdx + 1}/{deck.length}</span>
                </span>
                <span className="text-emerald-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span className="font-mono">{score} XP</span>
                </span>
                <span className="text-orange-600 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  <span className="font-mono">{streak} streak</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHint(prev => !prev)}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>{showHint ? 'Hide Hint' : 'Hint'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame(difficulty)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Challenge Terminal Stage */}
            <div className="bg-slate-950 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3 shadow-inner">
              <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2">
                <span className="font-mono font-bold text-emerald-400">
                  bash-challenge:~/keybinds$
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {difficulty === 'easy'
                    ? '10 Starter Keys'
                    : difficulty === 'medium'
                    ? '21 Core Keys'
                    : 'All 33 Pro Keys'}
                </span>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                  Which Bash key binding does this?
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white font-['Fredoka',sans-serif]">
                  {currentQuestion.description}
                </h3>
              </div>

              {/* Before / After Visual Stage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs sm:text-sm">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                    Terminal Before
                  </div>
                  <div className="text-amber-300 font-bold break-all">
                    {currentQuestion.beforePreview}
                  </div>
                </div>
                <div
                  className={`p-3 rounded-xl border transition-colors ${
                    roundFeedback?.status === 'correct'
                      ? 'bg-emerald-950/70 border-emerald-400'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                    Terminal Goal
                  </div>
                  <div className="text-emerald-300 font-bold break-all">
                    {currentQuestion.afterPreview}
                  </div>
                </div>
              </div>

              {chordArmed && (
                <div className="px-3 py-2 rounded-xl bg-indigo-950 border border-indigo-400 text-indigo-200 text-xs font-mono font-bold">
                  ⌨️ Ctrl+X pressed! Now press Ctrl+U, Ctrl+E, or Ctrl+V to finish the chord...
                </div>
              )}

              {showHint && (
                <div className="px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-start gap-2">
                  <span>💡</span>
                  <span>{currentQuestion.kidTip}</span>
                </div>
              )}

              {currentQuestion.browserNote && (
                <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-medium">
                  ℹ️ {currentQuestion.browserNote}
                </div>
              )}
            </div>

            {/* Feedback Banner */}
            <AnimatePresence mode="wait">
              {roundFeedback && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className={`p-3 rounded-xl border text-xs sm:text-sm font-black flex items-center gap-2 ${
                    roundFeedback.status === 'correct'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-900'
                  }`}
                >
                  {roundFeedback.status === 'correct' ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>
                        Spot on! <kbd className="font-mono">{roundFeedback.chosenShortcut}</kbd> — {currentQuestion.kidTip}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                      <span>
                        Not <kbd className="font-mono">{roundFeedback.chosenShortcut}</kbd> — try again or tap Hint!
                      </span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Interactive Choice Cards + Physical Keyboard Prompt */}
            <div className="space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center justify-between flex-wrap gap-1">
                <span>Press the shortcut on your keyboard OR tap a key card:</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {options.map(opt => {
                  const isSolvedTarget =
                    roundFeedback?.status === 'correct' && opt.id === currentQuestion.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(roundFeedback)}
                      onClick={() => handleAnswer(opt.id)}
                      className={`min-h-[56px] p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-3 active:scale-98 ${
                        isSolvedTarget
                          ? 'bg-emerald-500 text-white border-emerald-600 shadow-md'
                          : 'bg-slate-50 hover:bg-amber-50 text-slate-900 border-slate-200 hover:border-amber-400 shadow-2xs'
                      }`}
                    >
                      <kbd
                        className={`px-3 py-1 rounded-xl font-mono text-sm sm:text-base font-black shrink-0 ${
                          isSolvedTarget
                            ? 'bg-white text-emerald-700'
                            : 'bg-slate-900 text-amber-300'
                        }`}
                      >
                        {opt.shortcut}
                      </kbd>
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${
                          isSolvedTarget ? 'text-emerald-50' : 'text-slate-400'
                        }`}
                      >
                        {opt.category}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )
      ) : (
        /* STUDY DECK: ALL 33 KEY BINDINGS */
        <div className="space-y-4">
          {/* Interactive Live Preview Stage */}
          <div className="bg-slate-950 text-white rounded-2xl p-4 space-y-3 border border-slate-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <kbd className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-mono text-xs sm:text-sm font-black">
                  {activeStudyBinding.shortcut}
                </kbd>
                <span className="text-sm font-black text-white">
                  {activeStudyBinding.description}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStudyPreviewApplied(prev => !prev);
                  soundEffects.playTabCompletion();
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase cursor-pointer"
              >
                {studyPreviewApplied ? 'Show Before' : 'Run Preview'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs">
              <div className={`p-2.5 rounded-xl border ${!studyPreviewApplied ? 'bg-slate-900 border-amber-400' : 'bg-slate-900/50 border-slate-800'}`}>
                <div className="text-[10px] uppercase text-slate-400 mb-0.5">Before</div>
                <div className="text-amber-300 font-bold break-all">{activeStudyBinding.beforePreview}</div>
              </div>
              <div className={`p-2.5 rounded-xl border ${studyPreviewApplied ? 'bg-emerald-950/60 border-emerald-400' : 'bg-slate-900/50 border-slate-800'}`}>
                <div className="text-[10px] uppercase text-slate-400 mb-0.5">After {activeStudyBinding.shortcut}</div>
                <div className="text-emerald-300 font-bold break-all">{activeStudyBinding.afterPreview}</div>
              </div>
            </div>

            <p className="text-xs text-slate-300 font-bold">
              💡 {activeStudyBinding.kidTip}
            </p>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
            <div className="flex items-center gap-1.5 flex-wrap">
              {KEY_BINDING_CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStudyCategory(cat.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition-colors ${
                    studyCategory === cat.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studyQuery}
                onChange={e => setStudyQuery(e.target.value)}
                placeholder="Search shortcuts..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* 33 Key Bindings Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[420px] overflow-y-auto pr-1">
            {filteredStudyBindings.map(kb => {
              const isSelected = activeStudyBinding.id === kb.id;
              return (
                <button
                  key={kb.id}
                  type="button"
                  onClick={() => {
                    setActiveStudyBinding(kb);
                    setStudyPreviewApplied(true);
                    soundEffects.playTabCompletion();
                  }}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                    isSelected
                      ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <kbd className="px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 font-mono text-xs font-black">
                      {kb.shortcut}
                    </kbd>
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      {kb.tier}
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-slate-800 leading-snug">
                    {kb.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
