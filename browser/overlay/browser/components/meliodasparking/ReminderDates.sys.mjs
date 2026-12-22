const MORNING_HOUR = 9;
const DAYS_IN_WEEK = 7;
const MONDAY = 1;

function morningIn(days, now) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(MORNING_HOUR, 0, 0, 0);
  return date.getTime();
}

export function tomorrowMorning(now = Date.now()) {
  return morningIn(1, now);
}

export function nextMondayMorning(now = Date.now()) {
  const daysAway =
    (MONDAY - new Date(now).getDay() + DAYS_IN_WEEK) % DAYS_IN_WEEK;
  return morningIn(daysAway || DAYS_IN_WEEK, now);
}

export function toInputValue(time) {
  if (!time) {
    return "";
  }
  const date = new Date(time);
  const localTime = time - date.getTimezoneOffset() * 60 * 1000;
  return new Date(localTime).toISOString().slice(0, 16);
}

export function fromInputValue(value) {
  return value ? new Date(value).getTime() : 0;
}
