import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Terminal, Send, HelpCircle, CornerDownLeft, Sparkles, Copy, Check, Volume2, VolumeX, Target, History } from 'lucide-react';
import { TerminalOutputItem, LevelInfo } from '../types';
import { VFSState, executeCommand, computeTabCompletion } from '../utils/vfs';
import { isSoundEnabled, toggleSound, playTabCompletionSound } from '../utils/sound';
import { askTuxHybridAI } from '../lib/firebaseAI';
import { AIInferenceBadge } from './AIInferenceBadge';
import { BASH_KEY_BINDINGS, KEY_BINDING_CATEGORIES } from '../data/keyBindings';

export interface CommandExecutionDetails {
  clickedTerminal: boolean;
  typedManually: boolean;
  keystrokeCount: number;
}

interface TerminalSimulatorProps {
  vfsState: VFSState;
  setVfsState: React.Dispatch<React.SetStateAction<VFSState>>;
  onCommandExecuted?: (cmd: string, events: string[], details?: CommandExecutionDetails) => void;
  onTerminalClick?: () => void;
  isTerminalClicked?: boolean;
  suggestedPills?: string[];
  bannerTitle?: string;
  className?: string;
  studentEmail?: string;
  studentName?: string;
  studentAvatar?: string;
  studentXp?: number;
  totalLevelsCount?: number;
  activeLevel?: LevelInfo;
  completedObjectives?: string[];
  levels?: LevelInfo[];
  onToggleReveal?: () => void;
  clearSignal?: number;
  focusSignal?: number;
}

// Short, kid-friendly placeholders describing what each command does differently across all levels
const CURATED_OBJECTIVE_PLACEHOLDERS: Record<string, string> = {
  // Level 1: Explorer Hello
  obj_1_1: 'Type "whoami" to show your username',
  obj_1_2: 'Type "echo hello" to speak to screen',
  obj_1_3: 'Type "which bash" to find command path',
  // Level 2: Native Bash Builtins
  obj_2_1: 'Type "type echo" to inspect a Bash builtin',
  obj_2_2: 'Type "printf \\"Hello %s!\\\\n\\" Tux" to format output',
  obj_2_3: 'Type "alias ll=\\"ls -l\\"" to create a shortcut',
  // Level 3: Folder Trees & Shell Variables
  obj_3_1: 'Type "tree" to map folders',
  obj_3_2: 'Type "export HERO=Tux" to save a variable',
  obj_3_3: 'Type "echo $HERO" to print your variable',

  // Level 4: Terminal Power Keys: Shortcuts & History
  obj_4_1: 'Type "history" to review previous commands',
  obj_4_2: 'Type "alias ll=\'ls -l\'" to create a shortcut nickname',
  obj_4_3: 'Type "alias" to display registered shortcuts',
  obj_4_capstone: 'Type "alias cls=\'clear\'" to test custom shortcut',

  // Level 5: Linux Ecosystem & System Architecture
  obj_5_1: 'Type "uname -a" to inspect operating system kernel',
  obj_5_2: 'Type "env" to view environment variables',
  obj_5_3: 'Type "df -h" to check disk filesystem storage',
  obj_5_capstone: 'Type "uname -r" to read the kernel release',

  // Level 6: Coreutils I
  obj_6_1: 'Type "pwd" to print your current folder',
  obj_6_2: 'Type "ls -l" to list files with details',
  obj_6_3: 'Type "cat mission.txt" to read file contents',
  // Level 7: Coreutils II
  obj_7_1: 'Type "cp note.txt note_backup.txt" to backup file',
  obj_7_2: 'Type "chmod +x play.sh" to make script runnable',
  obj_7_3: 'Type "ls -l play.sh" to check permissions',
  // Level 8: Text Processing I
  obj_8_1: 'Type "head -n 3 animals.txt" to view top lines',
  obj_8_2: 'Type "wc -l animals.txt" to count total lines',
  obj_8_3: 'Type "grep penguin animals.txt" to search text',
  // Level 9: Text Processing II
  obj_9_1: 'Type "sort animals.txt" to sort lines alphabetically',
  obj_9_2: 'Type "cut -d\' \' -f1 animals.txt" to extract column 1',
  obj_9_3: 'Type "sed \'s/elephant/JUMBO/g\' animals.txt" to replace text',
  // Level 10: Process Management
  obj_10_1: 'Type "ps" to view running processes',
  obj_10_2: 'Type "top" to monitor CPU and system activity',
  obj_10_3: 'Type \'find . -name "*.sh"\' to search script files',
  // Level 11: Network & Archive
  obj_11_1: 'Type "curl https://jumbolinux.kids" to fetch web data',
  obj_11_2: 'Type "tar -czvf backup.tar.gz note.txt" to compress files',
  obj_11_3: 'Type "ssh cadet@lab" to test remote login',
  // Level 12: Capstone
  obj_12_1: 'Type "grep -E \'penguin|elephant\' animals.txt" to regex search',
  obj_12_2: 'Type "python3 -c \'print(\\"Hello Linux!\\")\'" to run Python code',
  obj_12_3: 'Type "gcc -v" to check C compiler'
};

function getDynamicPlaceholder(
  objective?: {
    id: string;
    description: string;
    targetCheck?: string;
    hint?: string;
    commandToType?: string;
  } | null
): string {
  if (!objective) {
    return 'All tasks done! Type "tasks" or "help"...';
  }

  // Exact clean command to type (per user request: "the place holder should just be type this")
  if (objective.commandToType) {
    return `Type "${objective.commandToType}"`;
  }

  // Extract from hint or description
  const match = (objective.hint || '').match(/type\s*["']([^"']+)["']/i) ||
                objective.description.match(/type\s*["']([^"']+)["']/i);
  if (match) {
    return `Type "${match[1]}"`;
  }

  if (CURATED_OBJECTIVE_PLACEHOLDERS[objective.id]) {
    const curMatch = CURATED_OBJECTIVE_PLACEHOLDERS[objective.id].match(/type\s*["']([^"']+)["']/i);
    if (curMatch) return `Type "${curMatch[1]}"`;
  }

  if (objective.targetCheck) {
    return `Type "${objective.targetCheck}"`;
  }

  return 'Type your command and press Enter...';
}

const LINUX_SHORTCUT_KEYS = [
  { id: 'tab', label: 'Tab ⇥', title: 'Auto-complete commands & paths' },
  { id: 'ctrl', label: 'Ctrl', title: 'Toggle Ctrl modifier (press Ctrl then C, A, E, B, F, K, U, W, Y, L, X...)' },
  { id: 'alt', label: 'Alt', title: 'Toggle Alt modifier (press Alt then B, F, D, T, U, L, C, Backspace, ., ?)' },
  { id: 'arrow_left', label: '←', title: 'Move cursor left (Ctrl/Alt + ← jumps word)' },
  { id: 'arrow_up', label: '↑', title: 'Previous command in history' },
  { id: 'arrow_down', label: '↓', title: 'Next command in history' },
  { id: 'arrow_right', label: '→', title: 'Move cursor right (Ctrl/Alt + → jumps word)' },
  { id: 'history', label: 'history', title: 'Display last 13 commands run' },
  { id: 'pipe', label: '|', title: 'Pipe output to next command' },
  { id: 'slash', label: '/', title: 'Directory path slash' },
  { id: 'tilde', label: '~', title: 'Home directory (~)' },
  { id: 'dash', label: '-', title: 'Option/flag dash' },
  { id: 'dotdot', label: '..', title: 'Parent directory (cd ..)' },
  { id: 'star', label: '*', title: 'Wildcard (*)' },
  { id: 'redirect', label: '>', title: 'Output redirect (>)' },
];

