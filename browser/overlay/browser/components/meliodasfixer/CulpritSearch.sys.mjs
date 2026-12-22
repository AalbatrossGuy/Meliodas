const MAX_REFRESHES = 3;

async function workableCandidates(listCandidates, worksWithout) {
  let candidates = [];
  for (let attempt = 0; attempt < MAX_REFRESHES; attempt++) {
    const refreshed = listCandidates();
    if (refreshed.length === candidates.length) {
      return null;
    }
    candidates = refreshed;
    if (await worksWithout(candidates)) {
      return candidates;
    }
  }
  return null;
}

async function lastNeededPosition(candidates, culprits, worksWithout) {
  let brokenLength = 0;
  let workingLength = candidates.length;
  while (workingLength - brokenLength > 1) {
    const middle = Math.floor((brokenLength + workingLength) / 2);
    if (await worksWithout([...culprits, ...candidates.slice(0, middle)])) {
      workingLength = middle;
    } else {
      brokenLength = middle;
    }
  }
  return workingLength - 1;
}

export async function findCulprits(listCandidates, worksWithout) {
  let candidates = await workableCandidates(listCandidates, worksWithout);
  if (!candidates) {
    return null;
  }
  const culprits = [];
  while (candidates.length) {
    const position = await lastNeededPosition(
      candidates,
      culprits,
      worksWithout
    );
    culprits.push(candidates[position]);
    candidates = candidates.slice(0, position);
    if (await worksWithout(culprits)) {
      break;
    }
  }
  return culprits;
}
