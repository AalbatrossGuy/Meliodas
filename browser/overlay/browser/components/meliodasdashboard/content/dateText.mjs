function formatter(options, locale = "en-GB") {
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    ...options,
  });
  return date => format.format(date);
}

const weekdayText = formatter({ weekday: "long" });
export const dayAndMonth = formatter({ day: "numeric", month: "long" });
export const shortMonth = formatter({ month: "short" }, "en-US");
export const shortWeekday = formatter({ weekday: "short" });
export const longWeekday = weekdayText;

export function fullDay(date) {
  return `${weekdayText(date)} ${dayAndMonth(date)}`;
}
