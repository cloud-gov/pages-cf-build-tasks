import {
  LinkChecker,
  LinkState,
} from 'linkinator';
import {
  mkdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import {
  normalizeLinkResults,
} from './normalize-broken-links.js';

function getArg(name, fallback = undefined) {
  const index = process.argv.indexOf(name);

  if (index === -1) {
    return fallback;
  }

  const value = process.argv[index + 1];

  if (
    !value ||
    value.startsWith('--')
  ) {
    throw new Error(
      `Missing value for ${name}`,
    );
  }

  return value;
}

const target = getArg(
  '--target',
  'http://localhost:4173',
);

const outputDir = getArg(
  '--outputDir',
  './output',
);

const checker = new LinkChecker();
const linkEvents = [];

checker.on('pagestart', (url) => {
  console.log(
    `\n[PAGE] ${url.href ?? url}`,
  );
});

checker.on('link', (result) => {
  linkEvents.push(result);

  console.log('[LINK]', {
    url: result.url,
    parent: result.parent,
    status: result.status,
    state:
      LinkState[result.state] ??
      result.state,
    failureCount:
      result.failureDetails?.length ??
      0,
  });
});

console.log(`Scanning ${target}\n`);

const scanStartedAt = new Date();
const scanStartTime = performance.now();

const result = await checker.check({
  path: target,
  recurse: true,

  // Deliberately deterministic for POC.
  concurrency: 1,

  // Don't let a request hang indefinitely.
  timeout: 5_000,

  // Demonstrate URL exclusion
  linksToSkip: [
    '/excluded\\.html$',

    // domain/origin exclustion
    ':4175/',
  ],
});

const scanEndedAt = new Date();
const scanDurationMs =
  performance.now() - scanStartTime;

console.log(
  '\n==============================',
);
console.log('FINAL RESULT');
console.log(
  '==============================\n',
);

console.dir(result, {
  depth: null,
  colors: true,
});

console.log(
  '\n==============================',
);
console.log(
  'SHARED DESTINATION CHECK',
);
console.log(
  '==============================\n',
);

const shared = linkEvents.filter(
  (link) => {
    try {
      return (
        new URL(link.url).pathname ===
        '/shared-missing.html'
      );
    } catch {
      return false;
    }
  },
);

console.log(
  `link events for /shared-missing.html: ${shared.length}`,
);

for (const link of shared) {
  console.log({
    url: link.url,
    parent: link.parent,
    status: link.status,
    state:
      LinkState[link.state] ??
      link.state,
  });
}

console.log(
  '\n==============================',
);
console.log('LINKINATOR SUMMARY');
console.log(
  '==============================\n',
);

const linkinatorSummary =
  linkEvents.reduce(
    (acc, link) => {
      const state =
        LinkState[link.state] ??
        String(link.state);

      acc[state] =
        (acc[state] ?? 0) + 1;

      return acc;
    },
    {},
  );

console.table(linkinatorSummary);

const normalizedReport =
  normalizeLinkResults(result.links);

const scanMetaData = {
  startedAt: scanStartedAt.toISOString(),
  completedAt: scanEndedAt.toISOString(),
  durationMs: Math.round(scanDurationMs),

  configuration: {
    concurrency: 1,
    timeoutMs: 5_000,
  },

  results: {
    totalLinkOccurrences:
      result.links.length,
    totalBrokenDestinations:
      normalizedReport
        .linkCheckSummary
        .totalBrokenDestinations,
    totalBrokenOccurrences:
      normalizedReport
        .linkCheckSummary
        .totalBrokenOccurrences,
    totalUnverifiedDestinations:
      normalizedReport
        .linkCheckSummary
        .totalUnverifiedDestinations,
    totalUnverifiedOccurrences:
      normalizedReport
        .linkCheckSummary
        .totalUnverifiedOccurrences,
  },

  completed: true,
}

const report = {
  scan: scanMetaData,
  ...normalizedReport
}
console.log(
  '\n==============================',
);
console.log(
  'NORMALIZED LINK CHECK REPORT',
);
console.log(
  '==============================\n',
);

console.log(
  '\n==============================',
);
console.log('SCAN METRICS');
console.log(
  '==============================\n',
);

console.table({
  'Duration (ms)':
    Math.round(scanDurationMs),
  'Link occurrences':
    result.links.length,
  'Broken destinations':
    normalizedReport
      .linkCheckSummary
      .totalBrokenDestinations,
  'Broken occurrences':
    normalizedReport
      .linkCheckSummary
      .totalBrokenOccurrences,
  'Unverified destinations':
    normalizedReport
      .linkCheckSummary
      .totalUnverifiedDestinations,
});

console.dir(normalizedReport, {
  depth: null,
  colors: true,
});

await mkdir(outputDir, {
  recursive: true,
});

const outputFile = join(
  outputDir,
  'broken-links.json',
);

await writeFile(
  outputFile,
  JSON.stringify(
    report,
    null,
    2,
  ),
  'utf8',
);

console.log(
  `\nReport written to ${outputFile}`,
);
