import { LinkState } from 'linkinator';

const CONFIRMED_BROKEN_STATUSES =
  new Set([
    404,
    410,
  ]);

const UNVERIFIED_STATUSES =
  new Set([
    0,
    401,
    403,
    408,
    425,
    429,
  ]);

function getLinkState(link) {
  return (
    LinkState[link.state] ??
    String(link.state)
  );
}

function getFailureReason(link) {
  const failureDetails =
    link.failureDetails ?? [];

  const timeoutFailure =
    failureDetails.find((detail) => {
      const name = detail?.name ?? '';
      const message = detail?.message ?? '';

      return (
        name === 'TimeoutError' ||
        message.toLowerCase().includes(
          'timeout',
        )
      );
    });

  if (timeoutFailure) {
    return {
      type: 'TIMEOUT',
      message:
        timeoutFailure.message ??
        'The destination did not respond before the request timed out.',
    };
  }

  if (link.status === 0) {
    return {
      type: 'REQUEST_FAILED',
      message:
        'The destination could not be verified because no HTTP response was received.',
    };
  }

  if (link.status === 401) {
    return {
      type: 'AUTHENTICATION_REQUIRED',
      message:
        'The destination requires authentication.',
    };
  }

  if (link.status === 403) {
    return {
      type: 'REQUEST_BLOCKED',
      message:
        'The destination rejected or blocked the automated request.',
    };
  }

  if (link.status === 408) {
    return {
      type: 'REQUEST_TIMEOUT',
      message:
        'The destination returned HTTP 408.',
    };
  }

  if (link.status === 425) {
    return {
      type: 'REQUEST_RETRY_REQUIRED',
      message:
        'The destination returned HTTP 425.',
    };
  }

  if (link.status === 429) {
    return {
      type: 'RATE_LIMITED',
      message:
        'The destination returned HTTP 429.',
    };
  }

  if (link.status >= 500) {
    return {
      type: 'SERVER_ERROR',
      message:
        `The destination returned HTTP ${link.status}.`,
    };
  }

  return {
    type: 'UNVERIFIED',
    message:
      link.status > 0
        ? `The destination returned HTTP ${link.status}, but the result was not classified as a confirmed broken link.`
        : 'The destination could not be verified.',
  };
}

function classifyLink(link) {
  const state = getLinkState(link);

  if (state !== 'BROKEN') {
    return null;
  }

  if (
    CONFIRMED_BROKEN_STATUSES.has(
      link.status,
    )
  ) {
    return {
      category: 'BROKEN',
      reason: {
        type: 'HTTP_ERROR',
        message:
          `The destination returned HTTP ${link.status}.`,
      },
    };
  }

  if (
    UNVERIFIED_STATUSES.has(link.status) ||
    link.status >= 500
  ) {
    return {
      category: 'UNVERIFIED',
      reason: getFailureReason(link),
    };
  }

  // Avoid presenting an ambiguous Linkinator failure
  // as a confirmed broken destination.
  return {
    category: 'UNVERIFIED',
    reason: getFailureReason(link),
  };
}

function addOccurrence(
  destinationsByUrl,
  link,
  classification,
) {
  let destination =
    destinationsByUrl.get(link.url);

  if (!destination) {
    destination = {
      url: link.url,
      status: link.status,
      occurrenceCount: 0,
      occurrences: [],
    };

    if (
      classification.category ===
      'UNVERIFIED'
    ) {
      destination.reason =
        classification.reason;
    }

    destinationsByUrl.set(
      link.url,
      destination,
    );
  }

  destination.occurrences.push({
    sourceUrl: link.parent ?? null,
    displayText:
      link.displayText ?? null,
  });

  destination.occurrenceCount += 1;
}

function countOccurrences(destinations) {
  return destinations.reduce(
    (total, destination) =>
      total +
      destination.occurrenceCount,
    0,
  );
}

function isHttpUrl(value) {
  try {
    const protocol = new URL(value).protocol;

    return protocol === 'http:' ||
      protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeLinkResults(links) {
  const brokenLinksByUrl = new Map();
  const unverifiedLinksByUrl =
    new Map();

  for (const link of links) {
    if (!isHttpUrl(link.url)) {
      continue;
    }
    
    const classification =
      classifyLink(link);

    if (!classification) {
      continue;
    }

    const destinationsByUrl =
      classification.category ===
      'BROKEN'
        ? brokenLinksByUrl
        : unverifiedLinksByUrl;

    addOccurrence(
      destinationsByUrl,
      link,
      classification,
    );
  }

  const brokenLinks = [
    ...brokenLinksByUrl.values(),
  ];

  const unverifiedLinks = [
    ...unverifiedLinksByUrl.values(),
  ];

  return {
    linkCheckSummary: {
      totalBrokenDestinations:
        brokenLinks.length,
      totalBrokenOccurrences:
        countOccurrences(brokenLinks),
      totalUnverifiedDestinations:
        unverifiedLinks.length,
      totalUnverifiedOccurrences:
        countOccurrences(
          unverifiedLinks,
        ),
    },
    brokenLinks,
    unverifiedLinks,
  };
}
