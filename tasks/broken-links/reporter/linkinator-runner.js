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

const scanHost = target;

const scanStartedAt = new Date();
const scanStartTime = performance.now();

const scanConfiguration = {
  concurrency: 4,
  timeoutMs: 15_000,
}

let linksChecked = 0;
let pagesStarted = 0;

checker.on('link', () => {
  linksChecked += 1;
});

checker.on('pagestart', () => {
  pagesStarted += 1;
});

const heartbeat = setInterval(() => {
  console.log('[SCAN PROGRESS]', {
    linksChecked,
    pagesStarted,
    elapsedSeconds: Math.round(process.uptime()),
  });
}, 30000);

const RETRYABLE_EXTENSIONS = new Set([
  '.pdf',
  '.xml',
  '.webp',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.svg',
  '.zip',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

function shouldRevalidate(link) {
  if (link.status !== 0) {
    return false;
  }

  try {
    const url = new URL(link.url);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return false;
    }

    const extension = url.pathname
      .toLowerCase()
      .match(/\.[a-z0-9]+$/)?.[0];

    return RETRYABLE_EXTENSIONS.has(extension);
  } catch {
    return false;
  }
}

let result;

console.log('[STAGE] Starting initial crawl')
// Work around an intermittent Linkinator async lifecycle issue where Node.js
// exits while checker.check() is still pending. The heartbeat keeps the event
// loop active until the crawl finishes. Root cause remains under investigation.
try {
  result = await checker.check({
    path: target,
    recurse: true,

    // Deliberately deterministic for POC.
    concurrency: scanConfiguration.concurrency,

    // Don't let a request hang indefinitely.
    timeout: scanConfiguration.timeoutMs,

    retry: false,
    retryErrors: false,

    // Demonstrate URL exclusion
    linksToSkip: [
      '/excluded\\.html$',

      // domain/origin exclustion
      ':4175/',
    ],
  });
} finally {
  clearInterval(heartbeat);
}

console.log('[STAGE] Initial crawl completed')
const MAX_REVALIDATIONS = 50;

const allRetryUrls = [
  ...new Set(
    result.links
      .filter(shouldRevalidate)
      .map(link => link.url)
  )
];

const retryUrls = allRetryUrls.slice(0, MAX_REVALIDATIONS);

async function revalidateDestinations(urls) {
  if (urls.length === 0) {
    return new Map();
  }

  const retryChecker = new LinkChecker();

  const retryResult = await retryChecker.check({
    path: urls,
    recurse: false,
    concurrency: 2,
    timeout: 15000,
    retry: false,
    retryErrors: false,
  });

  return new Map(
    retryResult.links.map(link => [
      link.url,
      link,
    ])
  );
}

const revalidationStarted = Date.now();

console.log('[STAGE] Starting revalidation', revalidationStarted)

const retryResults = await revalidateDestinations(
  retryUrls
);

console.log('[STAGE] Revalidation completed: ', Date.now() - revalidationStarted)

const mergedLinks = result.links.map(link => {
  const retry = retryResults.get(link.url);

  if (!retry || retry.status === 0) {
    return link;
  }

  return {
    ...link,
    status: retry.status,
    state: retry.state,
    failureDetails: retry.failureDetails,
  };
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
  normalizeLinkResults(mergedLinks);

const scanMetaData = {
  host: scanHost,
  startedAt: scanStartedAt.toISOString(),
  completedAt: scanEndedAt.toISOString(),
  durationMs: Math.round(scanDurationMs),

  configuration: scanConfiguration,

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

console.log('[REVALIDATION SUMMARY]', {
  eligible: allRetryUrls.length,
  attempted: retryUrls.length,
  recovered: [...retryResults.values()].filter(
    link => link.status >= 200 && link.status < 300
  ).length,
  skippedDueToLimit: allRetryUrls.length - retryUrls.length,
});