export const TerminalSimulator: React.FC<TerminalSimulatorProps> = ({
  vfsState,
  setVfsState,
  onCommandExecuted,
  onTerminalClick,
  isTerminalClicked = false,
  suggestedPills = ['pwd', 'ls', 'whoami', 'help'],
  bannerTitle,
  className = '',
  studentEmail,
  studentName,
  studentAvatar,
  studentXp = 0,
  totalLevelsCount = 12,
  activeLevel,
  completedObjectives = [],
  levels = [],
  onToggleReveal,
  clearSignal = 0,
  focusSignal = 0
}) => {
  const promptName = useMemo(() => {
    const raw = studentName || (studentEmail ? studentEmail.split('@')[0] : '') || vfsState.currentUser || 'mainadev';
    if (raw.toLowerCase() === 'mainadev') return 'mainadev';
    return raw.slice(0, 7);
  }, [studentName, studentEmail, vfsState.currentUser]);
  const effectiveBannerTitle = bannerTitle || `bash - ${promptName}`;
  const [inputVal, setInputVal] = useState('');

  // Store and track last 13 commands run
  const [commandHistory, setCommandHistory] = useState<string[]>(() => {
    return (vfsState.history || []).slice(-13);
  });
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [draftInput, setDraftInput] = useState<string>('');
  const [showHistoryDrawer, setShowHistoryDrawer] = useState<boolean>(false);

  // Sync with vfsState.history if changed externally
  useEffect(() => {
    if (vfsState.history && vfsState.history.length > 0) {
      setCommandHistory(vfsState.history.slice(-13));
    }
  }, [vfsState.history]);

  const [hasClickedTerminal, setHasClickedTerminal] = useState(isTerminalClicked);
  const [keystrokeCount, setKeystrokeCount] = useState(0);
  const [hasTypedManually, setHasTypedManually] = useState(false);
  const [hintSpell, setHintSpell] = useState<string | null>(null);
  const [isAskingAI, setIsAskingAI] = useState(false);
  const currentPendingObjective = activeLevel?.objectives.find(o => !completedObjectives.includes(o.id));
  const lastCompletedObjective = activeLevel?.objectives.filter(o => completedObjectives.includes(o.id)).slice(-1)[0];
  const dynamicPlaceholder = getDynamicPlaceholder(currentPendingObjective);
  const [outputItems, setOutputItems] = useState<TerminalOutputItem[]>([]);

  const focusTerminalInput = () => {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
  };

  // Clear terminal output and input on level change so user starts fresh and auto-focus keyboard
  useEffect(() => {
    setOutputItems([]);
    setInputVal('');
    setCursorIndex(0);
    setCtrlArmed(false);
    setAltArmed(false);
    setCtrlXPending(false);
    setCtrlXSticky(false);
    setTabSuggestions([]);
    setHintSpell(null);
    const t = setTimeout(focusTerminalInput, 50);
    return () => clearTimeout(t);
  }, [activeLevel?.levelNumber]);

  // Clear terminal immediately when triggered externally (e.g. clicking Next button)
  useEffect(() => {
    if (clearSignal > 0) {
      setOutputItems([]);
      setInputVal('');
      setCursorIndex(0);
      setCtrlArmed(false);
      setAltArmed(false);
      setCtrlXPending(false);
      setCtrlXSticky(false);
      setTabSuggestions([]);
      setHintSpell(null);
      setHistoryIndex(-1);
      setDraftInput('');
      focusTerminalInput();
    }
  }, [clearSignal]);

  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [tabSuggestions, setTabSuggestions] = useState<string[]>([]);

  // Readline editing state: kill buffer, undo stack, sticky Ctrl/Alt, Ctrl+X two-key chord, and Ctrl+R/S history search
  const [killBuffer, setKillBuffer] = useState<string>('');
  const [undoStack, setUndoStack] = useState<{ value: string; cursor: number }[]>([]);
  const [ctrlXPending, setCtrlXPending] = useState<boolean>(false);
  const [ctrlXSticky, setCtrlXSticky] = useState<boolean>(false);
  const [ctrlArmed, setCtrlArmed] = useState<boolean>(false);
  const [altArmed, setAltArmed] = useState<boolean>(false);
  const [cursorIndex, setCursorIndex] = useState<number>(0);
  const [quickKeyHint, setQuickKeyHint] = useState<string | null>(null);
  const [searchMode, setSearchMode] = useState<'backward' | 'forward' | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMatchIdx, setSearchMatchIdx] = useState<number>(-1);
  const [outputPaused, setOutputPaused] = useState<boolean>(false);

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const outputContainerRef = useRef<HTMLDivElement>(null);
  const quickHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashQuickHint = (msg: string) => {
    setQuickKeyHint(msg);
    if (quickHintTimerRef.current) clearTimeout(quickHintTimerRef.current);
    quickHintTimerRef.current = setTimeout(() => {
      setQuickKeyHint(null);
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (quickHintTimerRef.current) clearTimeout(quickHintTimerRef.current);
    };
  }, []);

  // Auto-resize textarea height as content expands or wraps
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.style.height = `${Math.max(22, inputRef.current.scrollHeight)}px`;
    }
  }, [inputVal]);

  useEffect(() => {
    if (isTerminalClicked) {
      setHasClickedTerminal(true);
    }
  }, [isTerminalClicked]);

  const triggerTerminalFocus = () => {
    setHasClickedTerminal(true);
    focusTerminalInput();
    onTerminalClick?.();
  };

  // Focus input automatically immediately after page loads
  useEffect(() => {
    focusTerminalInput();
    const timer = setTimeout(focusTerminalInput, 80);
    return () => clearTimeout(timer);
  }, []);

  // Auto-focus terminal input whenever a new task is activated or focusSignal increments
  useEffect(() => {
    focusTerminalInput();
    const timer = setTimeout(focusTerminalInput, 50);
    return () => clearTimeout(timer);
  }, [currentPendingObjective?.id, focusSignal]);

  // Auto scroll terminal output internally without ever scrolling parent window or mobile viewport
  useEffect(() => {
    if (outputContainerRef.current) {
      outputContainerRef.current.scrollTop = outputContainerRef.current.scrollHeight;
    }
  }, [outputItems]);

  const getCurrentSelection = () => {
    const el = inputRef.current;
    const rawStart = el ? el.selectionStart : cursorIndex;
    const rawEnd = el ? el.selectionEnd : cursorIndex;
    const start = Math.max(0, Math.min(inputVal.length, rawStart ?? inputVal.length));
    const end = Math.max(start, Math.min(inputVal.length, rawEnd ?? start));
    return { start, end };
  };

  const appendKeyText = (text: string) => {
    const { start, end } = getCurrentSelection();
    const before = inputVal.slice(0, start);
    const after = inputVal.slice(end);
    let insertStr = text;
    if (!before) {
      insertStr = text.trimStart();
    } else if (text.startsWith(' ') && before.endsWith(' ')) {
      insertStr = text.trimStart();
    }
    const nextVal = `${before}${insertStr}${after}`;
    const nextCursor = before.length + insertStr.length;
    setUndoStack(prev => [...prev.slice(-24), { value: inputVal, cursor: start }]);
    setInputVal(nextVal);
    setHasTypedManually(true);
    focusTerminalInput();
    setCursorPos(nextCursor, nextVal.length);
  };

  const navigateHistoryUp = () => {
    if (commandHistory.length === 0) {
      flashQuickHint('No command history yet — run a command first!');
      return;
    }
    if (historyIndex === -1) {
      setDraftInput(inputVal);
      const nextIdx = commandHistory.length - 1;
      const nextVal = commandHistory[nextIdx];
      setHistoryIndex(nextIdx);
      setInputVal(nextVal);
      setCursorPos(nextVal.length, nextVal.length);
    } else if (historyIndex > 0) {
      const nextIdx = historyIndex - 1;
      const nextVal = commandHistory[nextIdx];
      setHistoryIndex(nextIdx);
      setInputVal(nextVal);
      setCursorPos(nextVal.length, nextVal.length);
    } else {
      flashQuickHint('Already at oldest command in history');
    }
  };

  const navigateHistoryDown = () => {
    if (commandHistory.length === 0 || historyIndex === -1) {
      if (commandHistory.length === 0) {
        flashQuickHint('No command history yet — run a command first!');
      }
      return;
    }
    if (historyIndex < commandHistory.length - 1) {
      const nextIdx = historyIndex + 1;
      const nextVal = commandHistory[nextIdx];
      setHistoryIndex(nextIdx);
      setInputVal(nextVal);
      setCursorPos(nextVal.length, nextVal.length);
    } else {
      setHistoryIndex(-1);
      setInputVal(draftInput);
      setCursorPos(draftInput.length, draftInput.length);
    }
  };

  const moveWordLeft = (pos: number): number => {
    let idx = pos;
    while (idx > 0 && !/[a-zA-Z0-9_]/.test(inputVal[idx - 1])) idx--;
    while (idx > 0 && /[a-zA-Z0-9_]/.test(inputVal[idx - 1])) idx--;
    return idx;
  };

  const moveWordRight = (pos: number): number => {
    let idx = pos;
    while (idx < inputVal.length && !/[a-zA-Z0-9_]/.test(inputVal[idx])) idx++;
    while (idx < inputVal.length && /[a-zA-Z0-9_]/.test(inputVal[idx])) idx++;
    return idx;
  };

  const handleQuickKey = (keyId: string) => {
    if (keyId === 'tab') {
      handleTabCompletion();
      focusTerminalInput();
    } else if (keyId === 'ctrl') {
      setAltArmed(false);
      setCtrlArmed(prev => !prev);
      focusTerminalInput();
    } else if (keyId === 'alt') {
      setCtrlArmed(false);
      setAltArmed(prev => !prev);
      focusTerminalInput();
    } else if (keyId === 'arrow_left') {
      const { start, end } = getCurrentSelection();
      const basePos = end > start ? start : start;
      const nextPos = ctrlArmed || altArmed ? moveWordLeft(basePos) : Math.max(0, basePos - 1);
      if (ctrlArmed) setCtrlArmed(false);
      if (altArmed) setAltArmed(false);
      focusTerminalInput();
      setCursorPos(nextPos, inputVal.length);
    } else if (keyId === 'arrow_right') {
      const { start, end } = getCurrentSelection();
      const basePos = end > start ? end : start;
      const nextPos = ctrlArmed || altArmed ? moveWordRight(basePos) : Math.min(inputVal.length, basePos + 1);
      if (ctrlArmed) setCtrlArmed(false);
      if (altArmed) setAltArmed(false);
      focusTerminalInput();
      setCursorPos(nextPos, inputVal.length);
    } else if (keyId === 'arrow_up') {
      navigateHistoryUp();
      focusTerminalInput();
    } else if (keyId === 'arrow_down') {
      navigateHistoryDown();
      focusTerminalInput();
    } else if (keyId === 'history') {
      setShowHistoryDrawer(prev => !prev);
      focusTerminalInput();
    } else if (keyId === 'pipe') {
      appendKeyText(' | ');
    } else if (keyId === 'slash') {
      appendKeyText('/');
    } else if (keyId === 'tilde') {
      appendKeyText('~');
    } else if (keyId === 'dash') {
      appendKeyText('-');
    } else if (keyId === 'dotdot') {
      appendKeyText('..');
    } else if (keyId === 'star') {
      appendKeyText('*');
    } else if (keyId === 'redirect') {
      appendKeyText(' > ');
    }
  };

  const handleRunCommand = (commandToRun?: string) => {
    const raw = commandToRun !== undefined ? commandToRun : inputVal;
    // Normalize multi-line test inputs (e.g. from Shift+Enter testing) into clean command
    const cmd = raw.replace(/\r\n/g, '\n').split('\n').map(s => s.trim()).filter(Boolean).join(' ').trim();
    if (!cmd) return;

    // Check manual typing
    const currentKeystrokes = keystrokeCount;
    const isManual = hasTypedManually || currentKeystrokes > 0;

    // Store in last 13 commands history
    const nextHistory = [...commandHistory, cmd].slice(-13);
    setCommandHistory(nextHistory);
    setHistoryIndex(-1);
    setDraftInput('');
    setCursorIndex(0);
    setCtrlArmed(false);
    setAltArmed(false);
    setCtrlXPending(false);
    setCtrlXSticky(false);

    // Echo input command
    const cmdItem: TerminalOutputItem = {
      id: `cmd_${Date.now()}_${Math.random()}`,
      type: 'command',
      text: cmd,
      path: vfsState.currentPath
    };

    const lowerCmd = cmd.trim().toLowerCase();

    // Built-in Terminal CLI handlers for child comfort
    if ((lowerCmd === 'objectives' || lowerCmd === 'tasks' || lowerCmd === 'goals') && activeLevel) {
      const text = [
        `🎯 Mission ${activeLevel.levelNumber}: ${activeLevel.title}`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        ...activeLevel.objectives.map((obj, i) => {
          const isDone = completedObjectives.includes(obj.id);
          return `[${i + 1}] ${obj.description} ${isDone ? '(DONE ✅)' : '(PENDING 🔘)'}`;
        }),
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `💡 Tip: Type 'hint' for guidance on the current step!`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['objectives_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if ((lowerCmd === 'hint' || lowerCmd === 'hints') && activeLevel) {
      const nextPending = activeLevel.objectives.find(o => !completedObjectives.includes(o.id));
      const text = nextPending 
        ? `💡 Tux's Hint for this step:\n-> ${nextPending.hint}\n${activeLevel.mascotTip}\n💬 Need more help? Type 'ask <your question>' or click ✨ Ask Tux!`
        : `🎉 All objectives in this mission are completed! Type 'missions' to see other levels.`;

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['hint_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (
      lowerCmd === 'ask' ||
      lowerCmd.startsWith('ask ') ||
      lowerCmd === 'tux' ||
      lowerCmd.startsWith('tux ') ||
      lowerCmd === 'explain' ||
      lowerCmd.startsWith('explain ')
    ) {
      const queryBody = cmd.replace(/^(ask|tux|explain)\s*/i, '').trim();
      const question = queryBody
        ? (lowerCmd.startsWith('explain') ? `Explain the Linux command "${queryBody}" simply for a student.` : queryBody)
        : currentPendingObjective
        ? `Explain this step simply: ${currentPendingObjective.instruction || currentPendingObjective.description}`
        : 'Give me a friendly Linux terminal tip!';

      void triggerTuxAI(question, cmdItem);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['ai_assistant_queried'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'missions' || lowerCmd === 'levels') {
      const list = levels && levels.length > 0 ? levels : (activeLevel ? [activeLevel] : []);
      const text = [
        `📜 Jumbo-Linux Missions:`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        ...list.map(l => `[Lvl ${l.levelNumber}] ${l.title} - ${l.subtitle}`),
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `💡 Tip: Use the drop list at top, or type 'tasks' to see active mission goals.`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['missions_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'video' || lowerCmd === 'videos' || lowerCmd === 'tutorials' || lowerCmd === 'lessons') {
      const text = [
        `📺 Opening Our Official Jumbo Linux Video Lessons!`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `Our video guides teaching children how to use Jumbo Linux:`,
        `  ▶ Lesson 1: Getting Started & Your First Shell Commands`,
        `  ▶ Lesson 2: Navigating Secret Folders & Files (pwd, ls, cd)`,
        `  ▶ Lesson 3: Fun Terminal Spells & Animals (cowsay, sl, cmatrix)`,
        `  ▶ Lesson 4: Superpowers & File Permissions (touch, cat, chmod)`,
        `  ▶ Lesson 5: Pipelines & Process Zapping (| pipe, ps, kill)`,
        `  ▶ Lesson 6: Terminal Speed Mastery & Pro Bash Secrets`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `✨ Embedded from YouTube for safe, distraction-free learning.`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      window.dispatchEvent(new CustomEvent('open-jumbo-videos'));
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['videos_opened'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'leaderboard' || lowerCmd === 'top' || lowerCmd === 'top10') {
      const text = [
        `🏆 JUMBO LINUX LIVE CLOUD LEADERBOARD (Top 10 Explorers)`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `1. 🥇 Tux_SuperSpeed      - 3,200 XP (Lvl 12, 🔥 14d)`,
        `2. 🥈 Jumbo_Explorer      - 2,150 XP (Lvl 9,  🔥 8d)`,
        `3. 🥉 Linus_Junior        - 1,840 XP (Lvl 8,  🔥 6d)`,
        `4. ⚡ CommandNinja99      - 1,520 XP (Lvl 7,  🔥 5d)`,
        `5. 🚀 ChromebookRanger    - 1,100 XP (Lvl 5,  🔥 4d)`,
        `6. 👑 RootPrincess        - 850 XP   (Lvl 4,  🔥 3d)`,
        `7. 🔧 PipesGuru           - 620 XP   (Lvl 3,  🔥 3d)`,
        `8. 🦊 TerminalFox         - 510 XP   (Lvl 3,  🔥 2d)`,
        `9. ⭐ StarCoder_Maya      - 380 XP   (Lvl 2,  🔥 2d)`,
        `10. 🐼 BashPanda          - 260 XP   (Lvl 2,  🔥 1d)`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `✨ Real-time Firestore sync active! Opening cloud standings...`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      window.dispatchEvent(new CustomEvent('open-leaderboard'));
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['leaderboard_opened'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'cheatsheet' || lowerCmd === 'commands' || lowerCmd === 'spells') {
      const text = [
        `📋 Jumbo Linux Kid's Command Cheatsheet:`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `  pwd          -> Print Working Directory (Where am I?)`,
        `  ls           -> List files in this directory`,
        `  ls -la       -> List all files including hidden ones`,
        `  cd <folder>  -> Change directory (cd .. to go up)`,
        `  cat <file>   -> Read & print file contents`,
        `  touch <file> -> Create a new empty file`,
        `  mkdir <dir>  -> Create a new folder`,
        `  whoami       -> Display your shell username`,
        `  echo "text"  -> Print text to terminal`,
        `  grep <word>  -> Search for text inside files`,
        `  chmod +x <f> -> Make a script executable`,
        `  ps aux       -> List active processes`,
        `  type <cmd>   -> Check if a command is a Bash builtin`,
        `  shortcuts    -> List all 33 Bash key bindings`,
        `  clear        -> Clear terminal screen (Ctrl + L)`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `💡 Type 'tasks' to see what your current mission needs!`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['cheatsheet_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'shortcuts' || lowerCmd === 'keybindings' || lowerCmd === 'keybinds' || lowerCmd === 'keys') {
      const groupedText = KEY_BINDING_CATEGORIES
        .filter(c => c.id !== 'all')
        .map(cat => {
          const items = BASH_KEY_BINDINGS.filter(b => b.category === cat.id);
          return [
            `  [ ${cat.label.toUpperCase()} ]`,
            ...items.map(b => `    ${b.shortcut.padEnd(20, ' ')} -> ${b.description}`)
          ].join('\n');
        })
        .join('\n\n');

      const text = [
        `⌨️ Bash Readline Key Bindings (All ${BASH_KEY_BINDINGS.length} Shortcuts):`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        groupedText,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `💡 Try them right here in the terminal or play "KeyBinds" in Arcade!`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['keybindings_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'streak' || lowerCmd === 'daily' || lowerCmd === 'dailystreak') {
      const text = [
        `🔥 JUMBO-LINUX DAILY HABIT STREAK`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `👤 Student: ${studentName || 'Explorer'}`,
        `🔥 Daily Streak: Active today!`,
        `💡 Check your Student Profile icon in the top header for your full 7-day activity calendar.`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
      ].join('\n');

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'system',
        text
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['streak_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    if (lowerCmd === 'history' || lowerCmd === 'hist') {
      const historyOutput = nextHistory.length > 0
        ? nextHistory.map((c, i) => `${String(i + 1).padStart(4, ' ')}  ${c}`).join('\n')
        : 'No commands in history yet.';

      setOutputItems(prev => [...prev, cmdItem, {
        id: `out_${Date.now()}_${Math.random()}`,
        type: 'output',
        text: historyOutput
      }]);
      setInputVal('');
      setHistoryIndex(-1);
      setDraftInput('');
      setKeystrokeCount(0);
      setHasTypedManually(false);
      setHintSpell(null);
      setTabSuggestions([]);
      setVfsState(prev => ({ ...prev, history: nextHistory }));
      if (onCommandExecuted) {
        onCommandExecuted(cmd, ['history_viewed'], {
          clickedTerminal: hasClickedTerminal,
          typedManually: isManual,
          keystrokeCount: currentKeystrokes
        });
      }
      return;
    }

    // Execute via VFS with updated 13-command history
    const { result, nextState } = executeCommand(cmd, { ...vfsState, history: nextHistory });
    nextState.history = nextHistory;

    // Update VFS state
    setVfsState(nextState);

    if (result.output === '__CLEAR__') {
      setOutputItems([]);
    } else {
      const newItems: TerminalOutputItem[] = [cmdItem];
      if (result.output) {
        newItems.push({
          id: `out_${Date.now()}_${Math.random()}`,
          type: result.type,
          text: result.output
        });
      }
      setOutputItems(prev => [...prev, ...newItems]);
    }

    setInputVal('');
    setHistoryIndex(-1);
    setKeystrokeCount(0);
    setHasTypedManually(false);
    setHintSpell(null);
    setTabSuggestions([]);

    if (onCommandExecuted) {
      onCommandExecuted(cmd, result.eventsTriggered, {
        clickedTerminal: hasClickedTerminal,
        typedManually: isManual,
        keystrokeCount: currentKeystrokes
      });
    }

    focusTerminalInput();
  };

  const triggerTuxAI = async (question: string, existingCmdItem?: TerminalOutputItem) => {
    if (isAskingAI) return;
    setIsAskingAI(true);
    const pendingId = `ai_${Date.now()}_${Math.random()}`;
    const cmdEcho: TerminalOutputItem = existingCmdItem || {
      id: `cmd_ai_${Date.now()}_${Math.random()}`,
      type: 'command',
      text: `ask ${question}`,
      path: vfsState.currentPath,
    };

    setOutputItems(prev => [
      ...prev,
      cmdEcho,
      {
        id: pendingId,
        type: 'system',
        text: '🐧 Tux is thinking...',
      },
    ]);

    try {
      const res = await askTuxHybridAI(question, {
        levelNumber: activeLevel?.levelNumber,
        levelTitle: activeLevel?.title,
        currentObjective: currentPendingObjective?.instruction || currentPendingObjective?.description,
        objectiveHint: currentPendingObjective?.hint,
        mascotTip: activeLevel?.mascotTip,
        currentPath: vfsState.currentPath,
        lastCommand: commandHistory[commandHistory.length - 1],
      });

      setOutputItems(prev =>
        prev.map(item =>
          item.id === pendingId
            ? {
                ...item,
                text: `🐧 ${res.text}`,
                aiSource: res.source,
              }
            : item
        )
      );
    } finally {
      setIsAskingAI(false);
      focusTerminalInput();
    }
  };

  const applyReadlineEdit = (newVal: string, newCursor: number, recordUndo = true) => {
    const el = inputRef.current;
    const prevCursor = el?.selectionStart ?? inputVal.length;
    if (recordUndo && newVal !== inputVal) {
      setUndoStack(prev => [...prev.slice(-24), { value: inputVal, cursor: prevCursor }]);
    }
    setInputVal(newVal);
    setHasTypedManually(true);
    setCursorPos(newCursor, newVal.length);
  };

  const setCursorPos = (newCursor: number, maxLen: number = inputVal.length) => {
    const clamped = Math.max(0, Math.min(maxLen, newCursor));
    setCursorIndex(clamped);
    if (inputRef.current) {
      try {
        inputRef.current.selectionStart = clamped;
        inputRef.current.selectionEnd = clamped;
      } catch {
        // Ignore if element is temporarily detached
      }
    }
    requestAnimationFrame(() => {
      if (inputRef.current) {
        const reClamped = Math.max(0, Math.min(inputRef.current.value.length, clamped));
        inputRef.current.selectionStart = reClamped;
        inputRef.current.selectionEnd = reClamped;
      }
    });
  };

  const performUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, -1));
    setInputVal(last.value);
    setCursorPos(last.cursor, last.value.length);
  };

  const findHistoryMatch = (query: string, direction: 'backward' | 'forward', startFromIdx: number): number => {
    if (commandHistory.length === 0) return -1;
    const q = query.toLowerCase();
    if (direction === 'backward') {
      const start = startFromIdx < 0 ? commandHistory.length - 1 : Math.min(startFromIdx, commandHistory.length - 1);
      for (let i = start; i >= 0; i--) {
        if (!q || commandHistory[i].toLowerCase().includes(q)) return i;
      }
    } else {
      const start = startFromIdx < 0 ? 0 : Math.max(0, startFromIdx);
      for (let i = start; i < commandHistory.length; i++) {
        if (!q || commandHistory[i].toLowerCase().includes(q)) return i;
      }
    }
    return -1;
  };

  const dispatchCtrlXChord = (keyLower: string, hasCtrlModifier: boolean): boolean => {
    if (!hasCtrlModifier && !ctrlXSticky) return false;
    if (keyLower === 'u') {
      performUndo();
      return true;
    }
    if (keyLower === 'e') {
      setOutputItems(prev => [
        ...prev,
        {
          id: `edit_${Date.now()}`,
          type: 'system',
          text: `📝 [$EDITOR] Editing buffer: "${inputVal || '(empty line)'}"`
        }
      ]);
      return true;
    }
    if (keyLower === 'v') {
      setOutputItems(prev => [
        ...prev,
        {
          id: `bashv_${Date.now()}`,
          type: 'system',
          text: 'GNU bash, version 5.2.21(1)-release (x86_64-pc-linux-gnu) — Jumbo-Linux Kids'
        }
      ]);
      return true;
    }
    return false;
  };

  const dispatchCtrlShortcut = (
    keyLower: string,
    rawKey: string,
    code: string,
    shiftKey: boolean,
    pos: number,
    endPos: number,
    usedStickyCtrl: boolean
  ): boolean => {
    if (keyLower === 'x') {
      setCtrlXPending(true);
      setCtrlXSticky(usedStickyCtrl);
      return true;
    }
    if (keyLower === 'a') {
      setCursorPos(0, inputVal.length);
      return true;
    }
    if (keyLower === 'e') {
      setCursorPos(inputVal.length, inputVal.length);
      return true;
    }
    if (keyLower === 'b') {
      setCursorPos(Math.max(0, pos - 1), inputVal.length);
      return true;
    }
    if (keyLower === 'f') {
      setCursorPos(Math.min(inputVal.length, pos + 1), inputVal.length);
      return true;
    }
    if (keyLower === 'd') {
      if (inputVal.length === 0) {
        setOutputItems(prev => [
          ...prev,
          { id: `eof_${Date.now()}`, type: 'system', text: 'logout (Ctrl+D on empty line — terminal stays ready for your next quest!)' }
        ]);
      } else if (pos < inputVal.length) {
        applyReadlineEdit(inputVal.slice(0, pos) + inputVal.slice(pos + 1), pos);
      }
      return true;
    }
    if (keyLower === 'h') {
      if (endPos > pos) {
        applyReadlineEdit(inputVal.slice(0, pos) + inputVal.slice(endPos), pos);
      } else if (pos > 0) {
        applyReadlineEdit(inputVal.slice(0, pos - 1) + inputVal.slice(pos), pos - 1);
      }
      return true;
    }
    if (keyLower === 'j' || keyLower === 'm') {
      handleRunCommand();
      return true;
    }
    if (keyLower === 'k') {
      const cut = inputVal.slice(pos);
      if (cut) setKillBuffer(cut);
      applyReadlineEdit(inputVal.slice(0, pos), pos);
      return true;
    }
    if (keyLower === 'u') {
      if (inputVal) setKillBuffer(inputVal);
      applyReadlineEdit('', 0);
      return true;
    }
    if (keyLower === 'w') {
      let start = pos;
      while (start > 0 && /\s/.test(inputVal[start - 1])) start--;
      while (start > 0 && /\S/.test(inputVal[start - 1])) start--;
      const cut = inputVal.slice(start, pos);
      if (cut) setKillBuffer(cut);
      applyReadlineEdit(inputVal.slice(0, start) + inputVal.slice(pos), start);
      return true;
    }
    if (keyLower === 'y') {
      if (killBuffer) {
        applyReadlineEdit(inputVal.slice(0, pos) + killBuffer + inputVal.slice(pos), pos + killBuffer.length);
      }
      return true;
    }
    if (keyLower === 't') {
      if (inputVal.length >= 2) {
        const swapEnd = pos === inputVal.length || pos === 0 ? Math.max(2, pos) : pos + 1;
        if (swapEnd >= 2 && swapEnd <= inputVal.length) {
          const i1 = swapEnd - 2;
          const i2 = swapEnd - 1;
          const swapped = inputVal.slice(0, i1) + inputVal[i2] + inputVal[i1] + inputVal.slice(swapEnd);
          applyReadlineEdit(swapped, swapEnd);
        }
      }
      return true;
    }
    if (rawKey === '_' || (shiftKey && (rawKey === '-' || code === 'Minus'))) {
      performUndo();
      return true;
    }
    if (keyLower === 'p') {
      navigateHistoryUp();
      return true;
    }
    if (keyLower === 'n') {
      navigateHistoryDown();
      return true;
    }
    if (keyLower === 'r') {
      setDraftInput(inputVal);
      setSearchMode('backward');
      setSearchQuery('');
      const idx = findHistoryMatch('', 'backward', commandHistory.length - 1);
      setSearchMatchIdx(idx);
      if (idx !== -1) {
        const matched = commandHistory[idx];
        setInputVal(matched);
        setCursorPos(matched.length, matched.length);
      }
      return true;
    }
    if (keyLower === 's') {
      setOutputPaused(prev => !prev);
      setDraftInput(inputVal);
      setSearchMode('forward');
      setSearchQuery('');
      const idx = findHistoryMatch('', 'forward', 0);
      setSearchMatchIdx(idx);
      if (idx !== -1) {
        const matched = commandHistory[idx];
        setInputVal(matched);
        setCursorPos(matched.length, matched.length);
      }
      return true;
    }
    if (keyLower === 'c') {
      setOutputItems(prev => [
        ...prev,
        {
          id: `canc_${Date.now()}`,
          type: 'command',
          text: `${inputVal}^C`,
          path: vfsState.currentPath
        }
      ]);
      setInputVal('');
      setCursorIndex(0);
      setHistoryIndex(-1);
      setDraftInput('');
      setOutputPaused(false);
      return true;
    }
    if (keyLower === 'l') {
      setOutputItems([]);
      return true;
    }
    return false;
  };

  const dispatchAltShortcut = (
    keyLower: string,
    rawKey: string,
    code: string,
    shiftKey: boolean,
    pos: number
  ): boolean => {
    if (keyLower === 'b') {
      setCursorPos(moveWordLeft(pos), inputVal.length);
      return true;
    }
    if (keyLower === 'f') {
      setCursorPos(moveWordRight(pos), inputVal.length);
      return true;
    }
    if (keyLower === 'd') {
      const endIdx = moveWordRight(pos);
      const cut = inputVal.slice(pos, endIdx);
      if (cut) setKillBuffer(cut);
      applyReadlineEdit(inputVal.slice(0, pos) + inputVal.slice(endIdx), pos);
      return true;
    }
    if (rawKey === 'Backspace') {
      const startIdx = moveWordLeft(pos);
      const cut = inputVal.slice(startIdx, pos);
      if (cut) setKillBuffer(cut);
      applyReadlineEdit(inputVal.slice(0, startIdx) + inputVal.slice(pos), startIdx);
      return true;
    }
    if (keyLower === 't') {
      const tokens = inputVal.match(/\S+/g);
      if (tokens && tokens.length >= 2) {
        const last = tokens[tokens.length - 1];
        const prevWord = tokens[tokens.length - 2];
        const lastIdx = inputVal.lastIndexOf(last);
        const prevIdx = inputVal.lastIndexOf(prevWord, lastIdx - 1);
        if (prevIdx !== -1 && lastIdx !== -1) {
          const between = inputVal.slice(prevIdx + prevWord.length, lastIdx);
          const nextVal =
            inputVal.slice(0, prevIdx) +
            last +
            between +
            prevWord +
            inputVal.slice(lastIdx + last.length);
          applyReadlineEdit(nextVal, lastIdx + prevWord.length);
        }
      }
      return true;
    }
    if (keyLower === 'u' || keyLower === 'l' || keyLower === 'c') {
      let startIdx = pos;
      while (startIdx < inputVal.length && !/[a-zA-Z0-9_]/.test(inputVal[startIdx])) startIdx++;
      let endIdx = startIdx;
      while (endIdx < inputVal.length && /[a-zA-Z0-9_]/.test(inputVal[endIdx])) endIdx++;
      if (endIdx > startIdx) {
        const word = inputVal.slice(startIdx, endIdx);
        const transformed =
          keyLower === 'u'
            ? word.toUpperCase()
            : keyLower === 'l'
            ? word.toLowerCase()
            : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        applyReadlineEdit(inputVal.slice(0, startIdx) + transformed + inputVal.slice(endIdx), endIdx);
      }
      return true;
    }
    if (rawKey === '.') {
      const lastCmd = commandHistory[commandHistory.length - 1];
      if (lastCmd) {
        const parts = lastCmd.trim().split(/\s+/);
        const lastArg = parts[parts.length - 1];
        if (lastArg) {
          applyReadlineEdit(inputVal.slice(0, pos) + lastArg + inputVal.slice(pos), pos + lastArg.length);
        }
      }
      return true;
    }
    if (rawKey === '?' || (shiftKey && code === 'Slash')) {
      handleTabCompletion();
      return true;
    }
    return false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const keyLower = e.key.toLowerCase();

    // Pure modifier keys must never cancel armed Ctrl/Alt or Ctrl+X chords
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') {
      return;
    }

    const effectiveCtrl = (e.ctrlKey || ctrlArmed) && !e.altKey;
    const effectiveAlt = (e.altKey || altArmed) && !e.ctrlKey;

    // Detect real typing
    if (
      e.key !== 'Enter' &&
      e.key !== 'Tab' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight'
    ) {
      setHasTypedManually(true);
      setKeystrokeCount(prev => prev + 1);
    }

    // Escape cancels any armed sticky modifiers cleanly
    if (e.key === 'Escape' && (ctrlArmed || altArmed || ctrlXPending)) {
      e.preventDefault();
      setCtrlArmed(false);
      setAltArmed(false);
      setCtrlXPending(false);
      setCtrlXSticky(false);
      return;
    }

    // Handle active Ctrl+X two-key chord first
    if (ctrlXPending) {
      setCtrlXPending(false);
      const handledChord = dispatchCtrlXChord(keyLower, e.ctrlKey || ctrlArmed);
      setCtrlXSticky(false);
      setCtrlArmed(false);
      if (handledChord) {
        e.preventDefault();
        return;
      }
    }

    // Cancel search or current command (Ctrl+G)
    if (effectiveCtrl && !effectiveAlt && keyLower === 'g') {
      e.preventDefault();
      setCtrlArmed(false);
      if (searchMode) {
        setSearchMode(null);
        setSearchQuery('');
        setSearchMatchIdx(-1);
        setInputVal(draftInput);
        setCursorPos(draftInput.length, draftInput.length);
      } else {
        setCtrlXPending(false);
        setCtrlXSticky(false);
        setInputVal('');
        setCursorIndex(0);
      }
      return;
    }

    // Interactive Ctrl+R / Ctrl+S history search handling
    if (searchMode) {
      if (effectiveCtrl && !effectiveAlt && keyLower === 'r') {
        e.preventDefault();
        setCtrlArmed(false);
        setSearchMode('backward');
        const nextIdx = findHistoryMatch(searchQuery, 'backward', searchMatchIdx > 0 ? searchMatchIdx - 1 : commandHistory.length - 1);
        if (nextIdx !== -1) {
          setSearchMatchIdx(nextIdx);
          const matched = commandHistory[nextIdx];
          setInputVal(matched);
          setCursorPos(matched.length, matched.length);
        }
        return;
      }
      if (effectiveCtrl && !effectiveAlt && keyLower === 's') {
        e.preventDefault();
        setCtrlArmed(false);
        setSearchMode('forward');
        const nextIdx = findHistoryMatch(searchQuery, 'forward', searchMatchIdx >= 0 ? searchMatchIdx + 1 : 0);
        if (nextIdx !== -1) {
          setSearchMatchIdx(nextIdx);
          const matched = commandHistory[nextIdx];
          setInputVal(matched);
          setCursorPos(matched.length, matched.length);
        }
        return;
      }
      if (e.key === 'Escape' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setSearchMode(null);
        setSearchQuery('');
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        const nextQ = searchQuery.slice(0, -1);
        setSearchQuery(nextQ);
        const matchIdx = findHistoryMatch(nextQ, searchMode, searchMode === 'backward' ? commandHistory.length - 1 : 0);
        setSearchMatchIdx(matchIdx);
        if (matchIdx !== -1) {
          const matched = commandHistory[matchIdx];
          setInputVal(matched);
          setCursorPos(matched.length, matched.length);
        }
        return;
      }
      if (e.key === 'Enter' || (effectiveCtrl && (keyLower === 'j' || keyLower === 'm'))) {
        e.preventDefault();
        setCtrlArmed(false);
        const cmdToExecute = searchMatchIdx !== -1 ? commandHistory[searchMatchIdx] : inputVal;
        setSearchMode(null);
        setSearchQuery('');
        setSearchMatchIdx(-1);
        handleRunCommand(cmdToExecute);
        return;
      }
      if (e.key.length === 1 && !effectiveCtrl && !effectiveAlt && !e.metaKey) {
        e.preventDefault();
        const nextQ = searchQuery + e.key;
        setSearchQuery(nextQ);
        const matchIdx = findHistoryMatch(nextQ, searchMode, searchMode === 'backward' ? commandHistory.length - 1 : 0);
        if (matchIdx !== -1) {
          setSearchMatchIdx(matchIdx);
          const matched = commandHistory[matchIdx];
          setInputVal(matched);
          setCursorPos(matched.length, matched.length);
        }
        return;
      }
    }

    const el = inputRef.current;
    const pos = el?.selectionStart ?? cursorIndex;
    const endPos = el?.selectionEnd ?? pos;

    // 4 Direction Arrows: Up/Down navigate history, Left/Right move cursor (or jump words with Ctrl/Alt)
    if (e.key === 'ArrowUp' && !e.shiftKey) {
      e.preventDefault();
      navigateHistoryUp();
      return;
    }
    if (e.key === 'ArrowDown' && !e.shiftKey) {
      e.preventDefault();
      navigateHistoryDown();
      return;
    }
    if (e.key === 'ArrowLeft' && !e.shiftKey) {
      if (effectiveCtrl || effectiveAlt) {
        e.preventDefault();
        setCursorPos(moveWordLeft(pos), inputVal.length);
        if (ctrlArmed) setCtrlArmed(false);
        if (altArmed) setAltArmed(false);
      } else {
        requestAnimationFrame(() => {
          if (inputRef.current) {
            setCursorIndex(inputRef.current.selectionStart ?? Math.max(0, pos - 1));
          }
        });
      }
      return;
    }
    if (e.key === 'ArrowRight' && !e.shiftKey) {
      if (effectiveCtrl || effectiveAlt) {
        e.preventDefault();
        setCursorPos(moveWordRight(pos), inputVal.length);
        if (ctrlArmed) setCtrlArmed(false);
        if (altArmed) setAltArmed(false);
      } else {
        requestAnimationFrame(() => {
          if (inputRef.current) {
            setCursorIndex(inputRef.current.selectionStart ?? Math.min(inputVal.length, pos + 1));
          }
        });
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      handleTabCompletion();
      return;
    }

    if (effectiveCtrl && !effectiveAlt) {
      const handled = dispatchCtrlShortcut(keyLower, e.key, e.code, e.shiftKey, pos, endPos, ctrlArmed);
      if (ctrlArmed) setCtrlArmed(false);
      if (handled) {
        e.preventDefault();
      }
      return;
    }

    if (effectiveAlt && !effectiveCtrl) {
      const handled = dispatchAltShortcut(keyLower, e.key, e.code, e.shiftKey, pos);
      if (altArmed) setAltArmed(false);
      if (handled) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'Enter') {
      if (e.shiftKey) {
        // Shift+Enter: Allow native newline insertion to test text wrapping down to next line
        return;
      }
      e.preventDefault();
      handleRunCommand();
    }
  };

  const handleTabCompletion = () => {
    const result = computeTabCompletion(inputVal, vfsState);

    if (result.matchCount === 1) {
      setInputVal(result.completedText);
      setCursorPos(result.completedText.length, result.completedText.length);
      setTabSuggestions([]);
      setHasTypedManually(true);
      playTabCompletionSound();
    } else if (result.matchCount > 1) {
      if (result.completedText !== inputVal) {
        setInputVal(result.completedText);
        setCursorPos(result.completedText.length, result.completedText.length);
      }
      setTabSuggestions(result.suggestions);
      playTabCompletionSound();

      // Display suggestions in the terminal output, exactly like Linux bash
      setOutputItems(prev => [
        ...prev,
        {
          id: `tab_cmd_${Date.now()}_${Math.random()}`,
          type: 'command',
          text: inputVal,
          path: vfsState.currentPath
        },
        {
          id: `tab_sugg_${Date.now()}_${Math.random()}`,
          type: 'system',
          text: result.suggestions.join('   ')
        }
      ]);
    } else {
      setTabSuggestions([]);
    }
  };

  const applySuggestion = (suggestion: string) => {
    const lastSpaceIdx = inputVal.lastIndexOf(' ');
    let nextVal = inputVal;
    if (lastSpaceIdx === -1) {
      const isDir = suggestion.endsWith('/');
      nextVal = suggestion + (isDir ? '' : ' ');
    } else {
      const lead = inputVal.slice(0, lastSpaceIdx + 1);
      const token = inputVal.slice(lastSpaceIdx + 1);
      const lastSlash = token.lastIndexOf('/');
      const dirPart = lastSlash !== -1 ? token.slice(0, lastSlash + 1) : '';
      const isDir = suggestion.endsWith('/');
      nextVal = lead + dirPart + suggestion + (isDir ? '' : ' ');
    }
    setInputVal(nextVal);
    setCursorPos(nextVal.length, nextVal.length);
    setTabSuggestions([]);
    setHasTypedManually(true);
    playTabCompletionSound();
  };

  const copyText = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1500);
  };

  const displayPromptPath = vfsState.currentPath.replace(/^\/home\/jumbo/, '~');

  return (
    <div className={`flex flex-col w-full max-w-full flex-1 min-h-0 rounded-none sm:rounded-2xl overflow-hidden border-t sm:border font-['JetBrains_Mono',monospace] text-sm bg-[#0F172A] text-slate-100 border-slate-800 sm:border-slate-700/80 shadow-md ${className}`}>
      {/* Terminal Titlebar (Minimalist & Sleek) */}
      <div className="px-2.5 sm:px-4 py-1.5 sm:py-2.5 flex items-center justify-between border-b select-none bg-slate-900/95 text-white border-slate-800 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#EA4335] inline-block" />
            <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#FBBC05] inline-block" />
            <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#34A853] inline-block" />
          </div>
          <span className="text-[11px] sm:text-xs font-bold tracking-wider uppercase ml-1 flex items-center gap-1.5 text-slate-300 truncate max-w-[170px] sm:max-w-none">
            <Terminal className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#34A853] shrink-0" />
            <span className="truncate">{effectiveBannerTitle}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => setShowHistoryDrawer(prev => !prev)}
            title="Display last 13 commands run (history)"
            className={`px-2 sm:px-2.5 py-0.5 sm:py-1 border rounded-lg text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 ${
              showHistoryDrawer
                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700 hover:text-white'
            }`}
          >
            <History className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400" />
            <span className="hidden xs:inline">History</span>
            <span className="px-1 py-0.2 rounded bg-slate-900/80 text-[9px] font-mono font-black text-amber-300">
              {commandHistory.length}/13
            </span>
          </button>
          <button
            onClick={() => setSoundOn(toggleSound())}
            title={soundOn ? 'Sound Effects Enabled (Click to Mute)' : 'Sound Effects Muted (Click to Enable)'}
            className={`p-1 sm:p-1.5 border rounded-lg text-xs cursor-pointer transition-colors ${
              soundOn 
                ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-amber-300 hover:text-amber-200' 
                : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-500 hover:text-slate-300'
            }`}
          >
            {soundOn ? <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <VolumeX className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
          </button>
          <button
            onClick={() => setOutputItems([])}
            title="Clear Terminal Output (clear)"
            className="px-2.5 sm:px-3 py-0.5 sm:py-1 bg-[#34A853] hover:bg-emerald-600 border border-emerald-500 rounded-lg text-[10px] sm:text-xs font-black text-white cursor-pointer transition-all flex items-center gap-1 shadow-sm active:scale-95"
          >
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Expandable Display of Last 13 Commands Run */}
      {showHistoryDrawer && (
        <div className="px-2.5 sm:px-4 py-2 bg-slate-950/95 border-b border-slate-800/90 text-slate-200 select-none animate-in slide-in-from-top-1 duration-150 shrink-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-amber-300">
                Command History (Last 13 Commands)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                Cycle with ↑ / ↓ arrow keys
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="text-[10px] font-bold text-slate-400 hover:text-white cursor-pointer px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700"
              >
                ✕ Close
              </button>
            </div>
          </div>

          {commandHistory.length === 0 ? (
            <div className="text-xs text-slate-400 py-1 italic">
              No commands run yet. Run commands in the shell to build your 13-command history!
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
              {commandHistory.map((cmdText, idx) => {
                const isSelected = historyIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setInputVal(cmdText);
                      setHistoryIndex(idx);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    title={`Click to load into terminal: "${cmdText}"`}
                    className={`px-2 py-1 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer shrink-0 flex items-center gap-1 active:scale-95 ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950 border-amber-300 font-black shadow-xs'
                        : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700/80 hover:border-amber-400/60'
                    }`}
                  >
                    <span className="text-[9px] font-black text-amber-400">#{idx + 1}</span>
                    <span className="truncate max-w-[120px] sm:max-w-[180px]">{cmdText}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Current Objective Banner on Terminal (Prominently reflects current task instruction + why, or followUpDone) */}
      {activeLevel && (
        <div className="px-2.5 sm:px-4 py-1.5 sm:py-2 bg-slate-900/95 border-b border-slate-800/90 flex flex-col xs:flex-row items-start xs:items-center justify-between gap-1.5 flex-nowrap overflow-hidden">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate">
            {currentPendingObjective ? (
              <>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] sm:text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center gap-1">
                  <Target className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-400" /> Goal:
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-100 truncate">
                  {currentPendingObjective.instruction || currentPendingObjective.description}
                </span>
                {currentPendingObjective.why && (
                  <span className="text-[10px] sm:text-[11px] text-amber-300/90 font-medium truncate hidden sm:inline border-l border-slate-700 pl-1.5" title={currentPendingObjective.why}>
                    💡 Why: {currentPendingObjective.why}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] sm:text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center gap-1">
                  <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-400" /> Done:
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-emerald-200 truncate">
                  {lastCompletedObjective?.followUpDone || '🎉 All mission tasks fulfilled! Great job!'}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end xs:self-auto">
            <button
              type="button"
              disabled={isAskingAI}
              onClick={() => {
                const goalText = currentPendingObjective
                  ? `Explain "${currentPendingObjective.commandToType || currentPendingObjective.instruction || currentPendingObjective.description}" simply`
                  : `Summarize what I learned in Mission ${activeLevel.levelNumber}`;
                void triggerTuxAI(goalText);
              }}
              title="Ask Tux AI (Prefers On-Device Gemini Nano, falls back to Cloud Gemini)"
              className="px-2 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/35 disabled:opacity-50 text-indigo-200 border border-indigo-400/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Sparkles className="w-2.5 h-2.5 text-indigo-300" />
              <span>{isAskingAI ? 'Thinking...' : 'Ask Tux'}</span>
            </button>
            <span className="text-[10px] sm:text-[11px] font-mono font-bold text-emerald-400">
              {completedObjectives.length}/{activeLevel.objectives.length} Done
            </span>
          </div>
        </div>
      )}

      {/* Terminal Output Area - Edge-to-edge and fills learning view */}
      <div 
        ref={outputContainerRef}
        onClick={triggerTerminalFocus}
        className="flex-1 p-2 sm:p-5 overflow-y-auto min-h-[160px] sm:min-h-[340px] md:min-h-[440px] space-y-1.5 sm:space-y-2 cursor-text select-text"
      >
        {outputItems.map((item, idx) => {
          if (item.type === 'command') {
            return (
              <div key={item.id} className="flex items-start gap-1.5 text-xs sm:text-sm font-bold w-full break-words">
                <span className="text-[#34A853] shrink-0 font-bold select-none">{promptName}</span>
                <span className="text-white break-words whitespace-pre-wrap font-bold flex-1 min-w-0">{item.text}</span>
              </div>
            );
          }

          return (
            <div 
              key={item.id} 
              className={`text-xs sm:text-sm whitespace-pre-wrap leading-relaxed relative group pl-3 border-l-2 font-medium break-words ${
                item.type === 'error'
                  ? 'border-red-500 text-red-300 bg-red-950/30 py-1.5 rounded-r-lg'
                  : item.type === 'success'
                  ? 'border-[#34A853] text-emerald-300 bg-emerald-950/30 py-1.5 rounded-r-lg'
                  : item.type === 'system'
                  ? 'border-[#FBBC05] text-amber-200 bg-amber-950/30 py-1.5 rounded-r-lg'
                  : 'border-slate-600 text-slate-200'
              }`}
            >
              {item.aiSource && (
                <div className="flex items-center gap-2 mb-1 pr-7">
                  <AIInferenceBadge source={item.aiSource} variant="dark" />
                </div>
              )}
              {item.text}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  copyText(item.text, idx);
                }}
                title="Copy output"
                className="absolute right-2 top-1 opacity-0 group-hover:opacity-100 p-1 bg-slate-800 border border-slate-700 rounded text-slate-300 hover:text-white transition-opacity cursor-pointer"
              >
                {copiedIndex === idx ? <Check className="w-3 h-3 text-[#34A853]" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          );
        })}

        {/* Interactive Tab Completion Pills (visible when multiple suggestions exist) */}
        {tabSuggestions.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap p-2 rounded-xl bg-slate-900/90 border border-amber-500/40 text-xs">
            <span className="text-[10px] uppercase font-bold text-amber-400 flex items-center gap-1 select-none">
              <Sparkles className="w-3 h-3 text-amber-400" /> Tab Suggestions:
            </span>
            {tabSuggestions.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  applySuggestion(item);
                  triggerTerminalFocus();
                }}
                className={`px-2 py-0.5 rounded-lg text-xs font-mono font-bold cursor-pointer border transition-colors ${
                  item.endsWith('/') 
                    ? 'bg-blue-900/50 hover:bg-blue-800 text-blue-200 border-blue-600/60'
                    : item.endsWith('.sh')
                      ? 'bg-emerald-900/50 hover:bg-emerald-800 text-emerald-200 border-emerald-600/60'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700 hover:border-amber-400'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        )}

        {/* Active Readline Chord / Sticky Modifier / Search Banner */}
        {(ctrlXPending || ctrlArmed || altArmed || searchMode || outputPaused || quickKeyHint) && (
          <div className="px-2.5 py-1 rounded-lg bg-indigo-950/80 border border-indigo-500/40 text-[11px] font-mono text-indigo-200 flex items-center justify-between gap-2">
            <span>
              {ctrlXPending
                ? '⌨️ Ctrl+X chord active — press U (Undo), E (Editor), or V (Bash version) • Ctrl+G to cancel'
                : ctrlArmed
                ? '⌨️ Ctrl active — press C, A, E, B, F, D, H, K, L, R, U, W, Y, X, ← or → (tap Ctrl again to cancel)'
                : altArmed
                ? '⌨️ Alt active — press B, F, D, T, U, L, C, ., ?, ← or → (tap Alt again to cancel)'
                : searchMode === 'backward'
                ? `(reverse-i-search)\`${searchQuery}\`: ${inputVal || '(type to match history, Enter to run, Ctrl+G to cancel)'}`
                : searchMode === 'forward'
                ? `(i-search)\`${searchQuery}\`: ${inputVal || '(type to search forward, Ctrl+G to cancel)'}`
                : quickKeyHint
                ? `💡 ${quickKeyHint}`
                : '⏸️ Output flow paused (Ctrl+S) — press Ctrl+S again or Ctrl+C to resume'}
            </span>
          </div>
        )}

        {/* Live Prompt Line with Auto-wrapping and Shift+Enter support */}
        <div 
          onClick={triggerTerminalFocus}
          className="flex items-start gap-1.5 text-xs sm:text-sm pt-2 cursor-pointer w-full"
        >
          <span className="text-[#34A853] shrink-0 font-bold select-none mt-1 sm:mt-1.5">{promptName}</span>

          <div 
            onClick={(e) => {
              e.stopPropagation();
              triggerTerminalFocus();
            }}
            className="flex-1 min-w-0 relative flex items-start px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl border transition-all cursor-text animate-input-blink-dark text-white border-blue-500/50 bg-slate-900/40"
          >
            <textarea
              ref={inputRef}
              autoFocus
              rows={1}
              value={inputVal}
              onChange={(e) => {
                const val = e.target.value;
                const nextPos = e.target.selectionStart ?? val.length;
                // Mobile soft-keyboard fallback for armed sticky Ctrl / Alt
                if ((ctrlArmed || altArmed || ctrlXPending) && val.length === inputVal.length + 1) {
                  const insertedIdx = Math.max(0, nextPos - 1);
                  const insertedChar = val[insertedIdx];
                  const charLower = insertedChar.toLowerCase();
                  if (ctrlXPending) {
                    setCtrlXPending(false);
                    const handled = dispatchCtrlXChord(charLower, true);
                    setCtrlXSticky(false);
                    setCtrlArmed(false);
                    if (handled) return;
                  } else if (ctrlArmed) {
                    const pos = Math.min(inputVal.length, insertedIdx);
                    const handled = charLower === 'g'
                      ? (() => {
                          setSearchMode(null);
                          setSearchQuery('');
                          setSearchMatchIdx(-1);
                          setInputVal('');
                          setCursorIndex(0);
                          return true;
                        })()
                      : dispatchCtrlShortcut(charLower, insertedChar, '', false, pos, pos, true);
                    setCtrlArmed(false);
                    if (handled) return;
                  } else if (altArmed) {
                    const pos = Math.min(inputVal.length, insertedIdx);
                    const handled = dispatchAltShortcut(charLower, insertedChar, '', false, pos);
                    setAltArmed(false);
                    if (handled) return;
                  }
                }
                setUndoStack(prev => [...prev.slice(-24), { value: inputVal, cursor: inputRef.current?.selectionStart ?? inputVal.length }]);
                setInputVal(val);
                setCursorIndex(nextPos);
                setHasTypedManually(true);
                setKeystrokeCount(prev => prev + 1);
              }}
              onSelect={(e) => {
                const target = e.currentTarget;
                setCursorIndex(target.selectionStart ?? target.value.length);
              }}
              onKeyUp={(e) => {
                const target = e.currentTarget;
                setCursorIndex(target.selectionStart ?? target.value.length);
              }}
              onClick={(e) => {
                const target = e.currentTarget;
                setCursorIndex(target.selectionStart ?? target.value.length);
              }}
              onKeyDown={handleKeyDown}
              placeholder={dynamicPlaceholder}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              className="w-full bg-transparent border-none outline-none text-white font-['JetBrains_Mono',monospace] font-bold text-xs sm:text-sm placeholder:text-slate-400 resize-none overflow-hidden whitespace-pre-wrap break-words leading-relaxed p-0 m-0"
              style={{ caretColor: '#4ADE80', minHeight: '1.4rem' }}
            />
            {/* Blinking block cursor on empty prompt (real caret inside textarea tracks movement when typing) */}
            {inputVal.length === 0 && (
              <span className="w-2 h-3.5 sm:w-2.5 sm:h-4 bg-[#34A853] animate-blink inline-block shrink-0 rounded-xs ml-1 shadow-xs mt-0.5 sm:mt-1 pointer-events-none" />
            )}
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              handleRunCommand();
              focusTerminalInput();
            }}
            disabled={!inputVal.trim()}
            className="p-2 rounded-xl bg-[#4285F4] hover:bg-blue-600 disabled:opacity-40 text-white transition-all border border-blue-500 active:scale-95 cursor-pointer shrink-0 mt-0.5"
            title="Execute (Enter) • Shift+Enter to wrap"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>

        <div ref={terminalEndRef} />
      </div>

      {/* Mild Linux Quick Keys Bar on Top of Terminal Status Details */}
      <div className="px-2 sm:px-3 py-1 bg-slate-900/90 border-t border-slate-800/80 flex items-center gap-1 sm:gap-1.5 overflow-x-auto scrollbar-none select-none shrink-0">
        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mr-0.5 shrink-0 hidden xs:inline">
          Keys:
        </span>
        {LINUX_SHORTCUT_KEYS.map((k) => {
          const isCtrlActive = k.id === 'ctrl' && ctrlArmed;
          const isAltActive = k.id === 'alt' && altArmed;
          return (
            <button
              key={k.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                handleQuickKey(k.id);
              }}
              aria-pressed={isCtrlActive || isAltActive || undefined}
              title={k.title}
              className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded font-mono text-[11px] sm:text-xs font-bold shrink-0 transition-all cursor-pointer shadow-2xs active:scale-95 border ${
                isCtrlActive
                  ? 'bg-[#4285F4] text-white border-blue-400 ring-2 ring-blue-400/40'
                  : isAltActive
                  ? 'bg-amber-600 text-white border-amber-400 ring-2 ring-amber-400/40'
                  : 'bg-slate-800/90 hover:bg-slate-700 active:bg-[#4285F4] text-slate-300 hover:text-white active:text-white border-slate-700/70 hover:border-slate-600'
              }`}
            >
              {k.label}
            </button>
          );
        })}
      </div>

      {/* Terminal Footer Status Bar: STUDENT, MISSION, XP & JUMBO-LINUX KIDS */}
      <div className="px-2 sm:px-4 py-2 border-t flex items-center justify-between gap-1.5 sm:gap-3 bg-slate-900/95 text-slate-300 border-slate-800 text-[10px] sm:text-xs font-bold tracking-wider select-none shrink-0 overflow-x-auto scrollbar-none whitespace-nowrap">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <span className="text-slate-400">STUDENT:</span>
          <span className="text-white flex items-center gap-1 font-extrabold uppercase">
            <span>{studentAvatar || '🐧'}</span>
            <span className="text-emerald-400">{promptName}</span>
          </span>
        </div>

        <span className="text-slate-600 shrink-0">|</span>

        <div className="flex items-center gap-1 text-amber-400 font-extrabold shrink-0">
          <span>MISSION {activeLevel ? activeLevel.levelNumber : 1}/{totalLevelsCount}</span>
        </div>

        <span className="text-slate-600 shrink-0">|</span>

        <div className="flex items-center gap-1 text-[#FBBC05] font-black shrink-0">
          <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#FBBC05] fill-[#FBBC05]" />
          <span>{studentXp} XP</span>
        </div>

        <span className="text-slate-600 shrink-0">|</span>

        <div className="text-slate-400 font-mono tracking-widest text-[9px] sm:text-[11px] uppercase shrink-0">
          JUMBO-LINUX KIDS
        </div>
      </div>
    </div>
  );
};
