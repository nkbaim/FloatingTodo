(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const STORE_KEY = 'floatingtodo.local.v1';
  const DEFAULT_POMODORO_MINUTES = 25;
  const MIN_POMODORO_MINUTES = 5;
  const MAX_POMODORO_MINUTES = 120;
  const TODAY_PLAN_CAPACITY_MINUTES = 180;
  const TODAY_PLAN_MAX_ITEMS = 5;
  const TODAY_PLAN_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;
  const POMODORO_TODO_WHEEL_ITEM_HEIGHT = 28;
  const normalizePomodoroMinutes = value => Math.max(
    MIN_POMODORO_MINUTES,
    Math.min(MAX_POMODORO_MINUTES, Math.round((Number(value) || DEFAULT_POMODORO_MINUTES) / 5) * 5)
  );
  const pomodoroNoises = ['none', 'forest', 'rain', 'thunder'];
  const pomodoroNoiseAliases = { white: 'forest', ocean: 'thunder' };
  const pomodoroNoiseSources = {
    forest: 'audio/forest.m4a',
    rain: 'audio/rain.m4a',
    thunder: 'audio/thunder.m4a'
  };
  const pad = value => String(value).padStart(2, '0');
  const nowISO = () => new Date().toISOString();
  const dateKey = dateLike => {
    const date = new Date(dateLike);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };
  const todayKey = () => dateKey(new Date());
  const makeID = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const themes = ['dark', 'light', 'dracula'];
  const themeAliases = {
    midnight: 'dark', graphite: 'dark', aurora: 'dark',
    paper: 'light', mist: 'light',
    'atom-one-dark': 'dracula', 'coral-tide': 'dracula'
  };
  const defaultShortcuts = {
    togglePanel: { key: ' ', code: 'Space', meta: true, shift: true, ctrl: false, alt: false },
    toggleInspo: { key: 'i', code: 'KeyI', meta: true, shift: true, ctrl: false, alt: false }
  };
  const defaults = {
    todos: [],
    mitTodos: [],
    inspirations: [],
    pomodoros: [],
    aiPlan: null,
    lastMigration: null,
    lastDailyPlanDate: null,
    reminderSync: { deletedItems: [], lastSyncedAt: null },
    settings: {
      theme: 'dark', showMit: true, doneDays: 0,
      pomodoroMinutes: DEFAULT_POMODORO_MINUTES, pomodoroNoise: 'none',
      reminderSyncEnabled: false,
      shortcuts: structuredClone(defaultShortcuts)
    }
  };

  const loadState = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!saved) return structuredClone(defaults);
      const settings = { ...defaults.settings, ...(saved.settings || {}) };
      settings.theme = themeAliases[settings.theme] || settings.theme;
      if (!themes.includes(settings.theme)) settings.theme = defaults.settings.theme;
      settings.pomodoroMinutes = normalizePomodoroMinutes(settings.pomodoroMinutes);
      settings.pomodoroNoise = pomodoroNoiseAliases[settings.pomodoroNoise] || settings.pomodoroNoise;
      if (!pomodoroNoises.includes(settings.pomodoroNoise)) settings.pomodoroNoise = 'none';
      settings.shortcuts = {
        togglePanel: { ...defaultShortcuts.togglePanel, ...(saved.settings?.shortcuts?.togglePanel || {}) },
        toggleInspo: { ...defaultShortcuts.toggleInspo, ...(saved.settings?.shortcuts?.toggleInspo || {}) }
      };
      return {
        ...structuredClone(defaults),
        ...saved,
        settings,
        todos: Array.isArray(saved.todos) ? saved.todos.map(todo => ({
          ...todo,
          updatedAt: todo.updatedAt || todo.createdAt || nowISO()
        })) : [],
        mitTodos: Array.isArray(saved.mitTodos) ? saved.mitTodos : [],
        inspirations: Array.isArray(saved.inspirations) ? saved.inspirations : [],
        pomodoros: Array.isArray(saved.pomodoros) ? saved.pomodoros : [],
        aiPlan: saved.aiPlan && typeof saved.aiPlan === 'object' ? saved.aiPlan : null,
        reminderSync: {
          deletedItems: Array.isArray(saved.reminderSync?.deletedItems) ? saved.reminderSync.deletedItems : [],
          lastSyncedAt: saved.reminderSync?.lastSyncedAt || null
        }
      };
    } catch {
      return structuredClone(defaults);
    }
  };

  let state = loadState();
  let panelOpen = false;
  let activeTab = 'all';
  let showDone = false;
  let inspirationTag = 'idea';
  let inspirationFilter = 'all';
  let calendarView = 'month';
  let calendarCategory = 'all';
  let calendarCursor = new Date();
  let draggedTodoID = null;
  let recordingShortcut = null;
  let pomodoroRemaining = state.settings.pomodoroMinutes * 60;
  let pomodoroRunning = false;
  let pomodoroEndsAt = null;
  let pomodoroTarget = null;
  let pomodoroMessage = '';
  let pomodoroInterval = null;
  let noiseAudio = null;
  let pomodoroTodoWheelItems = [];
  let pomodoroTodoWheelFrame = null;
  let pomodoroTodoWheelStepAt = 0;
  let deepSeekConfigured = false;
  let aiPendingAction = null;
  let aiPreviewGeneration = 0;
  let reminderAccessGranted = false;
  let reminderSyncTimer = null;
  let reminderSyncing = false;
  let reminderSyncQueued = false;

  const pomodoroTotalSeconds = () => state.settings.pomodoroMinutes * 60;

  const performAutoBackup = () => window.api.autoBackup(JSON.stringify({
    version: 1,
    exportedAt: nowISO(),
    ...state
  }, null, 2));

  const saveState = (syncReminders = true) => {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    performAutoBackup();
    if (syncReminders && state.settings.reminderSyncEnabled) scheduleReminderSync();
  };

  const touchTodo = todo => {
    if (todo) todo.updatedAt = nowISO();
  };

  function queueReminderDeletion(todo, detach = false) {
    if (!todo || (!state.settings.reminderSyncEnabled && !todo.appleReminderIdentifier)) return;
    state.reminderSync.deletedItems = state.reminderSync.deletedItems
      .filter(item => item.localID !== todo.id);
    state.reminderSync.deletedItems.push({
      localID: todo.id,
      identifier: todo.appleReminderIdentifier || '',
      deletedAt: nowISO()
    });
    if (detach) {
      delete todo.appleReminderIdentifier;
      delete todo.reminderLastSyncedAt;
      delete todo.reminderAllDay;
    }
  }

  function rememberReminderDeletion(todo) {
    queueReminderDeletion(todo);
  }

  function shouldSyncReminderTodo(todo) {
    const autoArchived = todo.done && (todo.doneType === 'partial' || todo.doneType === 'zero');
    const oldDailyPlan = todo.dailyPlanDate && todo.dailyPlanDate !== todayKey();
    return !autoArchived && !oldDailyPlan;
  }

  function prepareReminderSyncScope() {
    let detached = false;
    state.todos.forEach(todo => {
      if (shouldSyncReminderTodo(todo) || !todo.appleReminderIdentifier) return;
      queueReminderDeletion(todo, true);
      detached = true;
    });
    if (detached) saveState(false);
    return state.todos.filter(shouldSyncReminderTodo);
  }

  function mergeLegacyMitTodos(targetState) {
    const legacyTodos = Array.isArray(targetState.mitTodos) ? targetState.mitTodos : [];
    if (!legacyTodos.length) return false;
    legacyTodos.forEach(legacy => {
      const text = String(legacy.text || '').trim();
      if (!text) return;
      const existing = targetState.todos.find(todo => todo.id === legacy.id)
        || targetState.todos.find(todo => String(todo.text || '').trim() === text && !todo.done);
      if (existing) {
        existing.isMit = true;
        return;
      }
      targetState.todos.unshift({
        ...legacy,
        id: targetState.todos.some(todo => todo.id === legacy.id) ? makeID() : (legacy.id || makeID()),
        text,
        cat: legacy.cat === 'self' ? 'self' : 'work',
        progress: legacy.done ? 100 : (Number(legacy.progress) || 0),
        deadlineAt: legacy.deadlineAt || null,
        subtasks: Array.isArray(legacy.subtasks) ? legacy.subtasks : [],
        isMit: true,
        updatedAt: legacy.updatedAt || legacy.createdAt || nowISO()
      });
    });
    targetState.mitTodos = [];
    return true;
  }

  function migrateOldTasks() {
    const today = todayKey();
    let clearedOldMit = false;
    state.todos.forEach(todo => {
      if (todo.isMit && todo.done && dateKey(todo.doneAt || todo.createdAt) < today) {
        todo.isMit = false;
        clearedOldMit = true;
      }
    });
    if (state.lastMigration === today) {
      if (clearedOldMit) saveState();
      return;
    }

    const migrated = [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    state.todos.forEach(todo => {
      if (todo.done || !todo.createdAt || dateKey(todo.createdAt) >= today) return;
      const progress = Number(todo.progress) || 0;
      const isMit = Boolean(todo.isMit);
      todo.done = true;
      todo.doneAt = new Date(start.getTime() - 1000).toISOString();
      todo.doneType = progress > 0 ? 'partial' : 'zero';
      todo.isMit = false;
      touchTodo(todo);
      if (!todo.dailyPlanDate) {
        migrated.push({
          id: makeID(),
          text: todo.text,
          cat: todo.cat,
          done: false,
          progress,
          createdAt: start.toISOString(),
          doneAt: null,
          deadlineAt: todo.deadlineAt || null,
          subtasks: structuredClone(Array.isArray(todo.subtasks) ? todo.subtasks : []),
          isMit,
          migratedFrom: todo.createdAt,
          updatedAt: nowISO()
        });
      }
    });

    if (migrated.length) state.todos.unshift(...migrated);
    state.lastMigration = today;
    saveState();
  }

  function ensureDailyPlanTodo() {
    const today = todayKey();
    if (state.lastDailyPlanDate === today) return false;
    if (!state.todos.some(todo => todo.dailyPlanDate === today)) {
      const deadline = new Date();
      deadline.setHours(9, 30, 0, 0);
      state.todos.unshift({
        id: makeID(),
        text: '制定今日工作计划',
        cat: 'work',
        done: false,
        progress: 0,
        createdAt: nowISO(),
        doneAt: null,
        deadlineAt: deadline.toISOString(),
        subtasks: [],
        dailyPlanDate: today,
        updatedAt: nowISO()
      });
    }
    state.lastDailyPlanDate = today;
    saveState();
    return true;
  }

  function setPanelOpen(open) {
    panelOpen = open;
    document.body.classList.toggle('ft-collapsed', !open);
    $('#panel').setAttribute('aria-hidden', String(!open));
    $('#fab').setAttribute('aria-label', open ? '收起待办' : '展开待办');
    if (open) showDone = false;
    renderTodos();
    window.api.setPanelOpen(open);
    if (open && activeTab !== 'all') setTimeout(() => $('#todoInput').focus(), 60);
  }

  function visibleOverlay() {
    return $('.overlay.show');
  }

  function openOverlay(name) {
    $$('.overlay').forEach(overlay => {
      const show = overlay.id === `${name}Overlay`;
      overlay.classList.toggle('show', show);
      overlay.setAttribute('aria-hidden', String(!show));
    });
    window.__ftSetShellExpanded(true);
    if (name === 'inspiration') setTimeout(() => $('#inspirationInput').focus(), 80);
    if (name === 'pomodoro') {
      renderPomodoroTodoOptions();
      renderPomodoro();
    }
    if (name === 'calendar') renderCalendar();
  }

  function closeOverlay(name) {
    const overlay = $(`#${name}Overlay`);
    overlay?.classList.remove('show');
    overlay?.setAttribute('aria-hidden', 'true');
    if (name === 'ai') {
      aiPendingAction = null;
      aiPreviewGeneration += 1;
    }
    window.__ftSetShellExpanded(panelOpen);
  }

  function closeAll() {
    $$('.overlay').forEach(overlay => {
      overlay.classList.remove('show');
      overlay.setAttribute('aria-hidden', 'true');
    });
    if (panelOpen) setPanelOpen(false);
    else window.__ftSetShellExpanded(false);
  }

  function handleToggle(action) {
    if (action === 'togglePanel') {
      if (visibleOverlay()) closeAll();
      else setPanelOpen(!panelOpen);
    } else if (action === 'toggleInspo') {
      if ($('#inspirationOverlay').classList.contains('show')) closeOverlay('inspiration');
      else if (visibleOverlay()) closeAll();
      else openOverlay('inspiration');
    }
  }
  window.handleToggle = handleToggle;
  window.api.onGlobalShortcut(handleToggle);

  // Floating button: click toggles, drag moves the native window.
  (() => {
    const fab = $('#fab');
    let pointerID = null;
    let start = null;
    let base = null;
    let moved = false;
    let suppressClick = false;

    fab.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      pointerID = event.pointerId;
      start = { x: event.screenX, y: event.screenY };
      base = window.__ftGetDragBase();
      moved = false;
      fab.setPointerCapture?.(pointerID);
    });

    fab.addEventListener('pointermove', event => {
      if (pointerID !== event.pointerId || !start || !base) return;
      const dx = event.screenX - start.x;
      const dy = event.screenY - start.y;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        fab.classList.add('dragging');
      }
      if (moved) window.api.moveWin(base.x + dx, base.y + dy);
    });

    const endDrag = event => {
      if (pointerID !== event.pointerId) return;
      if (moved) {
        suppressClick = true;
        window.api.moveWinEnd();
        setTimeout(() => { suppressClick = false; }, 80);
      }
      fab.classList.remove('dragging');
      try { fab.releasePointerCapture?.(pointerID); } catch {}
      pointerID = null;
      start = null;
      base = null;
    };

    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);
    fab.addEventListener('click', () => {
      if (!suppressClick) setPanelOpen(!panelOpen);
    });
  })();

  function doneWithinRange(todo) {
    if (!todo.done) return false;
    const days = Number(state.settings.doneDays) || 0;
    if (days === 0 || !todo.doneAt) return true;
    return (Date.now() - new Date(todo.doneAt).getTime()) / 86400000 <= days;
  }

  function formatGroup(iso) {
    const day = new Date(iso);
    day.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const difference = Math.round((today - day) / 86400000);
    if (difference === 0) return '今天';
    if (difference === 1) return '昨天';
    if (difference > 1 && difference <= 7) return `${difference} 天前`;
    return `${day.getMonth() + 1}月${day.getDate()}日`;
  }

  function formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function formatDeadline(iso) {
    if (!iso) return '设置截止时间';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '设置截止时间';
    const prefix = dateKey(date) === todayKey() ? '今天' : `${date.getMonth() + 1}/${date.getDate()}`;
    return `${prefix} ${formatTime(iso)}`;
  }

  function deadlineInputValue(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function aiTimeContext() {
    const now = new Date();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区';
    return `当前本地时间：${now.toLocaleString('zh-CN', { hour12: false })}；时区：${timeZone}；ISO：${now.toISOString()}`;
  }

  function parseDeepSeekJSON(content) {
    const text = String(content || '').trim();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('DeepSeek 没有返回可识别的 JSON');
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('DeepSeek 返回格式不正确');
    return parsed;
  }

  async function callDeepSeekJSON(systemPrompt, userPrompt) {
    const content = await window.api.callDeepSeek([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]);
    return parseDeepSeekJSON(content);
  }

  function requireDeepSeek() {
    if (deepSeekConfigured) return true;
    openOverlay('settings');
    const status = $('#deepSeekStatus');
    status.classList.remove('success');
    status.textContent = '请先保存 DeepSeek API Key';
    setTimeout(() => {
      $('#deepSeekApiKey').scrollIntoView({ block: 'center' });
      $('#deepSeekApiKey').focus();
    }, 80);
    return false;
  }

  function beginAIPreview(title, subtitle, confirmLabel) {
    const generation = ++aiPreviewGeneration;
    aiPendingAction = null;
    $('#aiPreviewTitle').textContent = title;
    $('#aiPreviewSubtitle').textContent = subtitle;
    $('#aiLoading').classList.remove('hidden');
    $('#aiPreviewContent').classList.add('hidden');
    $('#aiPreviewContent').replaceChildren();
    $('#aiPreviewError').classList.add('hidden');
    $('#aiPreviewError').textContent = '';
    $('#aiConfirm').textContent = confirmLabel;
    $('#aiConfirm').disabled = true;
    openOverlay('ai');
    return generation;
  }

  function showAIPreview(generation, content, action) {
    if (generation !== aiPreviewGeneration) return;
    $('#aiLoading').classList.add('hidden');
    $('#aiPreviewError').classList.add('hidden');
    $('#aiPreviewContent').replaceChildren(content);
    $('#aiPreviewContent').classList.remove('hidden');
    aiPendingAction = action;
    $('#aiConfirm').disabled = false;
  }

  function showAIPreviewError(generation, error) {
    if (generation !== aiPreviewGeneration) return;
    $('#aiLoading').classList.add('hidden');
    $('#aiPreviewContent').classList.add('hidden');
    $('#aiPreviewError').textContent = error?.message || String(error || 'AI 请求失败');
    $('#aiPreviewError').classList.remove('hidden');
    $('#aiConfirm').disabled = true;
    aiPendingAction = null;
  }

  function makeAISummary(rows) {
    const grid = document.createElement('div');
    grid.className = 'ai-summary-grid';
    rows.forEach(([label, value]) => {
      const row = document.createElement('div');
      row.className = 'ai-summary-row';
      const name = document.createElement('span');
      name.textContent = label;
      const content = document.createElement('strong');
      content.textContent = value;
      row.append(name, content);
      grid.append(row);
    });
    return grid;
  }

  async function requestAIQuickAdd() {
    const input = $('#todoInput');
    const source = input.value.trim();
    if (!source || !requireDeepSeek()) return;
    const generation = beginAIPreview('AI 识别任务', '确认后添加到 Todo', '添加任务');
    try {
      const result = await callDeepSeekJSON(
        `你是 FloatingTodo 的任务解析器。${aiTimeContext()}。仅输出 JSON 对象，格式示例：{"title":"提交项目报告","category":"work","deadlineAt":"2026-07-18T15:00:00+08:00"}。title 删除日期时间等附加表达并保持简洁；category 只能是 work 或 self；只有用户表达了日期或时间时才设置 deadlineAt，否则为 null；相对日期必须按当前本地时间换算；仅有日期没有时刻时使用当天 18:00。`,
        `请解析这条任务：${source}`
      );
      const title = String(result.title || '').trim().slice(0, 120);
      if (!title) throw new Error('没有识别出任务标题');
      const categoryValue = String(result.category || '').toLowerCase();
      const category = ['self', 'personal', '个人'].includes(categoryValue) ? 'self' : 'work';
      const deadlineDate = result.deadlineAt ? new Date(result.deadlineAt) : null;
      const deadlineAt = deadlineDate && !Number.isNaN(deadlineDate.getTime()) ? deadlineDate.toISOString() : null;
      const preview = makeAISummary([
        ['任务', title],
        ['分类', category === 'work' ? '工作' : '个人'],
        ['截止时间', deadlineAt ? formatDeadline(deadlineAt) : '未设置']
      ]);
      showAIPreview(generation, preview, () => {
        state.todos.unshift({
          id: makeID(), text: title, cat: category, done: false,
          progress: 0, createdAt: nowISO(), doneAt: null,
          deadlineAt, subtasks: [], updatedAt: nowISO()
        });
        input.value = '';
        saveState();
        renderTodos();
        closeOverlay('ai');
      });
    } catch (error) {
      showAIPreviewError(generation, error);
    }
  }

  async function requestAISubtasks(scope, id) {
    const todo = taskFor(scope, id);
    if (!todo || todo.done || !requireDeepSeek()) return;
    const generation = beginAIPreview('AI 拆解子任务', todo.text, '添加子任务');
    try {
      const existing = (Array.isArray(todo.subtasks) ? todo.subtasks : []).map(item => item.text);
      const result = await callDeepSeekJSON(
        `你是任务拆解助手。仅输出 JSON 对象，格式：{"subtasks":["步骤一","步骤二"]}。生成 3–7 个简短、具体、可执行且有先后顺序的中文子任务；不要重复已有子任务；不要添加解释文字。`,
        `主任务：${todo.text}\n已有子任务：${existing.length ? existing.join('；') : '无'}`
      );
      const subtasks = [...new Set((Array.isArray(result.subtasks) ? result.subtasks : [])
        .map(item => String(item || '').trim().slice(0, 120))
        .filter(Boolean))].slice(0, 8);
      if (!subtasks.length) throw new Error('没有生成可用的子任务');

      const editor = document.createElement('div');
      editor.className = 'ai-subtask-editor';
      const list = document.createElement('div');
      list.className = 'ai-subtask-editor-list';
      const addRow = document.createElement('div');
      addRow.className = 'ai-subtask-add-row';
      const addInput = document.createElement('input');
      addInput.maxLength = 120;
      addInput.placeholder = '新增一个子任务…';
      const addButton = document.createElement('button');
      addButton.type = 'button';
      addButton.textContent = '＋ 添加';
      addRow.append(addInput, addButton);
      editor.append(list, addRow);

      const normalizedSubtasks = () => {
        const seen = new Set();
        return subtasks.flatMap(value => {
          const text = String(value || '').trim().slice(0, 120);
          const key = text.toLowerCase();
          if (!text || seen.has(key)) return [];
          seen.add(key);
          return [text];
        });
      };
      const syncConfirm = () => { $('#aiConfirm').disabled = normalizedSubtasks().length === 0; };
      const renderEditor = () => {
        list.replaceChildren();
        subtasks.forEach((text, index) => {
          const row = document.createElement('div');
          row.className = 'ai-subtask-edit-row';
          const input = document.createElement('input');
          input.maxLength = 120;
          input.value = text;
          input.setAttribute('aria-label', `子任务 ${index + 1}`);
          input.addEventListener('input', event => {
            subtasks[index] = event.target.value;
            syncConfirm();
          });
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.textContent = '×';
          remove.title = '删除这条子任务';
          remove.setAttribute('aria-label', `删除子任务 ${index + 1}`);
          remove.addEventListener('click', () => {
            subtasks.splice(index, 1);
            renderEditor();
          });
          row.append(input, remove);
          list.append(row);
        });
        syncConfirm();
      };
      const addSubtask = () => {
        const text = addInput.value.trim().slice(0, 120);
        if (!text) return addInput.focus();
        subtasks.push(text);
        addInput.value = '';
        renderEditor();
        addInput.focus();
      };
      addButton.addEventListener('click', addSubtask);
      addInput.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        addSubtask();
      });
      renderEditor();

      showAIPreview(generation, editor, () => {
        const finalSubtasks = normalizedSubtasks();
        if (!finalSubtasks.length) return;
        const current = taskFor(scope, id);
        if (!current || current.done) return closeOverlay('ai');
        if (!Array.isArray(current.subtasks)) current.subtasks = [];
        const currentTexts = new Set(current.subtasks.map(item => item.text.trim().toLowerCase()));
        finalSubtasks.forEach(text => {
          if (!currentTexts.has(text.toLowerCase())) {
            current.subtasks.push({ id: makeID(), text, done: false, createdAt: nowISO(), doneAt: null });
          }
        });
        saveState();
        renderScope(scope);
        closeOverlay('ai');
      });
      syncConfirm();
    } catch (error) {
      showAIPreviewError(generation, error);
    }
  }

  async function requestTodayAIPlan() {
    if (!requireDeepSeek()) return;
    const allPending = state.todos.filter(todo => !todo.done && !todo.dailyPlanDate);
    const planHorizon = Date.now() + TODAY_PLAN_HORIZON_MS;
    const pending = allPending.filter(todo => {
      if (!todo.deadlineAt) return true;
      const deadline = new Date(todo.deadlineAt).getTime();
      return Number.isNaN(deadline) || deadline < planHorizon;
    });
    const generation = beginAIPreview('生成今日工作计划', '按紧急程度、剩余工作量与 3 小时容量取舍', '应用计划');
    if (!pending.length) return showAIPreviewError(generation, new Error('未来 1 周内没有可安排的待办任务'));
    try {
      const tasks = [...pending].sort((left, right) => {
        const leftDeadline = left.deadlineAt ? new Date(left.deadlineAt).getTime() : Infinity;
        const rightDeadline = right.deadlineAt ? new Date(right.deadlineAt).getTime() : Infinity;
        return leftDeadline - rightDeadline;
      }).slice(0, 60).map(todo => ({
        id: todo.id,
        title: todo.text,
        category: todo.cat,
        isMostImportant: Boolean(todo.isMit),
        createdAt: todo.createdAt || null,
        deadlineAt: todo.deadlineAt || null,
        progress: Number(todo.progress) || 0,
        totalSubtasks: Array.isArray(todo.subtasks) ? todo.subtasks.length : 0,
        completedSubtasks: (Array.isArray(todo.subtasks) ? todo.subtasks : []).filter(item => item.done).length,
        remainingSubtasks: (Array.isArray(todo.subtasks) ? todo.subtasks : []).filter(item => !item.done).map(item => item.text)
      }));
      const result = await callDeepSeekJSON(
        `你是今日工作计划助手。${aiTimeContext()}。你的目标是做出可执行的取舍，不是摘要或重新列出所有待办。今日可分配的专注时间上限为 ${TODAY_PLAN_CAPACITY_MINUTES} 分钟。

选择规则：
1. 先判断紧急程度：逾期、今日到期 > 3 天内到期 > 7 天内到期 > 无截止时间。候选列表已排除截止时间在 1 周以后的任务。
2. isMostImportant=true 表示用户亲自标记的“最重要的事”，在紧急程度接近时优先安排。同时结合 progress、子任务数量和内容估算剩余工作量。已接近完成且能今日收尾的任务可适当提前。
3. 通常只选 2–4 项，最多 ${TODAY_PLAN_MAX_ITEMS} 项；不要为了凑数选入低紧急任务。如果候选任务多于今日容量，必须留一部分到今日计划之外。
4. focusMinutes 是今天实际投入的时间，不一定是完成整个任务所需时间。大任务只安排今天能完成的一个阶段。所有 focusMinutes 之和不得超过 ${TODAY_PLAN_CAPACITY_MINUTES}。
5. 任务按今日执行顺序排列；reason 必须说明入选的紧急性或今日价值，不要只复述标题。

只能使用提供的 id。仅输出 JSON 对象，格式：{"items":[{"id":"任务ID","focusMinutes":25,"reason":"安排原因"}]}。focusMinutes 必须是 5–120 之间且为 5 的倍数；reason 不超过 30 个汉字。`,
        `待办任务 JSON：${JSON.stringify(tasks)}`
      );
      const pendingMap = new Map(pending.map(todo => [todo.id, todo]));
      const seen = new Set();
      let allocatedMinutes = 0;
      const items = (Array.isArray(result.items) ? result.items : []).flatMap(item => {
        const id = String(item?.id || '');
        const todo = pendingMap.get(id);
        if (!todo || seen.has(id) || allocatedMinutes >= TODAY_PLAN_CAPACITY_MINUTES) return [];
        seen.add(id);
        const requestedMinutes = Math.max(5, Math.min(120, Math.round((Number(item.focusMinutes) || 25) / 5) * 5));
        const focusMinutes = Math.floor(Math.min(requestedMinutes, TODAY_PLAN_CAPACITY_MINUTES - allocatedMinutes) / 5) * 5;
        if (focusMinutes < 5) return [];
        allocatedMinutes += focusMinutes;
        return [{ todoId: id, focusMinutes, reason: String(item.reason || '').trim().slice(0, 60) }];
      }).slice(0, TODAY_PLAN_MAX_ITEMS);
      if (!items.length) throw new Error('没有生成可用的今日计划');
      allocatedMinutes = items.reduce((sum, item) => sum + item.focusMinutes, 0);
      const list = document.createElement('ol');
      list.className = 'ai-preview-list';
      items.forEach(item => {
        const todo = pendingMap.get(item.todoId);
        const row = document.createElement('li');
        row.className = 'ai-preview-item';
        const title = document.createElement('strong');
        title.textContent = todo.text;
        const detail = document.createElement('small');
        detail.textContent = `${item.focusMinutes} 分钟${item.reason ? ` · ${item.reason}` : ''}`;
        if (todo.deadlineAt) {
          const deadline = document.createElement('time');
          deadline.textContent = formatDeadline(todo.deadlineAt);
          title.append(deadline);
        }
        row.append(title, detail);
        list.append(row);
      });
      const preview = document.createElement('div');
      preview.append(makeAISummary([
        ['今日投入', `${allocatedMinutes} / ${TODAY_PLAN_CAPACITY_MINUTES} 分钟`],
        ['已选任务', `${items.length} 项`],
        ['暂缓任务', `${Math.max(0, allPending.length - items.length)} 项`]
      ]), list);
      showAIPreview(generation, preview, () => {
        state.aiPlan = { date: todayKey(), createdAt: nowISO(), items };
        saveState();
        renderAIPlan();
        closeOverlay('ai');
      });
    } catch (error) {
      showAIPreviewError(generation, error);
    }
  }

  function renderAIPlan() {
    const card = $('#aiPlanCard');
    const plan = state.aiPlan;
    const items = plan?.date === todayKey() && Array.isArray(plan.items)
      ? plan.items.flatMap(item => {
          const todo = state.todos.find(candidate => candidate.id === item.todoId);
          return todo ? [{ ...item, todo }] : [];
        })
      : [];
    card.classList.toggle('hidden', !items.length);
    if (!items.length) return;
    $('#aiPlanMeta').textContent = plan.createdAt ? `生成于 ${formatTime(plan.createdAt)}` : '';
    const list = $('#aiPlanList');
    list.replaceChildren();
    items.forEach(item => {
      const row = document.createElement('li');
      row.classList.toggle('done', item.todo.done);
      const title = document.createElement('strong');
      title.textContent = item.todo.text;
      const duration = document.createElement('span');
      duration.textContent = `${item.focusMinutes} 分钟`;
      row.append(title, duration);
      list.append(row);
    });
  }

  const isOverdue = todo => Boolean(todo.deadlineAt && !todo.done && new Date(todo.deadlineAt).getTime() < Date.now());
  const taskFor = (scope, id) => (scope === 'mit' ? state.mitTodos : state.todos).find(todo => todo.id === id);
  const renderScope = scope => {
    if (scope === 'mit') {
      renderMit();
      return;
    }
    renderMit();
    renderTodos();
  };

  function refreshOverdueIndicators() {
    $$('[data-todo-id][data-todo-scope]').forEach(row => {
      const todo = taskFor(row.dataset.todoScope, row.dataset.todoId);
      if (!todo) return;
      const overdue = isOverdue(todo);
      row.classList.toggle('overdue', overdue);
      row.querySelector('.deadline-button')?.classList.toggle('overdue', overdue);
    });
  }

  function makeDeadlineButton(todo, scope, container) {
    const button = document.createElement('button');
    button.className = `deadline-button ${todo.deadlineAt ? 'has-deadline' : ''} ${isOverdue(todo) ? 'overdue' : ''}`;
    button.type = 'button';
    button.disabled = todo.done;
    button.textContent = todo.deadlineAt ? `◷ ${formatDeadline(todo.deadlineAt)}` : '◷ 截止时间';
    button.title = todo.deadlineAt ? '修改或清除预计完成时间' : '设置预计完成时间';
    button.addEventListener('click', () => editDeadline(scope, todo.id, container));
    return button;
  }

  function editDeadline(scope, id, container) {
    const todo = taskFor(scope, id);
    if (!todo || todo.done) return;
    const existing = container.querySelector('.deadline-editor');
    if (existing) {
      existing.querySelector('input')?.focus();
      return;
    }
    $$('.deadline-editor').forEach(editor => editor.remove());

    const editor = document.createElement('div');
    editor.className = 'deadline-editor';
    const input = document.createElement('input');
    input.type = 'datetime-local';
    input.className = 'deadline-input';
    const suggested = new Date(Date.now() + 60 * 60 * 1000);
    suggested.setSeconds(0, 0);
    input.value = deadlineInputValue(todo.deadlineAt || suggested.toISOString());
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'deadline-editor-save';
    save.textContent = '保存';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'deadline-editor-clear';
    clear.textContent = '清除';
    clear.classList.toggle('hidden', !todo.deadlineAt);
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'deadline-editor-cancel';
    cancel.textContent = '×';
    cancel.title = '取消';
    editor.append(input, save, clear, cancel);
    container.firstElementChild.after(editor);
    input.focus();
    try { input.showPicker?.(); } catch {}

    const commit = () => {
      if (!input.value) return;
      todo.deadlineAt = new Date(input.value).toISOString();
      todo.reminderAllDay = false;
      touchTodo(todo);
      saveState();
      renderScope(scope);
    };
    save.addEventListener('click', commit);
    clear.addEventListener('click', () => {
      todo.deadlineAt = null;
      todo.reminderAllDay = false;
      touchTodo(todo);
      saveState();
      renderScope(scope);
    });
    cancel.addEventListener('click', () => editor.remove());
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') commit();
      if (event.key === 'Escape') editor.remove();
    });
  }

  function makeSubtaskButton(todo, scope, container) {
    const subtasks = Array.isArray(todo.subtasks) ? todo.subtasks : [];
    const done = subtasks.filter(subtask => subtask.done).length;
    const button = document.createElement('button');
    button.className = 'subtask-add';
    button.type = 'button';
    button.disabled = todo.done;
    button.textContent = subtasks.length ? `子 ${done}/${subtasks.length}` : '＋ 子任务';
    button.title = '添加子任务';
    button.addEventListener('click', () => showSubtaskInput(scope, todo.id, container));
    return button;
  }

  function makeAISubtaskButton(todo, scope) {
    const button = document.createElement('button');
    button.className = 'ai-subtask-button';
    button.type = 'button';
    button.disabled = todo.done;
    button.textContent = '✦';
    button.title = 'AI 自动拆解子任务';
    button.setAttribute('aria-label', 'AI 自动拆解子任务');
    button.addEventListener('click', () => requestAISubtasks(scope, todo.id));
    return button;
  }

  function editSubtaskText(scope, todoID, subtaskID, element) {
    const todo = taskFor(scope, todoID);
    const subtask = todo?.subtasks?.find(item => item.id === subtaskID);
    if (!todo || todo.done || !subtask) return;
    const input = document.createElement('input');
    input.className = 'inline-input';
    input.maxLength = 120;
    input.value = subtask.text;
    element.replaceWith(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = cancel => {
      if (finished) return;
      finished = true;
      const value = input.value.trim();
      if (!cancel && value) subtask.text = value;
      saveState();
      renderScope(scope);
    };
    input.addEventListener('blur', () => finish(false), { once: true });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') input.blur();
      if (event.key === 'Escape') finish(true);
    });
  }

  function appendSubtasks(container, todo, scope) {
    const subtasks = Array.isArray(todo.subtasks) ? todo.subtasks : [];
    if (!subtasks.length) return;
    const list = document.createElement('div');
    list.className = 'subtask-list';
    subtasks.forEach(subtask => {
      const row = document.createElement('div');
      row.className = `subtask-row ${subtask.done ? 'done' : ''}`;
      const check = document.createElement('button');
      check.className = 'check subtask-check';
      check.type = 'button';
      check.title = subtask.done ? '标记为未完成' : '标记为已完成';
      check.addEventListener('click', () => {
        subtask.done = !subtask.done;
        subtask.doneAt = subtask.done ? nowISO() : null;
        saveState();
        renderScope(scope);
      });
      const text = document.createElement('span');
      text.className = 'subtask-text';
      text.textContent = subtask.text;
      text.title = '双击编辑子任务';
      text.addEventListener('dblclick', () => editSubtaskText(scope, todo.id, subtask.id, text));
      const remove = document.createElement('button');
      remove.className = 'delete-mini';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = '删除子任务';
      remove.addEventListener('click', () => {
        todo.subtasks = subtasks.filter(item => item.id !== subtask.id);
        saveState();
        renderScope(scope);
      });
      row.append(check, text, remove);
      list.append(row);
    });
    container.append(list);
  }

  function showSubtaskInput(scope, id, container) {
    if (container.querySelector('.subtask-compose')) {
      container.querySelector('.subtask-compose input')?.focus();
      return;
    }
    const todo = taskFor(scope, id);
    if (!todo || todo.done) return;
    const compose = document.createElement('div');
    compose.className = 'subtask-compose';
    const input = document.createElement('input');
    input.maxLength = 120;
    input.placeholder = '输入子任务，按 Enter 添加';
    compose.append(input);
    container.append(compose);
    input.focus();
    let finished = false;
    const finish = save => {
      if (finished) return;
      finished = true;
      const text = input.value.trim();
      if (save && text) {
        if (!Array.isArray(todo.subtasks)) todo.subtasks = [];
        todo.subtasks.push({ id: makeID(), text, done: false, createdAt: nowISO(), doneAt: null });
        saveState();
        renderScope(scope);
      } else {
        compose.remove();
      }
    };
    input.addEventListener('blur', () => finish(Boolean(input.value.trim())), { once: true });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
  }

  function currentTodos() {
    const category = activeTab === 'all'
      ? state.todos
      : state.todos.filter(todo => todo.cat === activeTab);
    return showDone ? category : category.filter(todo => !todo.done);
  }

  function renderTodos() {
    const workPending = state.todos.filter(todo => todo.cat === 'work' && !todo.done).length;
    const selfPending = state.todos.filter(todo => todo.cat === 'self' && !todo.done).length;
    const doneCount = state.todos.filter(doneWithinRange).length;
    const pending = workPending + selfPending;

    $('#workCount').textContent = workPending;
    $('#selfCount').textContent = selfPending;
    $('#doneCount').textContent = doneCount;
    $('#allBadge').textContent = pending;
    $('#workBadge').textContent = workPending;
    $('#selfBadge').textContent = selfPending;
    $('#badge').textContent = pending > 99 ? '99+' : pending;
    $('#badge').classList.toggle('hidden', pending === 0);

    if (!state.todos.length) $('#headline').textContent = '暂无任务';
    else if (!pending) $('#headline').textContent = '全部完成 🎉';
    else $('#headline').innerHTML = `${workPending ? `<span class="blue">${workPending}</span> 工作&nbsp;` : ''}${selfPending ? `<span class="orange">${selfPending}</span> 个人` : ''}`;

    const categoryTodos = activeTab === 'all' ? state.todos : state.todos.filter(todo => todo.cat === activeTab);
    const currentPending = categoryTodos.filter(todo => !todo.done).length;
    const currentDone = categoryTodos.filter(todo => todo.done).length;
    $('#footerInfo').textContent = `${currentPending} 项待办 · ${currentDone} 项已完成`;
    $('#toggleDone').classList.toggle('hidden', currentDone === 0);
    $('#toggleDone').textContent = showDone ? '收起已完成' : '展开已完成';
    renderPomodoroTodoOptions();
    renderAIPlan();

    const list = $('#todoList');
    list.replaceChildren();
    const todos = currentTodos();
    if (!todos.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `<strong>☷</strong><span>${categoryTodos.length ? '已完成任务已收起' : '暂无任务'}</span>`;
      list.append(empty);
      return;
    }

    const groups = new Map();
    todos.forEach(todo => {
      const key = dateKey(todo.createdAt || new Date());
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(todo);
    });

    [...groups.keys()].sort((a, b) => b.localeCompare(a)).forEach(key => {
      const title = document.createElement('div');
      title.className = 'group-title';
      title.textContent = formatGroup(groups.get(key)[0].createdAt);
      list.append(title);

      groups.get(key)
        .map((todo, index) => ({ todo, index }))
        .sort((a, b) => Number(a.todo.done) - Number(b.todo.done) || a.index - b.index)
        .forEach(({ todo }) => list.append(makeTodoElement(todo)));
    });
  }

  function makeTodoElement(todo) {
    const block = document.createElement('div');
    block.className = 'todo-block';
    block.dataset.id = todo.id;
    const row = document.createElement('div');
    row.className = `todo-item ${todo.cat} ${todo.done ? 'done' : ''} ${todo.migratedFrom ? 'migrated' : ''} ${isOverdue(todo) ? 'overdue' : ''}`;
    row.dataset.id = todo.id;
    row.dataset.todoId = todo.id;
    row.dataset.todoScope = 'todo';

    const handle = document.createElement('span');
    handle.className = 'drag-handle';
    handle.textContent = todo.done ? '' : '⠿';
    if (!todo.done) {
      row.draggable = true;
      row.addEventListener('dragstart', event => {
        draggedTodoID = todo.id;
        event.dataTransfer.effectAllowed = 'move';
        row.classList.add('dragging');
      });
      row.addEventListener('dragover', event => {
        event.preventDefault();
        row.classList.add('drag-over');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('dragend', () => {
        draggedTodoID = null;
        row.classList.remove('dragging');
        $$('.drag-over').forEach(item => item.classList.remove('drag-over'));
      });
      row.addEventListener('drop', event => {
        event.preventDefault();
        row.classList.remove('drag-over');
        reorderTodo(draggedTodoID, todo.id);
      });
    }

    const dot = document.createElement('span');
    dot.className = `category-dot ${todo.cat}`;
    const check = document.createElement('button');
    check.className = 'check';
    check.type = 'button';
    check.title = todo.done ? '标记为未完成' : '标记为已完成';
    check.addEventListener('click', () => toggleTodo(todo.id));

    const text = document.createElement('span');
    text.className = 'todo-text';
    text.textContent = todo.text;
    text.title = '双击编辑';
    text.addEventListener('dblclick', () => editTodoText(todo.id, text));

    const content = document.createElement('div');
    content.className = 'todo-content';
    const meta = document.createElement('div');
    meta.className = 'todo-meta';
    const created = document.createElement('span');
    created.className = 'todo-time';
    created.textContent = `创建 ${formatTime(todo.createdAt)}`;
    meta.append(created, makeDeadlineButton(todo, 'todo', block));
    content.append(text, meta);

    const progress = document.createElement('button');
    progress.className = `progress-button ${Number(todo.progress) > 0 ? 'has-progress' : ''}`;
    progress.type = 'button';
    progress.textContent = todo.done ? '✓' : Number(todo.progress) > 0 ? `${todo.progress}%` : '%';
    progress.disabled = todo.done;
    progress.addEventListener('click', () => editProgress(todo.id, progress));

    const mitToggle = document.createElement('button');
    mitToggle.className = `mit-toggle ${todo.isMit ? 'active' : ''}`;
    mitToggle.type = 'button';
    mitToggle.textContent = '★';
    mitToggle.title = todo.isMit ? '移出最重要的事' : '设为最重要的事';
    mitToggle.setAttribute('aria-label', mitToggle.title);
    mitToggle.addEventListener('click', () => {
      todo.isMit = !todo.isMit;
      saveState();
      renderMit();
      renderTodos();
    });

    const aiSubtask = makeAISubtaskButton(todo, 'todo');
    const addSubtask = makeSubtaskButton(todo, 'todo', block);
    const remove = document.createElement('button');
    remove.className = 'delete-mini';
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '删除';
    remove.addEventListener('click', () => deleteTodo(todo.id));

    row.append(handle, dot, check, content, progress, mitToggle, aiSubtask, addSubtask, remove);
    block.append(row);
    appendSubtasks(block, todo, 'todo');
    return block;
  }

  function addTodo() {
    const input = $('#todoInput');
    const text = input.value.trim().slice(0, 120);
    if (!text || activeTab === 'all') return;
    state.todos.unshift({
      id: makeID(), text, cat: activeTab, done: false,
      progress: 0, createdAt: nowISO(), doneAt: null,
      deadlineAt: null, subtasks: [], updatedAt: nowISO()
    });
    input.value = '';
    saveState();
    renderTodos();
  }

  function toggleTodo(id) {
    const todo = state.todos.find(item => item.id === id);
    if (!todo) return;
    todo.done = !todo.done;
    todo.doneAt = todo.done ? nowISO() : null;
    todo.doneType = '';
    if (todo.done) todo.progress = 100;
    else if (todo.progress === 100) todo.progress = 0;
    touchTodo(todo);
    saveState();
    renderMit();
    renderTodos();
  }

  function deleteTodo(id) {
    const todo = state.todos.find(item => item.id === id);
    rememberReminderDeletion(todo);
    state.todos = state.todos.filter(todo => todo.id !== id);
    saveState();
    renderMit();
    renderTodos();
  }

  function reorderTodo(sourceID, targetID) {
    if (!sourceID || sourceID === targetID) return;
    const sourceIndex = state.todos.findIndex(todo => todo.id === sourceID);
    const targetIndex = state.todos.findIndex(todo => todo.id === targetID);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const [source] = state.todos.splice(sourceIndex, 1);
    const adjustedTarget = state.todos.findIndex(todo => todo.id === targetID);
    state.todos.splice(adjustedTarget + 1, 0, source);
    saveState();
    renderMit();
    renderTodos();
  }

  function editTodoText(id, element) {
    const todo = state.todos.find(item => item.id === id);
    if (!todo || todo.done) return;
    const input = document.createElement('input');
    input.className = 'inline-input';
    input.value = todo.text;
    element.replaceWith(input);
    input.focus();
    input.select();
    const finish = cancel => {
      const value = input.value.trim();
      if (!cancel && value && value !== todo.text) {
        todo.text = value;
        touchTodo(todo);
      }
      saveState();
      renderMit();
      renderTodos();
    };
    input.addEventListener('blur', () => finish(false), { once: true });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') input.blur();
      if (event.key === 'Escape') finish(true);
    });
  }

  function editProgress(id, element) {
    const todo = state.todos.find(item => item.id === id);
    if (!todo || todo.done) return;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '100';
    input.className = 'inline-input progress-input';
    input.value = Number(todo.progress) || '';
    element.replaceWith(input);
    input.focus();
    const finish = () => {
      const value = Math.max(0, Math.min(100, Number(input.value) || 0));
      todo.progress = value;
      if (value === 100) {
        todo.done = true;
        todo.doneAt = nowISO();
        touchTodo(todo);
      }
      saveState();
      renderMit();
      renderTodos();
    };
    input.addEventListener('blur', finish, { once: true });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === 'Escape') input.blur();
    });
  }

  function selectTab(tab) {
    activeTab = tab;
    $$('.tab').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
    if (tab === 'all') {
      $('#todoInput').placeholder = '一句话添加任务，AI 识别分类和时间…';
      $('#addTodo').className = 'add-button work hidden';
    } else {
      $('#todoInput').placeholder = tab === 'work' ? '添加工作任务…' : '添加个人任务…';
      $('#addTodo').className = `add-button ${tab}`;
    }
    setTimeout(() => $('#todoInput').focus(), 40);
    renderTodos();
  }

  function renderMit() {
    const list = $('#mitList');
    list.replaceChildren();
    state.todos.filter(todo => todo.isMit).forEach(todo => {
      const block = document.createElement('div');
      block.className = 'mit-block';
      block.dataset.id = todo.id;
      const row = document.createElement('div');
      row.className = `mit-item ${todo.done ? 'done' : ''} ${isOverdue(todo) ? 'overdue' : ''}`;
      row.dataset.todoId = todo.id;
      row.dataset.todoScope = 'mitTodo';
      const check = document.createElement('button');
      check.className = 'check';
      check.type = 'button';
      check.addEventListener('click', () => {
        toggleTodo(todo.id);
      });
      const content = document.createElement('div');
      content.className = 'mit-content';
      const text = document.createElement('span');
      text.className = 'mit-text';
      text.textContent = todo.text;
      const meta = document.createElement('div');
      meta.className = 'todo-meta';
      meta.append(makeDeadlineButton(todo, 'mitTodo', block));
      content.append(text, meta);
      const aiSubtask = makeAISubtaskButton(todo, 'mitTodo');
      const addSubtask = makeSubtaskButton(todo, 'mitTodo', block);
      const remove = document.createElement('button');
      remove.className = 'delete-mini';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = '移出最重要的事';
      remove.addEventListener('click', () => {
        todo.isMit = false;
        saveState();
        renderMit();
        renderTodos();
      });
      row.append(check, content, aiSubtask, addSubtask, remove);
      block.append(row);
      appendSubtasks(block, todo, 'mitTodo');
      list.append(block);
    });
    renderPomodoroTodoOptions();
  }

  function addMit() {
    const input = $('#mitInput');
    const text = input.value.trim();
    if (!text) return;
    const existing = state.todos.find(todo => !todo.done && todo.text.trim() === text);
    if (existing) existing.isMit = true;
    else {
      state.todos.unshift({
        id: makeID(), text, cat: activeTab === 'self' ? 'self' : 'work', done: false,
        progress: 0, createdAt: nowISO(), doneAt: null,
        deadlineAt: null, subtasks: [], isMit: true, updatedAt: nowISO()
      });
    }
    input.value = '';
    input.style.height = 'auto';
    saveState();
    renderMit();
    renderTodos();
  }

  function pomodoroIsActive() {
    return pomodoroRunning || pomodoroRemaining < pomodoroTotalSeconds();
  }

  function setPomodoroTodoWheelIndex(index, align = false) {
    if (!pomodoroTodoWheelItems.length) return;
    const bounded = Math.max(0, Math.min(pomodoroTodoWheelItems.length - 1, index));
    const item = pomodoroTodoWheelItems[bounded];
    const select = $('#pomodoroTodo');
    const wheel = $('#pomodoroTodoWheel');
    select.value = item.value;
    $$('#pomodoroTodoWheelList .pomodoro-task-wheel-item').forEach((button, buttonIndex) => {
      const active = buttonIndex === bounded;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    wheel.setAttribute('aria-activedescendant', `pomodoro-todo-option-${bounded}`);
    if (align) wheel.scrollTo({ top: bounded * POMODORO_TODO_WHEEL_ITEM_HEIGHT, behavior: 'smooth' });
  }

  function renderPomodoroTodoWheel(selectedValue) {
    const list = $('#pomodoroTodoWheelList');
    const wheel = $('#pomodoroTodoWheel');
    list.replaceChildren();
    pomodoroTodoWheelItems.forEach((item, index) => {
      const button = document.createElement('button');
      button.id = `pomodoro-todo-option-${index}`;
      button.className = 'pomodoro-task-wheel-item';
      button.type = 'button';
      button.setAttribute('role', 'option');
      const text = document.createElement('span');
      text.textContent = item.text;
      const group = document.createElement('small');
      group.textContent = item.group;
      button.append(text, group);
      button.addEventListener('click', () => {
        if (!pomodoroIsActive()) setPomodoroTodoWheelIndex(index, true);
      });
      list.append(button);
    });
    const selectedIndex = Math.max(0, pomodoroTodoWheelItems.findIndex(item => item.value === selectedValue));
    setPomodoroTodoWheelIndex(selectedIndex);
    requestAnimationFrame(() => { wheel.scrollTop = selectedIndex * POMODORO_TODO_WHEEL_ITEM_HEIGHT; });
  }

  function renderPomodoroTodoOptions() {
    const select = $('#pomodoroTodo');
    if (!select || pomodoroIsActive()) {
      if (select) select.disabled = pomodoroIsActive();
      return;
    }
    const previous = select.value;
    select.replaceChildren(new Option('不关联 Todo', ''));
    pomodoroTodoWheelItems = [{ value: '', text: '不关联 Todo', group: '自由专注' }];
    const appendGroup = (label, todos, scope) => {
      if (!todos.length) return;
      const group = document.createElement('optgroup');
      group.label = label;
      todos.forEach(todo => {
        const value = `${scope}:${todo.id}`;
        group.append(new Option(todo.text, value));
        pomodoroTodoWheelItems.push({ value, text: todo.text, group: label });
      });
      select.append(group);
    };
    appendGroup('最重要的事', state.todos.filter(todo => todo.isMit && !todo.done), 'todo');
    appendGroup('待办事项', state.todos.filter(todo => !todo.isMit && !todo.done), 'todo');
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
    select.disabled = false;
    renderPomodoroTodoWheel(select.value);
  }

  function selectedPomodoroTarget() {
    const [scope, id] = $('#pomodoroTodo').value.split(':');
    if (!id) return null;
    const todos = scope === 'mit' ? state.mitTodos : state.todos;
    const todo = todos.find(item => item.id === id);
    return todo ? { scope, id: todo.id, text: todo.text } : null;
  }

  function renderPomodoroStats() {
    const today = state.pomodoros.filter(item => dateKey(item.completedAt) === todayKey());
    $('#todayPomodoros').textContent = today.length;
    $('#todayFocusMinutes').textContent = today.reduce((sum, item) => sum + (Number(item.durationMinutes) || 25), 0);
    $('#totalPomodoros').textContent = state.pomodoros.length;

    const history = $('#pomodoroHistory');
    history.replaceChildren();
    if (!state.pomodoros.length) {
      const empty = document.createElement('div');
      empty.className = 'pomodoro-history-empty';
      empty.textContent = '完成第一个番茄后会显示在这里';
      history.append(empty);
      return;
    }
    state.pomodoros.slice(0, 6).forEach(item => {
      const row = document.createElement('div');
      row.className = 'pomodoro-history-row';
      const title = document.createElement('strong');
      title.textContent = item.todoText || '未关联 Todo';
      const time = document.createElement('time');
      time.textContent = new Date(item.completedAt).toLocaleString('zh-CN', {
        month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      const duration = document.createElement('span');
      duration.textContent = `${Number(item.durationMinutes) || 25} 分钟`;
      row.append(title, time, duration);
      history.append(row);
    });
  }

  function renderPomodoro() {
    const totalSeconds = pomodoroTotalSeconds();
    const active = pomodoroIsActive();
    const minutes = Math.floor(pomodoroRemaining / 60);
    const seconds = pomodoroRemaining % 60;
    $('#pomodoroTime').textContent = `${pad(minutes)}:${pad(seconds)}`;
    const progress = (totalSeconds - pomodoroRemaining) / totalSeconds * 100;
    $('#pomodoroRing').style.setProperty('--pomodoro-progress', `${progress}%`);
    $('#pomodoroDurationLabel').textContent = `${state.settings.pomodoroMinutes} 分钟`;
    $('#pomodoroDuration').value = state.settings.pomodoroMinutes;
    $('#pomodoroDuration').style.setProperty('--duration-progress', `${(state.settings.pomodoroMinutes - MIN_POMODORO_MINUTES) / (MAX_POMODORO_MINUTES - MIN_POMODORO_MINUTES) * 100}%`);
    $('#pomodoroDuration').disabled = active;
    $('.pomodoro-duration-slider').classList.toggle('disabled', active);
    $('#pomodoroStart').textContent = pomodoroRunning
      ? '暂停'
      : pomodoroRemaining < totalSeconds ? '继续专注' : '开始专注';
    $('#pomodoroReset').disabled = !active;
    $('#pomodoroTodo').disabled = active;
    $('#pomodoroTodoWheel').classList.toggle('disabled', active);
    $('#pomodoroTodoWheel').tabIndex = active ? -1 : 0;
    $$('#pomodoroTodoWheelList .pomodoro-task-wheel-item').forEach(button => { button.disabled = active; });
    $('#pomodoroStatus').textContent = pomodoroMessage || (pomodoroRunning
      ? `正在专注${pomodoroTarget ? ` · ${pomodoroTarget.text}` : ''}`
      : pomodoroRemaining < totalSeconds ? '已暂停' : '准备好后开始专注');
    $$('#pomodoroNoises button').forEach(button => {
      button.classList.toggle('active', button.dataset.noise === state.settings.pomodoroNoise);
    });
  }

  function stopPomodoroNoise() {
    if (!noiseAudio) return;
    noiseAudio.pause();
    noiseAudio.currentTime = 0;
    noiseAudio = null;
  }

  async function startPomodoroNoise() {
    stopPomodoroNoise();
    const type = state.settings.pomodoroNoise;
    const source = pomodoroNoiseSources[type];
    if (!pomodoroRunning || !source) return;
    const audio = new Audio(source);
    audio.loop = true;
    audio.volume = 1;
    noiseAudio = audio;
    try {
      await audio.play();
      if (!pomodoroRunning || noiseAudio !== audio) audio.pause();
    } catch {
      if (noiseAudio === audio) {
        noiseAudio = null;
        pomodoroMessage = '背景声音无法播放';
        renderPomodoro();
      }
    }
  }

  function clearPomodoroInterval() {
    if (pomodoroInterval) clearInterval(pomodoroInterval);
    pomodoroInterval = null;
  }

  function completePomodoro() {
    const completedMinutes = state.settings.pomodoroMinutes;
    clearPomodoroInterval();
    stopPomodoroNoise();
    state.pomodoros.unshift({
      id: makeID(),
      todoId: pomodoroTarget?.id || null,
      todoScope: pomodoroTarget?.scope || null,
      todoText: pomodoroTarget?.text || '',
      durationMinutes: completedMinutes,
      completedAt: nowISO()
    });
    pomodoroRunning = false;
    pomodoroEndsAt = null;
    pomodoroRemaining = pomodoroTotalSeconds();
    pomodoroMessage = `已完成 1 个番茄${pomodoroTarget ? ` · ${pomodoroTarget.text}` : ''}`;
    pomodoroTarget = null;
    saveState();
    renderPomodoroTodoOptions();
    renderPomodoroStats();
    renderPomodoro();
  }

  function updatePomodoroTimer() {
    if (!pomodoroRunning) return;
    pomodoroRemaining = Math.max(0, Math.ceil((pomodoroEndsAt - Date.now()) / 1000));
    if (pomodoroRemaining === 0) completePomodoro();
    else renderPomodoro();
  }

  function startPomodoro() {
    if (pomodoroRunning) {
      updatePomodoroTimer();
      pomodoroRunning = false;
      pomodoroEndsAt = null;
      clearPomodoroInterval();
      stopPomodoroNoise();
      renderPomodoro();
      return;
    }
    if (pomodoroRemaining === pomodoroTotalSeconds()) pomodoroTarget = selectedPomodoroTarget();
    pomodoroMessage = '';
    pomodoroRunning = true;
    pomodoroEndsAt = Date.now() + pomodoroRemaining * 1000;
    clearPomodoroInterval();
    pomodoroInterval = setInterval(updatePomodoroTimer, 500);
    void startPomodoroNoise();
    renderPomodoro();
  }

  function resetPomodoro() {
    clearPomodoroInterval();
    stopPomodoroNoise();
    pomodoroRemaining = pomodoroTotalSeconds();
    pomodoroRunning = false;
    pomodoroEndsAt = null;
    pomodoroTarget = null;
    pomodoroMessage = '';
    renderPomodoroTodoOptions();
    renderPomodoro();
  }

  function setPomodoroDuration(value, persist = false) {
    if (pomodoroIsActive()) return;
    state.settings.pomodoroMinutes = normalizePomodoroMinutes(value);
    pomodoroRemaining = pomodoroTotalSeconds();
    pomodoroMessage = '';
    if (persist) saveState();
    renderPomodoro();
  }

  const inspirationLabels = { idea: '💡 想法', product: '🚀 产品', life: '🌱 生活', other: '✦ 其他' };

  function addInspiration() {
    const input = $('#inspirationInput');
    const text = input.value.trim();
    if (!text) return;
    state.inspirations.unshift({ id: makeID(), text, tag: inspirationTag, createdAt: nowISO() });
    input.value = '';
    saveState();
    renderInspirations();
  }

  function renderInspirations() {
    const query = $('#inspirationSearch').value.trim().toLowerCase();
    const filtered = state.inspirations.filter(item =>
      (inspirationFilter === 'all' || item.tag === inspirationFilter) &&
      (!query || item.text.toLowerCase().includes(query))
    );
    $('#inspirationSubtitle').textContent = state.inspirations.length ? `${state.inspirations.length} 条已记录` : '随时记录，随时回看';
    $('#inspirationInfo').textContent = `${state.inspirations.length} 条灵感${filtered.length !== state.inspirations.length ? ` · 显示 ${filtered.length} 条` : ''}`;
    const list = $('#inspirationList');
    list.replaceChildren();

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = '<strong>💡</strong><span>还没有匹配的灵感记录</span>';
      list.append(empty);
      return;
    }

    filtered.forEach(item => {
      const card = document.createElement('article');
      card.className = 'inspiration-card';
      const top = document.createElement('div');
      top.className = 'inspiration-card-top';
      const tag = document.createElement('span');
      tag.className = 'inspiration-tag';
      tag.textContent = inspirationLabels[item.tag] || inspirationLabels.other;
      top.append(tag);
      const text = document.createElement('div');
      text.className = 'inspiration-text';
      text.textContent = item.text;
      text.title = '双击编辑';
      text.addEventListener('dblclick', () => editInspiration(item, text));
      const footer = document.createElement('div');
      footer.className = 'inspiration-card-footer';
      const date = document.createElement('span');
      date.textContent = `${formatGroup(item.createdAt)} ${formatTime(item.createdAt)}`;
      const actions = document.createElement('div');
      actions.className = 'card-actions';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = '复制';
      copy.addEventListener('click', () => {
        window.api.copyText(item.text);
        copy.textContent = '已复制';
        setTimeout(() => { copy.textContent = '复制'; }, 900);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '删除';
      remove.addEventListener('click', () => {
        state.inspirations = state.inspirations.filter(inspiration => inspiration.id !== item.id);
        saveState();
        renderInspirations();
      });
      actions.append(copy, remove);
      footer.append(date, actions);
      card.append(top, text, footer);
      list.append(card);
    });
  }

  function editInspiration(item, element) {
    const input = document.createElement('textarea');
    input.className = 'inline-input';
    input.style.width = '100%';
    input.style.minHeight = `${Math.max(64, element.offsetHeight)}px`;
    input.value = item.text;
    element.replaceWith(input);
    input.focus();
    const finish = () => {
      const value = input.value.trim();
      if (value) item.text = value;
      saveState();
      renderInspirations();
    };
    input.addEventListener('blur', finish, { once: true });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.metaKey) input.blur();
      if (event.key === 'Escape') input.blur();
    });
  }

  const todosForCalendar = () => calendarCategory === 'all'
    ? state.todos
    : state.todos.filter(todo => todo.cat === calendarCategory);
  const todosOnDay = date => todosForCalendar().filter(todo => dateKey(todo.createdAt) === dateKey(date));
  const addDays = (date, amount) => {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
  };
  const startOfWeek = date => addDays(new Date(date.getFullYear(), date.getMonth(), date.getDate()), -date.getDay());
  const shortDate = date => `${date.getMonth() + 1}月${date.getDate()}日`;

  function renderCalendar() {
    if (calendarView === 'month') renderMonth();
    else if (calendarView === 'week') renderWeek();
    else renderDay();
  }

  function renderMonth() {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    $('#calendarTitle').textContent = `${year}年 ${month + 1}月`;
    $('#calendarSubtitle').textContent = `${year}年 ${month + 1}月`;
    const body = $('#calendarBody');
    body.replaceChildren();
    const grid = document.createElement('div');
    grid.className = 'month-grid';
    const weekdays = document.createElement('div');
    weekdays.className = 'month-weekdays';
    ['日', '一', '二', '三', '四', '五', '六'].forEach(day => {
      const span = document.createElement('span');
      span.textContent = day;
      weekdays.append(span);
    });
    const cells = document.createElement('div');
    cells.className = 'month-cells';
    const first = new Date(year, month, 1);
    const firstCell = addDays(first, -first.getDay());
    for (let index = 0; index < 42; index += 1) {
      const date = addDays(firstCell, index);
      const cell = document.createElement('div');
      cell.className = `month-cell ${date.getMonth() !== month ? 'other' : ''} ${dateKey(date) === todayKey() ? 'today' : ''}`;
      const number = document.createElement('div');
      number.className = 'day-number';
      number.textContent = date.getDate();
      cell.append(number);
      const dayTodos = todosOnDay(date);
      if (dayTodos.length) {
        const dots = document.createElement('div');
        dots.className = 'month-dots';
        dots.title = dayTodos.map(todo => `${todo.migratedFrom ? '跨日续办：' : ''}${todo.text}`).join('\n');
        dayTodos.slice(0, 6).forEach(todo => {
          const dot = document.createElement('span');
          const category = todo.cat === 'self' ? 'self' : 'work';
          dot.className = `month-dot ${category} ${todo.done ? 'done' : ''} ${todo.migratedFrom ? 'migrated' : ''}`;
          dots.append(dot);
        });
        cell.append(dots);
      }
      cell.addEventListener('click', () => {
        calendarCursor = date;
        calendarView = 'day';
        syncCalendarControls();
        renderCalendar();
      });
      cells.append(cell);
    }
    grid.append(weekdays, cells);
    body.append(grid);
    const monthCount = todosForCalendar().filter(todo => {
      const date = new Date(todo.createdAt);
      return date.getFullYear() === year && date.getMonth() === month;
    }).length;
    $('#calendarInfo').textContent = `${monthCount} 项任务（本月）`;
  }

  function renderWeek() {
    const start = startOfWeek(calendarCursor);
    const end = addDays(start, 6);
    $('#calendarTitle').textContent = `${shortDate(start)} – ${shortDate(end)}`;
    $('#calendarSubtitle').textContent = `${shortDate(start)} 这一周`;
    const grid = document.createElement('div');
    grid.className = 'week-grid';
    let count = 0;
    for (let index = 0; index < 7; index += 1) {
      const date = addDays(start, index);
      const column = document.createElement('div');
      column.className = `week-column ${dateKey(date) === todayKey() ? 'today' : ''}`;
      const heading = document.createElement('div');
      heading.className = 'week-heading';
      heading.textContent = `${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][index]}\n${date.getMonth() + 1}/${date.getDate()}`;
      heading.addEventListener('click', () => {
        calendarCursor = date;
        calendarView = 'day';
        syncCalendarControls();
        renderCalendar();
      });
      const tasks = document.createElement('div');
      tasks.className = 'week-tasks';
      const dayTodos = todosOnDay(date);
      count += dayTodos.length;
      dayTodos.slice(0, 6).forEach(todo => {
        const card = document.createElement('div');
        card.className = `week-card ${todo.migratedFrom ? 'migrated' : todo.cat}`;
        card.textContent = todo.text;
        if (todo.migratedFrom) card.title = '前一天未完成，已自动带到这一天继续办理';
        tasks.append(card);
      });
      column.append(heading, tasks);
      grid.append(column);
    }
    $('#calendarBody').replaceChildren(grid);
    $('#calendarInfo').textContent = `${count} 项任务（本周）`;
  }

  function renderDay() {
    const dayTodos = todosOnDay(calendarCursor);
    const done = dayTodos.filter(todo => todo.done);
    const pending = dayTodos.filter(todo => !todo.done);
    const score = dayTodos.reduce((sum, todo) => {
      if (!todo.done || todo.migratedFrom) return sum;
      const progress = Number(todo.progress) || 0;
      return sum + (progress > 0 && progress < 100 ? progress / 100 : 1);
    }, 0);
    const percent = dayTodos.length ? Math.round(score / dayTodos.length * 100) : 0;
    $('#calendarTitle').textContent = `${calendarCursor.getFullYear()}年${shortDate(calendarCursor)}`;
    $('#calendarSubtitle').textContent = dateKey(calendarCursor) === todayKey() ? '今天' : shortDate(calendarCursor);
    const view = document.createElement('div');
    view.className = 'day-view';
    const summary = document.createElement('div');
    summary.className = 'progress-summary';
    summary.innerHTML = `<div class="progress-ring" style="--progress:${percent}%"><span>${percent}%</span></div><div><strong>今日完成度</strong><p>${done.length} / ${dayTodos.length} 任务已完成</p></div>`;
    view.append(summary);
    if (!dayTodos.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = '<strong>📅</strong><span>这天没有待办事项</span>';
      view.append(empty);
    } else {
      [['待完成', pending], ['已完成', done]].forEach(([title, todos]) => {
        if (!todos.length) return;
        const heading = document.createElement('div');
        heading.className = 'day-section-title';
        heading.textContent = `${title} ${todos.length}`;
        view.append(heading);
        todos.forEach(todo => {
          const card = document.createElement('div');
          card.className = `day-card ${todo.done ? 'done' : ''}`;
          card.innerHTML = `<span class="category-dot ${todo.cat}"></span><span class="todo-text"></span><span class="todo-time">${formatTime(todo.createdAt)}</span>`;
          card.querySelector('.todo-text').textContent = `${todo.migratedFrom ? '[跨日续办] ' : ''}${todo.text}`;
          view.append(card);
        });
      });
    }
    $('#calendarBody').replaceChildren(view);
    $('#calendarInfo').textContent = `${dayTodos.length} 项任务 · ${pending.length} 待完成`;
  }

  function syncCalendarControls() {
    $$('#calendarViews button').forEach(button => button.classList.toggle('active', button.dataset.view === calendarView));
    $$('#calendarCategories button').forEach(button => button.classList.toggle('active', button.dataset.category === calendarCategory));
  }

  function navigateCalendar(direction) {
    if (calendarView === 'month') calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + direction, 1);
    else if (calendarView === 'week') calendarCursor = addDays(calendarCursor, direction * 7);
    else calendarCursor = addDays(calendarCursor, direction);
    renderCalendar();
  }

  function setReminderStatus(message, success = false) {
    const element = $('#reminderSyncStatus');
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('success', success);
  }

  function updateReminderAccessUI(result) {
    reminderAccessGranted = Boolean(result?.granted);
    $('#reminderSyncNow').disabled = !state.settings.reminderSyncEnabled || !reminderAccessGranted;
    if (reminderAccessGranted) {
      if (!state.settings.reminderSyncEnabled) {
        setReminderStatus('已授权；同步未启用');
        return;
      }
      const lastSynced = state.reminderSync.lastSyncedAt
        ? new Date(state.reminderSync.lastSyncedAt).toLocaleString('zh-CN', { hour12: false })
        : '';
      setReminderStatus(lastSynced ? `已授权 · 上次同步 ${lastSynced}` : '已授权，等待首次同步', true);
    } else if (result?.status === 'denied' || result?.status === 'restricted') {
      setReminderStatus('提醒事项权限不可用，请在“系统设置 → 隐私与安全性 → 提醒事项”中允许访问');
    } else {
      setReminderStatus(state.settings.reminderSyncEnabled ? '等待系统授权' : '同步未启用');
    }
  }

  function reminderSyncPayload(todos = state.todos) {
    return todos.map(todo => ({
      id: todo.id,
      text: todo.text,
      cat: todo.cat,
      done: Boolean(todo.done),
      doneAt: todo.doneAt || null,
      createdAt: todo.createdAt || nowISO(),
      deadlineAt: todo.deadlineAt || null,
      reminderAllDay: Boolean(todo.reminderAllDay),
      updatedAt: todo.updatedAt || todo.createdAt || nowISO(),
      appleReminderIdentifier: todo.appleReminderIdentifier || '',
      reminderLastSyncedAt: todo.reminderLastSyncedAt || null
    }));
  }

  function applyReminderSyncResult(result) {
    const syncedAt = result.syncedAt || nowISO();
    const deletedIDs = new Set(Array.isArray(result.deletedLocalIDs) ? result.deletedLocalIDs : []);
    const pendingDeletionIDs = new Set(state.reminderSync.deletedItems.map(item => item.localID));
    if (deletedIDs.size) state.todos = state.todos.filter(todo => !deletedIDs.has(todo.id));

    (Array.isArray(result.reminders) ? result.reminders : []).forEach(reminder => {
      if (reminder.localID && pendingDeletionIDs.has(reminder.localID)) return;
      let todo = reminder.localID
        ? state.todos.find(item => item.id === reminder.localID)
        : null;
      if (!todo && reminder.identifier) {
        todo = state.todos.find(item => item.appleReminderIdentifier === reminder.identifier);
      }
      if (!todo) {
        const requestedID = reminder.localID || makeID();
        const id = state.todos.some(item => item.id === requestedID) ? makeID() : requestedID;
        todo = {
          id,
          text: reminder.title || '未命名提醒',
          cat: reminder.category === 'self' ? 'self' : 'work',
          done: Boolean(reminder.done),
          progress: reminder.done ? 100 : 0,
          createdAt: nowISO(),
          doneAt: reminder.doneAt || null,
          deadlineAt: reminder.deadlineAt || null,
          subtasks: [],
          updatedAt: reminder.lastModifiedAt || syncedAt
        };
        state.todos.unshift(todo);
      } else {
        todo.text = reminder.title || '未命名提醒';
        todo.cat = reminder.category === 'self' ? 'self' : (todo.cat === 'self' ? 'self' : 'work');
        todo.done = Boolean(reminder.done);
        todo.doneAt = reminder.doneAt || null;
        todo.deadlineAt = reminder.deadlineAt || null;
        todo.updatedAt = reminder.lastModifiedAt || syncedAt;
        if (todo.done) todo.progress = 100;
        else if (Number(todo.progress) === 100) todo.progress = 0;
      }
      todo.appleReminderIdentifier = reminder.identifier || todo.appleReminderIdentifier || '';
      todo.reminderAllDay = Boolean(reminder.allDay);
      todo.reminderLastSyncedAt = syncedAt;
    });

    const cleared = new Set(Array.isArray(result.clearedDeletedIDs) ? result.clearedDeletedIDs : []);
    if (cleared.size) {
      state.reminderSync.deletedItems = state.reminderSync.deletedItems
        .filter(item => !cleared.has(item.localID));
    }
    state.reminderSync.lastSyncedAt = syncedAt;
    saveState(false);
    renderMit();
    renderTodos();
    renderPomodoroTodoOptions();
    renderCalendar();
    $('#reminderSyncNow').disabled = false;
    setReminderStatus(`已同步 ${result.reminders?.length || 0} 项 · ${new Date(syncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`, true);
  }

  async function syncAppleReminders() {
    if (!state.settings.reminderSyncEnabled || !reminderAccessGranted) return;
    if (reminderSyncing) {
      reminderSyncQueued = true;
      return;
    }
    reminderSyncing = true;
    reminderSyncQueued = false;
    clearTimeout(reminderSyncTimer);
    reminderSyncTimer = null;
    $('#reminderSyncNow').disabled = true;
    setReminderStatus('正在与苹果提醒事项同步…');
    try {
      const syncableTodos = prepareReminderSyncScope();
      const result = await window.api.syncReminders(
        reminderSyncPayload(syncableTodos),
        state.reminderSync.deletedItems
      );
      applyReminderSyncResult(result);
    } catch (error) {
      setReminderStatus(`同步失败：${error.message}`);
    } finally {
      reminderSyncing = false;
      $('#reminderSyncNow').disabled = !state.settings.reminderSyncEnabled || !reminderAccessGranted;
      if (reminderSyncQueued) scheduleReminderSync(800);
    }
  }

  function scheduleReminderSync(delay = 500) {
    if (!state.settings.reminderSyncEnabled || !reminderAccessGranted) return;
    clearTimeout(reminderSyncTimer);
    reminderSyncTimer = setTimeout(() => {
      reminderSyncTimer = null;
      void syncAppleReminders();
    }, delay);
  }

  function shortcutLabel(shortcut) {
    const parts = [];
    if (shortcut.meta) parts.push('⌘');
    if (shortcut.ctrl) parts.push('⌃');
    if (shortcut.alt) parts.push('⌥');
    if (shortcut.shift) parts.push('⇧');
    const names = { ' ': 'Space', Escape: 'Esc', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
    parts.push(names[shortcut.key] || String(shortcut.key || '').toUpperCase());
    return parts.join(' ');
  }

  function renderShortcutSettings() {
    $('#shortcutPanel').textContent = recordingShortcut === 'togglePanel' ? '请按组合键…' : shortcutLabel(state.settings.shortcuts.togglePanel);
    $('#shortcutInspiration').textContent = recordingShortcut === 'toggleInspo' ? '请按组合键…' : shortcutLabel(state.settings.shortcuts.toggleInspo);
    $$('.shortcut-button').forEach(button => button.classList.toggle('recording', button.dataset.shortcut === recordingShortcut));
  }

  function registerGlobalShortcuts() {
    window.api.registerGlobalShortcuts(state.settings.shortcuts);
  }

  function startShortcutRecording(action) {
    recordingShortcut = action;
    $('#shortcutStatus').textContent = '请按下包含 ⌘、⌃、⌥ 或 ⇧ 的组合键；Esc 取消';
    window.api.registerGlobalShortcuts({});
    renderShortcutSettings();
  }

  function stopShortcutRecording(register = true) {
    recordingShortcut = null;
    $('#shortcutStatus').textContent = '';
    renderShortcutSettings();
    if (register) registerGlobalShortcuts();
  }

  function renderBackupFolder(path) {
    const enabled = Boolean(path);
    $('#backupPath').textContent = enabled ? path : '尚未选择备份文件夹';
    $('#backupPath').title = path;
    $('#disableBackup').classList.toggle('hidden', !enabled);
  }

  function applySettings() {
    document.body.dataset.theme = state.settings.theme;
    document.body.classList.toggle('light', state.settings.theme === 'light');
    document.documentElement.style.colorScheme = state.settings.theme === 'light' ? 'light' : 'dark';
    $$('#themePicker .theme-card').forEach(button => button.classList.toggle('active', button.dataset.theme === state.settings.theme));
    $('#mitSection').classList.toggle('hidden', !state.settings.showMit);
    $('#showMit').checked = state.settings.showMit;
    $('#doneDays').value = state.settings.doneDays;
    $('#reminderSyncEnabled').checked = Boolean(state.settings.reminderSyncEnabled);
    $('#reminderSyncNow').disabled = !state.settings.reminderSyncEnabled || !reminderAccessGranted;
    renderShortcutSettings();
  }

  function exportJSON(data, name) {
    window.api.saveText(JSON.stringify(data, null, 2), name);
  }

  function importJSON(content) {
    let imported;
    try {
      imported = JSON.parse(content);
    } catch {
      throw new Error('文件不是有效的 JSON');
    }
    if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
      throw new Error('无法识别这个数据文件');
    }

    const next = structuredClone(state);
    let importedAny = false;
    ['todos', 'mitTodos', 'inspirations', 'pomodoros'].forEach(key => {
      if (Array.isArray(imported[key])) {
        next[key] = imported[key];
        importedAny = true;
      }
    });
    if (imported.aiPlan === null || (imported.aiPlan && typeof imported.aiPlan === 'object' && !Array.isArray(imported.aiPlan))) {
      next.aiPlan = imported.aiPlan;
      importedAny = true;
    }
    if (imported.settings && typeof imported.settings === 'object' && !Array.isArray(imported.settings)) {
      next.settings = { ...next.settings, ...imported.settings };
      next.settings.theme = themeAliases[next.settings.theme] || next.settings.theme;
      if (!themes.includes(next.settings.theme)) next.settings.theme = defaults.settings.theme;
      next.settings.pomodoroMinutes = normalizePomodoroMinutes(next.settings.pomodoroMinutes);
      next.settings.pomodoroNoise = pomodoroNoiseAliases[next.settings.pomodoroNoise] || next.settings.pomodoroNoise;
      if (!pomodoroNoises.includes(next.settings.pomodoroNoise)) next.settings.pomodoroNoise = 'none';
      next.settings.shortcuts = {
        togglePanel: { ...defaultShortcuts.togglePanel, ...(imported.settings.shortcuts?.togglePanel || {}) },
        toggleInspo: { ...defaultShortcuts.toggleInspo, ...(imported.settings.shortcuts?.toggleInspo || {}) }
      };
      importedAny = true;
    }
    if (typeof imported.lastMigration === 'string' || imported.lastMigration === null) {
      next.lastMigration = imported.lastMigration;
    }
    if (typeof imported.lastDailyPlanDate === 'string' || imported.lastDailyPlanDate === null) {
      next.lastDailyPlanDate = imported.lastDailyPlanDate;
    }
    if (!importedAny) throw new Error('文件中没有可导入的任务、灵感或设置');

    clearPomodoroInterval();
    stopPomodoroNoise();
    mergeLegacyMitTodos(next);
    next.todos = next.todos.map(todo => ({ ...todo, updatedAt: nowISO() }));
    state = next;
    pomodoroRunning = false;
    pomodoroEndsAt = null;
    pomodoroTarget = null;
    pomodoroMessage = '';
    pomodoroRemaining = pomodoroTotalSeconds();
    saveState();
    applySettings();
    renderMit();
    renderTodos();
    renderInspirations();
    renderPomodoroTodoOptions();
    renderPomodoroStats();
    renderPomodoro();
    syncCalendarControls();
    renderCalendar();
    registerGlobalShortcuts();
  }

  // Bind main panel controls.
  $$('.tab').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.tab)));
  $('#addTodo').addEventListener('click', addTodo);
  $('#aiAddTodo').addEventListener('click', requestAIQuickAdd);
  $('#todoInput').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    if (activeTab === 'all') void requestAIQuickAdd();
    else addTodo();
  });
  $('#aiPlanToday').addEventListener('click', requestTodayAIPlan);
  $('#clearAIPlan').addEventListener('click', () => {
    state.aiPlan = null;
    saveState();
    renderAIPlan();
  });
  $('#aiConfirm').addEventListener('click', () => {
    const action = aiPendingAction;
    if (typeof action !== 'function') return;
    aiPendingAction = null;
    $('#aiConfirm').disabled = true;
    action();
  });
  $('#toggleDone').addEventListener('click', () => { showDone = !showDone; renderTodos(); });
  $('#clearDone').addEventListener('click', () => {
    const removed = state.todos.filter(todo => todo.done && (activeTab === 'all' || todo.cat === activeTab));
    removed.forEach(rememberReminderDeletion);
    state.todos = activeTab === 'all'
      ? state.todos.filter(todo => !todo.done)
      : state.todos.filter(todo => !(todo.done && todo.cat === activeTab));
    saveState();
    renderMit();
    renderTodos();
  });
  $('#exportTodos').addEventListener('click', () => exportJSON({ exportedAt: nowISO(), todos: state.todos }, `floatingtodo-${todayKey()}.json`));
  $('#openInspiration').addEventListener('click', () => openOverlay('inspiration'));
  $('#openPomodoro').addEventListener('click', () => openOverlay('pomodoro'));
  $('#openCalendar').addEventListener('click', () => { calendarCursor = new Date(); openOverlay('calendar'); });
  $('#openSettings').addEventListener('click', () => openOverlay('settings'));

  $('#mitInput').addEventListener('input', event => {
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 70)}px`;
  });
  $('#mitInput').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      addMit();
    }
  });
  $('#clearMitInput').addEventListener('click', () => { $('#mitInput').value = ''; });

  // Inspiration controls.
  $$('#inspirationTags button').forEach(button => button.addEventListener('click', () => {
    inspirationTag = button.dataset.tag;
    $$('#inspirationTags button').forEach(item => item.classList.toggle('active', item === button));
  }));
  $$('#inspirationFilters button').forEach(button => button.addEventListener('click', () => {
    inspirationFilter = button.dataset.filter;
    $$('#inspirationFilters button').forEach(item => item.classList.toggle('active', item === button));
    renderInspirations();
  }));
  $('#saveInspiration').addEventListener('click', addInspiration);
  $('#inspirationInput').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      addInspiration();
    }
  });
  $('#inspirationSearch').addEventListener('input', renderInspirations);
  $('#exportInspirations').addEventListener('click', () => exportJSON({ exportedAt: nowISO(), inspirations: state.inspirations }, `inspirations-${todayKey()}.json`));

  // Pomodoro controls.
  $('#pomodoroStart').addEventListener('click', startPomodoro);
  $('#pomodoroReset').addEventListener('click', resetPomodoro);
  $('#pomodoroDuration').addEventListener('input', event => setPomodoroDuration(event.target.value));
  $('#pomodoroDuration').addEventListener('change', event => setPomodoroDuration(event.target.value, true));
  $('#pomodoroTodoWheel').addEventListener('scroll', event => {
    if (pomodoroIsActive()) return;
    if (pomodoroTodoWheelFrame) cancelAnimationFrame(pomodoroTodoWheelFrame);
    pomodoroTodoWheelFrame = requestAnimationFrame(() => {
      pomodoroTodoWheelFrame = null;
      setPomodoroTodoWheelIndex(Math.round(event.currentTarget.scrollTop / POMODORO_TODO_WHEEL_ITEM_HEIGHT));
    });
  });
  $('#pomodoroTodoWheel').addEventListener('wheel', event => {
    if (pomodoroIsActive() || !pomodoroTodoWheelItems.length) return;
    event.preventDefault();
    const now = performance.now();
    if (now - pomodoroTodoWheelStepAt < 70) return;
    const direction = Math.sign(event.deltaY || event.deltaX);
    if (!direction) return;
    pomodoroTodoWheelStepAt = now;
    const current = Math.max(0, pomodoroTodoWheelItems.findIndex(item => item.value === $('#pomodoroTodo').value));
    setPomodoroTodoWheelIndex(current + direction, true);
  }, { passive: false });
  $('#pomodoroTodoWheel').addEventListener('keydown', event => {
    if (pomodoroIsActive() || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = Math.max(0, pomodoroTodoWheelItems.findIndex(item => item.value === $('#pomodoroTodo').value));
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? pomodoroTodoWheelItems.length - 1
        : current + (event.key === 'ArrowDown' ? 1 : -1);
    setPomodoroTodoWheelIndex(next, true);
  });
  $$('#pomodoroNoises button').forEach(button => button.addEventListener('click', () => {
    state.settings.pomodoroNoise = button.dataset.noise;
    saveState();
    if (pomodoroRunning) void startPomodoroNoise();
    renderPomodoro();
  }));

  // Calendar controls.
  $('#calendarPrev').addEventListener('click', () => navigateCalendar(-1));
  $('#calendarNext').addEventListener('click', () => navigateCalendar(1));
  $('#calendarToday').addEventListener('click', () => { calendarCursor = new Date(); renderCalendar(); });
  $$('#calendarViews button').forEach(button => button.addEventListener('click', () => {
    calendarView = button.dataset.view;
    syncCalendarControls();
    renderCalendar();
  }));
  $$('#calendarCategories button').forEach(button => button.addEventListener('click', () => {
    calendarCategory = button.dataset.category;
    syncCalendarControls();
    renderCalendar();
  }));

  // Settings controls.
  $$('.shortcut-button').forEach(button => button.addEventListener('click', () => startShortcutRecording(button.dataset.shortcut)));
  $('#resetShortcuts').addEventListener('click', () => {
    recordingShortcut = null;
    state.settings.shortcuts = structuredClone(defaultShortcuts);
    saveState();
    renderShortcutSettings();
    registerGlobalShortcuts();
    $('#shortcutStatus').textContent = '已恢复默认快捷键';
  });
  $$('#themePicker button').forEach(button => button.addEventListener('click', () => {
    state.settings.theme = button.dataset.theme;
    saveState();
    applySettings();
  }));
  $('#showMit').addEventListener('change', event => {
    state.settings.showMit = event.target.checked;
    saveState();
    applySettings();
  });
  $('#doneDays').addEventListener('change', event => {
    state.settings.doneDays = Math.max(0, Math.min(365, Number(event.target.value) || 0));
    saveState();
    applySettings();
    renderTodos();
  });
  $('#reminderSyncEnabled').addEventListener('change', async event => {
    const enabled = event.target.checked;
    clearTimeout(reminderSyncTimer);
    reminderSyncTimer = null;
    if (!enabled) {
      state.settings.reminderSyncEnabled = false;
      saveState(false);
      applySettings();
      setReminderStatus('同步已关闭；系统中的提醒事项会保留');
      return;
    }

    event.target.disabled = true;
    setReminderStatus('正在请求提醒事项访问权限…');
    try {
      const result = await window.api.requestReminderAccess();
      updateReminderAccessUI(result);
      if (!result.granted) {
        state.settings.reminderSyncEnabled = false;
        event.target.checked = false;
        saveState(false);
        return;
      }
      state.settings.reminderSyncEnabled = true;
      saveState(false);
      applySettings();
      await syncAppleReminders();
    } catch (error) {
      state.settings.reminderSyncEnabled = false;
      event.target.checked = false;
      saveState(false);
      setReminderStatus(`无法启用同步：${error.message}`);
    } finally {
      event.target.disabled = false;
    }
  });
  $('#reminderSyncNow').addEventListener('click', () => void syncAppleReminders());
  document.addEventListener('ft-reminder-store-changed', () => scheduleReminderSync(1000));
  document.addEventListener('ft-reminder-result', event => {
    const result = event.detail?.result;
    if (result?.kind === 'status' && !event.detail.error) updateReminderAccessUI(result);
  });
  window.api.getReminderAccessStatus().then(result => {
    updateReminderAccessUI(result);
    if (state.settings.reminderSyncEnabled && result.granted) scheduleReminderSync(200);
  }).catch(error => setReminderStatus(`无法读取提醒事项权限：${error.message}`));
  $('#saveDeepSeekKey').addEventListener('click', () => {
    const key = $('#deepSeekApiKey').value.trim();
    const status = $('#deepSeekStatus');
    status.classList.remove('success');
    if (!key) {
      status.textContent = '请输入 DeepSeek API Key';
      return;
    }
    status.textContent = '正在保存到本机应用配置…';
    window.api.setDeepSeekKey(key);
  });
  $('#clearDeepSeekKey').addEventListener('click', () => {
    $('#deepSeekStatus').classList.remove('success');
    $('#deepSeekStatus').textContent = '正在移除本机 API Key…';
    window.api.setDeepSeekKey('');
  });
  document.addEventListener('ft-deepseek-key-status', event => {
    deepSeekConfigured = Boolean(event.detail.hasKey);
    $('#deepSeekKeyHint').textContent = deepSeekConfigured
      ? '已保存到本机应用配置，不会写入导出或备份'
      : '尚未配置，仅保存在本机应用配置';
    $('#clearDeepSeekKey').classList.toggle('hidden', !deepSeekConfigured);
    $('#deepSeekApiKey').value = '';
    if (event.detail.message) {
      $('#deepSeekStatus').textContent = event.detail.message;
      $('#deepSeekStatus').classList.toggle('success', Boolean(event.detail.success));
    }
  });
  window.api.getDeepSeekKeyStatus();
  $('#autoLaunch').addEventListener('change', event => {
    $('#settingsMessage').textContent = '';
    window.api.setAutoLaunch(event.target.checked);
  });
  window.api.getAutoLaunch().then(enabled => { $('#autoLaunch').checked = enabled; });
  document.addEventListener('ft-auto-launch', event => {
    $('#autoLaunch').checked = event.detail.enabled;
    $('#settingsMessage').textContent = event.detail.message ? `开机自启设置失败：${event.detail.message}` : '';
  });
  document.addEventListener('ft-shortcut-registration', event => {
    if (recordingShortcut) return;
    $('#shortcutStatus').textContent = event.detail.success ? '快捷键已生效' : event.detail.message;
    if (event.detail.success) setTimeout(() => {
      if (!recordingShortcut) $('#shortcutStatus').textContent = '';
    }, 1500);
  });
  $('#chooseBackupFolder').addEventListener('click', () => {
    $('#backupStatus').textContent = '';
    window.api.chooseBackupFolder();
  });
  $('#disableBackup').addEventListener('click', () => {
    window.api.clearBackupFolder();
    $('#backupStatus').textContent = '自动备份已关闭';
  });
  $('#importData').addEventListener('click', () => {
    $('#importStatus').textContent = '';
    window.api.importText();
  });
  document.addEventListener('ft-import-data', event => {
    if (event.detail.error) {
      $('#importStatus').textContent = event.detail.error;
      return;
    }
    try {
      importJSON(event.detail.content);
      $('#importStatus').textContent = '数据导入成功';
    } catch (error) {
      $('#importStatus').textContent = `导入失败：${error.message}`;
    }
  });
  document.addEventListener('ft-backup-folder', event => {
    renderBackupFolder(event.detail.path);
    if (event.detail.path) {
      $('#backupStatus').textContent = '正在写入首次备份…';
      performAutoBackup();
    }
  });
  document.addEventListener('ft-backup-status', event => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    $('#backupStatus').textContent = event.detail.success ? `${event.detail.message} · ${time}` : event.detail.message;
  });
  window.api.getBackupFolder().then(renderBackupFolder);

  $$('[data-close]').forEach(button => button.addEventListener('click', () => closeOverlay(button.dataset.close)));
  $$('.overlay').forEach(overlay => overlay.addEventListener('mousedown', event => {
    if (event.target === overlay) closeOverlay(overlay.id.replace('Overlay', ''));
  }));

  document.addEventListener('keydown', event => {
    if (recordingShortcut) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        stopShortcutRecording();
        return;
      }
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) return;
      if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        $('#shortcutStatus').textContent = '组合键必须包含至少一个修饰键';
        return;
      }
      const supportedCode = /^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2])|Space|Enter|Tab|Escape|Backspace|Delete|ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/;
      if (!supportedCode.test(event.code)) {
        $('#shortcutStatus').textContent = '暂不支持这个按键，请换一个组合';
        return;
      }
      state.settings.shortcuts[recordingShortcut] = {
        key: event.key,
        code: event.code,
        meta: event.metaKey,
        ctrl: event.ctrlKey,
        alt: event.altKey,
        shift: event.shiftKey
      };
      saveState();
      recordingShortcut = null;
      renderShortcutSettings();
      registerGlobalShortcuts();
      return;
    }
    if (event.key === 'Escape') {
      const overlay = visibleOverlay();
      if (overlay) closeOverlay(overlay.id.replace('Overlay', ''));
      else if (panelOpen) setPanelOpen(false);
    }
  });

  if (mergeLegacyMitTodos(state)) saveState();
  migrateOldTasks();
  ensureDailyPlanTodo();
  applySettings();
  renderMit();
  renderTodos();
  renderInspirations();
  renderPomodoroTodoOptions();
  renderPomodoroStats();
  renderPomodoro();
  syncCalendarControls();
  registerGlobalShortcuts();
  setInterval(() => {
    const previousMigration = state.lastMigration;
    migrateOldTasks();
    const dailyAdded = ensureDailyPlanTodo();
    if (state.lastMigration !== previousMigration || dailyAdded) {
      renderMit();
      renderTodos();
      renderCalendar();
    } else {
      refreshOverdueIndicators();
    }
  }, 60000);
})();
