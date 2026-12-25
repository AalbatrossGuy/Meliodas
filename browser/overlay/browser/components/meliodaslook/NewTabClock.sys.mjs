const CLOCK_LOCALE = "en-GB";
const MINUTE_MS = 60_000;
const AFTERNOON_HOUR = 12;
const EVENING_HOUR = 17;

export const DATE_PARTS = {
  dateWeekday: ["long", "short", "hidden"],
  dateDay: ["plain", "padded", "ordinal", "hidden"],
  dateMonth: ["long", "short", "number", "hidden"],
  dateYear: ["full", "short", "hidden"],
  dateOrder: ["day-month-year", "month-day-year", "year-month-day"],
  dateSeparator: ["space", "slash", "dash", "dot"],
};
const SEPARATORS = { space: " ", slash: "/", dash: "-", dot: "." };
const ORDINAL_ENDINGS = { one: "st", two: "nd", few: "rd", other: "th" };
const ordinalRules = new Intl.PluralRules(CLOCK_LOCALE, { type: "ordinal" });

const twoDigits = number => String(number).padStart(2, "0");

function weekdayText(date, style) {
  return style === "hidden"
    ? ""
    : date.toLocaleDateString(CLOCK_LOCALE, { weekday: style });
}

function dayText(date, style) {
  const day = date.getDate();
  const texts = {
    plain: String(day),
    padded: twoDigits(day),
    ordinal: day + ORDINAL_ENDINGS[ordinalRules.select(day)],
    hidden: "",
  };
  return texts[style];
}

function monthText(date, style, isPadded) {
  const month = date.getMonth() + 1;
  if (style === "hidden") {
    return "";
  }
  if (style === "number") {
    return isPadded ? twoDigits(month) : String(month);
  }
  return date.toLocaleDateString(CLOCK_LOCALE, { month: style });
}

function yearText(date, style) {
  const year = String(date.getFullYear());
  return { full: year, short: year.slice(-2), hidden: "" }[style];
}

export function dateText(date, choices) {
  const { dateWeekday, dateDay, dateMonth, dateYear } = choices;
  const { dateOrder, dateSeparator } = choices;
  const parts = {
    day: dayText(date, dateDay),
    month: monthText(date, dateMonth, dateDay === "padded"),
    year: yearText(date, dateYear),
  };
  const isWrittenMonthFirst =
    dateOrder === "month-day-year" &&
    dateSeparator === "space" &&
    parts.day &&
    parts.year;
  if (isWrittenMonthFirst) {
    parts.day += ",";
  }
  const numbers = dateOrder
    .split("-")
    .map(name => parts[name])
    .filter(Boolean)
    .join(SEPARATORS[dateSeparator]);
  return [weekdayText(date, dateWeekday), numbers].filter(Boolean).join(", ");
}

export function timeText(date, hours) {
  return date.toLocaleTimeString(CLOCK_LOCALE, {
    hour: hours === "12" ? "numeric" : "2-digit",
    minute: "2-digit",
    hour12: hours === "12",
  });
}

export function partOfDay(date) {
  const hour = date.getHours();
  if (hour < AFTERNOON_HOUR) {
    return "morning";
  }
  return hour < EVENING_HOUR ? "afternoon" : "evening";
}

export class NewTabClock {
  #window;
  #translate;
  #timer = 0;
  #shown = null;
  #greeting;
  #clock;
  #time;
  #date;

  constructor(document, translate) {
    this.#window = document.defaultView;
    this.#translate = translate;
    this.#greeting = document.createElement("h1");
    this.#greeting.className = "greeting";
    this.#clock = document.createElement("div");
    this.#clock.className = "clock";
    this.#time = document.createElement("time");
    this.#date = document.createElement("span");
    this.#clock.append(this.#time, this.#date);
    document.body.append(this.#clock);
    document.addEventListener("visibilitychange", () => this.#update());
  }

  get greeting() {
    return this.#greeting;
  }

  show({ greetingName, clock }) {
    this.#shown = { greetingName, ...clock };
    this.#clock.dataset.place = clock.place;
    this.#update();
  }

  #update() {
    this.#window.clearTimeout(this.#timer);
    if (this.#window.document.hidden || !this.#shown) {
      return;
    }
    const now = new Date();
    const { greetingName: name, hours, date } = this.#shown;
    this.#greeting.textContent = this.#translate(
      `new-tab-good-${partOfDay(now)}`,
      { name }
    );
    this.#time.textContent = timeText(now, hours);
    this.#date.textContent = dateText(now, date);
    this.#timer = this.#window.setTimeout(
      () => this.#update(),
      MINUTE_MS - (now % MINUTE_MS)
    );
  }
}
