import { levelOf } from "chrome://browser/content/meliodasdashboard/blockedHistory.mjs";
import {
  fullDay,
  longWeekday,
  shortMonth,
  shortWeekday,
} from "chrome://browser/content/meliodasdashboard/dateText.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKS = 13;
const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

function element(tag, className, attributes = {}) {
  const node = document.createElement(tag);
  node.className = className;
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  return node;
}

function weekDate(history, week, weekday) {
  return new Date(history.firstDay.getTime() + (week * 7 + weekday) * DAY_MS);
}

function monthRow(history) {
  const row = element("div", "month-row", { "aria-hidden": "true" });
  row.append(element("span", ""));
  let shown = "";
  for (let week = 0; week < WEEKS; week++) {
    const month = shortMonth(weekDate(history, week, 0));
    const label = element("span", "month");
    label.textContent = month === shown ? "" : month;
    shown = month;
    row.append(label);
  }
  return row;
}

export class Calendar {
  constructor(grid, tip, onSelect) {
    this.grid = grid;
    this.tip = tip;
    this.onSelect = onSelect;
    this.days = [];
    this.buttons = [];
    grid.addEventListener("click", event => this.clicked(event));
    grid.addEventListener("keydown", event => this.pressed(event));
    grid.addEventListener("focusin", event => this.showTip(event.target));
    grid.addEventListener("mouseover", event => this.showTip(event.target));
    grid.addEventListener("focusout", () => this.hideTip());
    grid.addEventListener("mouseleave", () => this.hideTip());
    addEventListener("scroll", () => this.hideTip(), true);
  }

  async render(history, starts) {
    this.days = history.days;
    this.labels = await document.l10n.formatValues(
      this.days.map(({ date, total }) => ({
        id: "dashboard-day-label",
        args: { day: fullDay(date), count: total },
      }))
    );
    this.buttons = this.days.map((day, index) =>
      this.dayButton(day, index, starts)
    );
    const rows = Array.from({ length: 7 }, (_, weekday) =>
      this.weekdayRow(history, weekday)
    );
    this.grid.replaceChildren(monthRow(history), ...rows);
    this.select(this.days.length - 1);
  }

  dayButton({ total }, index, starts) {
    const button = element("button", `day level-${levelOf(total, starts)}`, {
      type: "button",
      "aria-label": this.labels[index],
      tabindex: "-1",
    });
    button.dataset.index = index;
    const printed = element("span", "printed-count", { "aria-hidden": "true" });
    printed.textContent = total;
    button.append(printed);
    return button;
  }

  weekdayRow(history, weekday) {
    const row = element("div", "weekday-row", { role: "row" });
    const example = weekDate(history, 0, weekday);
    const header = element("span", "weekday", {
      role: "rowheader",
      "aria-label": longWeekday(example),
    });
    header.textContent = shortWeekday(example);
    row.append(header);
    for (let week = 0; week < WEEKS; week++) {
      const cell = element("span", "cell", { role: "gridcell" });
      const index = this.indexOfDate(weekDate(history, week, weekday));
      cell.append(...(this.buttons[index] ? [this.buttons[index]] : []));
      row.append(cell);
    }
    return row;
  }

  indexOfDate(date) {
    return Math.round((date - this.days[0].date) / DAY_MS);
  }

  setTabStop(button) {
    for (const other of this.buttons) {
      other.tabIndex = other === button ? 0 : -1;
    }
  }

  select(index) {
    this.buttons.forEach((button, position) => {
      button.classList.toggle("selected", position === index);
      button.parentElement?.setAttribute("aria-selected", position === index);
    });
    this.setTabStop(this.buttons[index]);
    this.onSelect(this.days[index]);
  }

  clicked(event) {
    const button = event.target.closest(".day");
    if (button) {
      this.select(Number(button.dataset.index));
    }
  }

  pressed(event) {
    const button = event.target.closest(".day");
    const step = KEY_STEPS[event.key];
    if (!button || !step) {
      return;
    }
    event.preventDefault();
    const index = Number(button.dataset.index);
    const weekEnd = step === 1 ? 0 : 1;
    if (Math.abs(step) === 1 && this.days[index].date.getUTCDay() === weekEnd) {
      return;
    }
    const next = this.buttons[index + step];
    if (next) {
      this.setTabStop(next);
      next.focus();
    }
  }

  showTip(target) {
    const button = target.closest(".day");
    if (!button) {
      this.hideTip();
      return;
    }
    this.tip.textContent = this.labels[button.dataset.index];
    this.tip.hidden = false;
    const cell = button.getBoundingClientRect();
    const half = this.tip.offsetWidth / 2;
    const middle = cell.left + cell.width / 2;
    const width = document.documentElement.clientWidth;
    this.tip.style.left = `${Math.min(Math.max(middle - half, 8), width - 2 * half - 8)}px`;
    this.tip.style.top = `${cell.top - this.tip.offsetHeight - 8}px`;
  }

  hideTip() {
    this.tip.hidden = true;
  }
}
