import http from 'node:http';

// Primary site crawled recursively by Linkinator.
const SITE_PORT = 4173;

// Separate origin used to simulate external destinations.
const EXTERNAL_PORT = 4174;

// Must be longer than the runner's 5-second timeout.
const SLOW_RESPONSE_DELAY_MS = 20_000;

const EXCLUDED_DOMAIN_PORT = 4175;

const html = (body) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Linkinator POC</title>
  </head>
  <body>
    ${body}
  </body>
</html>`;

const excludedDomainRoutes = {
  '/page-one.html': {
    status: 404,
    contentType: 'text/plain',
    body: 'Excluded domain failure one',
  },

  '/page-two.html': {
    status: 404,
    contentType: 'text/plain',
    body: 'Excluded domain failure two',
  },
};

const logExcludedDomainRequest =
  createRequestLogger('EXCLUDED-DOMAIN');

const excludedDomainServer =
  http.createServer((req, res) => {
    const url = getRequestUrl(
      req,
      EXCLUDED_DOMAIN_PORT,
    );

    logExcludedDomainRequest(req, url);

    handleRoute({
      res,
      route:
        excludedDomainRoutes[url.pathname],
      pathname: url.pathname,
    });
  });

function getRequestUrl(req, fallbackPort) {
  const host =
    req.headers.host ??
    `localhost:${fallbackPort}`;

  return new URL(
    req.url ?? '/',
    `http://${host}`,
  );
}

function getExternalBaseUrl(req) {
  const hostHeader =
    req.headers.host ??
    `localhost:${SITE_PORT}`;

  // Preserve the hostname used by the caller while
  // replacing the primary site's port.
  const hostname = new URL(
    `http://${hostHeader}`,
  ).hostname;

  return `http://${hostname}:${EXTERNAL_PORT}`;
}

function getExcludedDomainBaseUrl(req) {
  const hostHeader =
    req.headers.host ??
    `localhost:${SITE_PORT}`;

  const hostname = new URL(
    `http://${hostHeader}`,
  ).hostname;

  return `http://${hostname}:${EXCLUDED_DOMAIN_PORT}`;
}

function sendResponse(res, {
  status = 200,
  contentType = 'text/plain',
  headers = {},
  body = '',
}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    ...headers,
  });

  res.end(body);
}

function createRequestLogger(name) {
  const requestCounts = new Map();

  return (req, url) => {
    const key = url.pathname;
    const count =
      requestCounts.get(key) ?? 0;

    requestCounts.set(key, count + 1);

    console.log(
      `[${name}] ${req.method} ${url.pathname} ` +
      `(request #${count + 1})`,
    );
  };
}

const logSiteRequest =
  createRequestLogger('SITE');

const logExternalRequest =
  createRequestLogger('EXTERNAL');

function getSiteRoutes(req) {
  const excludedDomainBaseUrl = getExcludedDomainBaseUrl(req);
  const externalBaseUrl =
    getExternalBaseUrl(req);

  return {
    '/': {
      status: 200,
      contentType: 'text/html',
      body: html(`
        <h1>Linkinator fixture site</h1>

        <h2>Internal destinations</h2>

        <ul>
          <li>
            <a href="/existing.html">
              Working internal link
            </a>
          </li>
          <li>
            <a href="/missing.html">
              Broken internal link
            </a>
          </li>
          <li>
            <a href="/redirect">
              Working redirect
            </a>
          </li>
          <li>
            <a href="/page-a.html">
              Page A
            </a>
          </li>
          <li>
            <a href="/page-b.html">
              Page B
            </a>
          </li>
          <li>
            <a href="/documents/missing.pdf">
              Missing PDF
            </a>
          </li>
        </ul>

        <img
          src="/images/missing.jpg"
          alt="Missing test image"
        >

        <h2>External destinations</h2>

        <ul>
          <li>
            <a href="${externalBaseUrl}/existing.html">
              Working external link
            </a>
          </li>
          <li>
            <a href="${externalBaseUrl}/missing.html">
              Broken external link
            </a>
          </li>
          <li>
            <a href="${externalBaseUrl}/excluded.html">
              Excluded external link
            </a>
          </li>
          <li>
            <a href="${externalBaseUrl}/slow.html">
              External link that times out
            </a>
          </li>
          <li>
            <a href="${excludedDomainBaseUrl}/page-one.html">
              Excluded domain page one
            </a>
          </li>
          <li>
            <a href="${excludedDomainBaseUrl}/page-two.html">
              Excluded domain page two
            </a>
          </li>
        </ul>

        <h2>HTTP status scenarios</h2>
        <ul>
          <li><a href="/gone.html">HTTP 410 Gone</a></li>
          <li><a href="/forbidden.html">HTTP 403 Forbidden</a></li>
          <li><a href="/rate-limited.html">HTTP 429 Rate Limited</a></li>
          <li><a href="/server-error.html">HTTP 503 Unavailable</a></li>
        </ul>

        <h2>Unsupported URL schemes</h2>
        <ul>
          <li><a href="mailto:test@example.gov">Email contact</a></li>
          <li><a href="tel:555123457">Telephone contact</a></li>
        </ul>
      `),
    },

    '/existing.html': {
      status: 200,
      contentType: 'text/html',
      body: html(`
        <h1>Existing page</h1>
        <a href="/">Home</a>
      `),
    },

    '/page-a.html': {
      status: 200,
      contentType: 'text/html',
      body: html(`
        <h1>Page A</h1>

        <a href="/shared-missing.html">
          First reference to shared broken link
        </a>
      `),
    },

    '/page-b.html': {
      status: 200,
      contentType: 'text/html',
      body: html(`
        <h1>Page B</h1>

        <a href="/shared-missing.html">
          Second reference to shared broken link
        </a>
      `),
    },

    '/redirect': {
      status: 302,
      headers: {
        Location: '/existing.html',
      },
    },

    '/gone.html': {
      status: 410,
      body: 'Resource permanently removed',
    },

    '/forbidden.html': {
      status: 403,
      body: 'Access forbidden',
    },

    '/rate-limited.html': {
      status: 429,
      headers: {
        'Retry-After': '1',
      },
      body: 'Rate limit exceeded',
    },

    '/server-error.html': {
      status: 503,
      body: 'Service temporarily unavailable',
    },
  };
}

