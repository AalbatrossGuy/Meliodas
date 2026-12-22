import { readFileSync } from "node:fs";
import postcss from "postcss";

const declarations = [];
const problems = [];

for (const file of process.argv.slice(2)) {
  try {
    const sheet = postcss.parse(readFileSync(file, "utf8"), { from: file });
    sheet.walkDecls(({ prop, value, source }) => {
      declarations.push({ file, prop, value, line: source.start.line });
    });
  } catch (error) {
    problems.push(`${file}:${error.line} CSS does not parse: ${error.reason}`);
  }
}

process.stdout.write(JSON.stringify({ declarations, problems }));
