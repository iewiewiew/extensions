/* global chrome */

(() => {
  const monthTitle = document.getElementById('month-title');
  const calendar = document.getElementById('calendar');
  const scheduleYears = [2026, 2027];
  const scheduleEndpoint = 'https://wangmanyu.top/api/data';
  const scheduleTimeoutMs = 2000;
  const cacheLifetimeMs = 60 * 60 * 1000;
  const retryDelayMs = 5 * 60 * 1000;
  const today = new Date();
  const todayYear = today.getFullYear();
  let month = scheduleYears.includes(todayYear)
    ? new Date(todayYear, today.getMonth(), 1)
    : new Date(scheduleYears[0], 0, 1);
  const eventsByYear = new Map();

  const eventColors = [
    ['#ece2f6', '#53366b'],
    ['#f9e0e0', '#7b3339'],
    ['#d9eee6', '#255849'],
    ['#f5e8c9', '#664d28'],
    ['#deedf6', '#285469']
  ];

  function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function parseDate(value) {
    const [year, monthNumber, day] = value.split('/').map(Number);
    return new Date(year, monthNumber - 1, day);
  }

  function parseEvent(event, index) {
    const range = event.matchTime.match(/^(\d{4}\/\d{1,2}\/\d{1,2})\s*-\s*(\d{4}\/\d{1,2}\/\d{1,2})/);
    return {
      ...event,
      start: range ? parseDate(range[1]) : null,
      end: range ? parseDate(range[2]) : null,
      colors: eventColors[index % eventColors.length]
    };
  }

  function formatDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${month}.${day}`;
  }

  function eventLabel(event, items) {
    const itemLabel = items.length ? `（${items.join('、')}）` : '';
    return `${event.tournamentName}${itemLabel}`;
  }

  function colorEvent(node, event) {
    node.style.setProperty('--event-bg', event.colors[0]);
    node.style.setProperty('--event-ink', event.colors[1]);
  }

  function renderWeek(year, monthIndex, firstDay, lastDay, monthEvents) {
    const week = element('div', 'calendar-week');
    const weekStart = new Date(year, monthIndex, firstDay);
    const weekEnd = new Date(year, monthIndex, lastDay);
    for (let day = firstDay; day <= lastDay; day += 1) {
      const date = new Date(year, monthIndex, day);
      const cell = element('div', 'calendar-day');
      cell.style.gridColumn = date.getDay() + 1;
      if (date.toDateString() === today.toDateString()) {
        cell.setAttribute('aria-current', 'date');
      }
      cell.append(element('span', 'day-number', day));
      week.append(cell);
    }

    const laneEnds = [];
    for (const event of monthEvents) {
      if (event.end < weekStart || event.start > weekEnd) continue;
      const startColumn = event.start < weekStart ? weekStart.getDay() : event.start.getDay();
      const endColumn = event.end > weekEnd ? weekEnd.getDay() : event.end.getDay();
      const availableLane = laneEnds.findIndex(end => end < startColumn);
      const lane = availableLane === -1 ? laneEnds.length : availableLane;
      laneEnds[lane] = endColumn;

      const items = (event.EventItem ?? '').split(/[,，、]/).map(item => item.trim()).filter(Boolean);
      const displayItems = items.includes('单打') ? ['单打'] : items;
      const singleDayContinuation = event.start < weekStart && startColumn === endColumn;
      const bar = element('span', 'event-bar', singleDayContinuation ? '' : eventLabel(event, displayItems));
      bar.title = `${formatDate(event.start)}-${formatDate(event.end)} ${eventLabel(event, items)}`;
      bar.style.gridColumn = `${startColumn + 1} / ${endColumn + 2}`;
      bar.style.gridRow = lane + 2;
      colorEvent(bar, event);
      week.append(bar);
    }
    return week;
  }

  function render() {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const lastDay = new Date(year, monthIndex + 1, 0);
    const events = Array.from(eventsByYear.values()).flat();
    const monthEvents = events.filter(event => event.start && event.start <= lastDay && event.end >= month);

    monthTitle.replaceChildren(
      element('span', '', `${year}年`),
      element('span', 'month-number', monthIndex + 1),
      element('span', '', '月')
    );

    calendar.replaceChildren();
    let firstDay = 1;
    while (firstDay <= lastDay.getDate()) {
      const weekday = new Date(year, monthIndex, firstDay).getDay();
      const weekEnd = Math.min(firstDay + 6 - weekday, lastDay.getDate());
      calendar.append(renderWeek(year, monthIndex, firstDay, weekEnd, monthEvents));
      firstDay = weekEnd + 1;
    }
  }

  function showMonth(year, monthIndex) {
    month = new Date(year, monthIndex, 1);
    calendar.scrollTop = 0;
    render();
  }

  async function readSchedule(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    return response.json();
  }

  function parseSchedule(records) {
    if (!Array.isArray(records) || !records.every(record =>
      record &&
      typeof record.matchTime === 'string' &&
      typeof record.tournamentName === 'string' &&
      (record.EventItem == null || typeof record.EventItem === 'string')
    )) {
      throw new Error('赛程数据格式无效');
    }

    const parsed = records.map(parseEvent);
    if (parsed.some(event => event.start ? event.end < event.start : event.matchTime.trim() !== '日期待定')) {
      throw new Error('赛程日期格式无效');
    }
    return parsed.filter(event => event.isShow !== false)
      .sort((a, b) => (a.start?.getTime() ?? Infinity) - (b.start?.getTime() ?? Infinity));
  }

  function showSchedule(year, events) {
    eventsByYear.set(year, events);
    render();
  }

  async function readCache(key) {
    try {
      const { [key]: entry } = await chrome.storage.local.get(key);
      if (!entry) return {};
      const events = entry.records === undefined ? undefined : parseSchedule(entry.records);
      return { ...entry, events };
    } catch (error) {
      console.warn('赛程缓存读取失败', error);
      return {};
    }
  }

  async function writeCache(key, entry) {
    try {
      await chrome.storage.local.set({ [key]: entry });
    } catch (error) {
      console.warn('赛程缓存保存失败', error);
    }
  }

  async function refreshSchedule(year, filename, key, cached) {
    const remoteUrl = new URL(scheduleEndpoint);
    remoteUrl.searchParams.set('file', filename);

    try {
      const records = await readSchedule(remoteUrl, {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(scheduleTimeoutMs)
      });
      showSchedule(year, parseSchedule(records));
      await writeCache(key, { records, refreshAfter: Date.now() + cacheLifetimeMs });
    } catch (error) {
      console.warn(`${year} 年远程赛程刷新失败`, error);
      const retry = { refreshAfter: Date.now() + retryDelayMs };
      if (cached.records !== undefined) retry.records = cached.records;
      await writeCache(key, retry);
    }
  }

  async function loadSchedule(year) {
    const filename = `tabletenis-calendar-${year}.json`;
    const key = `scheduleCache:${year}`;
    const cached = await readCache(key);
    if (cached.events) {
      showSchedule(year, cached.events);
    } else {
      try {
        const records = await readSchedule(chrome.runtime.getURL(`assets/${filename}`));
        showSchedule(year, parseSchedule(records));
      } catch (error) {
        console.error(`${year} 年本地赛程加载失败`, error);
      }
    }
    if (Date.now() >= (cached.refreshAfter ?? 0)) {
      await refreshSchedule(year, filename, key, cached);
    }
  }

  document.getElementById('prev-month').addEventListener('click', () => {
    showMonth(month.getFullYear(), month.getMonth() - 1);
  });
  document.getElementById('next-month').addEventListener('click', () => {
    showMonth(month.getFullYear(), month.getMonth() + 1);
  });
  document.getElementById('current-month').addEventListener('click', () => {
    showMonth(today.getFullYear(), today.getMonth());
  });
  const binding = document.querySelector('.binding');
  for (let index = 0; index < 18; index += 1) {
    binding.append(element('span', ''));
  }

  render();
  scheduleYears.forEach(year => { void loadSchedule(year); });
})();
