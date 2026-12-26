import {
  create,
  day,
  dayTime,
  fact,
  facts,
  releaseFacts,
  row,
  shownDay,
  shownMoment,
  text,
} from "chrome://browser/content/meliodastransparency/factRows.mjs";

const SHOWN_AT_FIRST = 5;

function releaseRow(release, { releases, ownReleases }) {
  const { version, engine, date, build, changes, buildId, isUnlisted } = release;
  const firefox = releases.find(entry => entry.version === engine);
  const details = {
    build: build ?? 0,
    engine,
    date: firefox ? day(firefox.date) : "",
  };
  return {
    time: dayTime(date),
    element: row({
      id: `release-${version}-${build ?? 0}`,
      icon: "release",
      title: text("strong", "", "transparency-log-release", {
        version,
        kind: isUnlisted ? "built" : "published",
      }),
      details: text("small", "", "transparency-log-release-details", details),
      value: day(date),
      more: [
        ...(changes ? [create("p", "", changes)] : []),
        ...(buildId
          ? [facts([fact("transparency-build-number", buildId)])]
          : []),
        ...(firefox ? [releaseFacts(firefox, ownReleases)] : []),
      ],
    }),
  };
}

function deviceRow({ kind, version, buildId, time, isSigned }, isSelfUpdating) {
  return {
    time,
    element: row({
      id: `device-${kind}-${time}`,
      icon: "device",
      title: text("strong", "", "transparency-log-device", { kind, version }),
      details: text("small", "", "transparency-this-device"),
      value: shownDay(time),
      more: [
        text("p", "", "transparency-log-device-details", {
          kind,
          signed: isSigned && isSelfUpdating ? "yes" : "no",
        }),
        facts([
          fact("transparency-build-number", buildId),
          fact("transparency-time", shownMoment(time)),
        ]),
      ],
    }),
  };
}

export function logRows(snapshot, isWhole) {
  const rows = [
    ...snapshot.log.map(entry => deviceRow(entry, snapshot.isSelfUpdating)),
    ...snapshot.ownReleases.map(release => releaseRow(release, snapshot)),
  ]
    .sort((first, second) => second.time - first.time)
    .map(({ element }) => element);
  return {
    count: rows.length,
    shown: isWhole ? rows : rows.slice(0, SHOWN_AT_FIRST),
  };
}