const externalRoutes = {
  '/existing.html': {
    status: 200,
    contentType: 'text/html',
    body: html(`
      <h1>Working external destination</h1>

      <p>
        This page should be validated but should not
        be recursively crawled.
      </p>

      <a href="/should-not-be-crawled.html">
        Link that proves external recursion is disabled
      </a>
    `),
  },

  '/missing.html': {
    status: 404,
    contentType: 'text/plain',
    body: 'Simulated broken external destination',
  },

  '/excluded.html': {
    status: 404,
    contentType: 'text/plain',
    body: 'This destination should be excluded',
  },

  '/slow.html': {
    delayMs: SLOW_RESPONSE_DELAY_MS,
    status: 200,
    contentType: 'text/plain',
    body: 'Delayed external response',
  },

  '/should-not-be-crawled.html': {
    status: 404,
    contentType: 'text/plain',
    body:
      'Linkinator should not discover this destination',
  },
};

function handleRoute({
  res,
  route,
  pathname,
}) {
  if (!route) {
    sendResponse(res, {
      status: 404,
      body: `Not found: ${pathname}`,
    });

    return;
  }

  const send = () => {
    sendResponse(res, route);
  };

  if (route.delayMs) {
    setTimeout(send, route.delayMs);
    return;
  }

  send();
}

const siteServer = http.createServer(
  (req, res) => {
    const url = getRequestUrl(
      req,
      SITE_PORT,
    );

    logSiteRequest(req, url);

    const routes = getSiteRoutes(req);

    handleRoute({
      res,
      route: routes[url.pathname],
      pathname: url.pathname,
    });
  },
);

const externalServer = http.createServer(
  (req, res) => {
    const url = getRequestUrl(
      req,
      EXTERNAL_PORT,
    );

    logExternalRequest(req, url);

    handleRoute({
      res,
      route: externalRoutes[url.pathname],
      pathname: url.pathname,
    });
  },
);

siteServer.listen(SITE_PORT, '0.0.0.0', () => {
  console.log('');
  console.log(
    `Fixture site listening on port ${SITE_PORT}`,
  );
});

externalServer.listen(
  EXTERNAL_PORT, '0.0.0.0',
  () => {
    console.log(
      `External fixture listening at ` +
      `http://localhost:${EXTERNAL_PORT}`,
    );

    console.log('');
    console.log(
      'Important internal destinations:',
    );
    console.log('  /missing.html');
    console.log('  /shared-missing.html');
    console.log(
      '  /images/missing.jpg',
    );
    console.log(
      '  /documents/missing.pdf',
    );
    console.log('  /redirect');

    console.log('');
    console.log(
      'Important external destinations:',
    );
    console.log('  /existing.html');
    console.log('  /missing.html');
    console.log('  /excluded.html');
    console.log('  /slow.html');
    console.log(
      '  /should-not-be-crawled.html',
    );

    console.log('');
    console.log(
      `Slow response delay: ` +
      `${SLOW_RESPONSE_DELAY_MS} ms`,
    );
    console.log('');
  },
);

excludedDomainServer.listen(
  EXCLUDED_DOMAIN_PORT, '0.0.0.0',
  () => {
    console.log(
      `Excluded-domain fixture listening at ` +
      `http://localhost:${EXCLUDED_DOMAIN_PORT}`,
    )
  }
)

function shutdown() {
  console.log(
    '\nShutting down fixture servers...',
  );

  siteServer.close();
  externalServer.close();
  excludedDomainServer.close();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
