export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function validateRequest(
  source,
  schema,
  invalid = (issues) =>
    new ApiError(
      400,
      'VALIDATION_ERROR',
      'Request validation failed.',
      issues.map(({ path, message, code }) => ({
        field: path[0] ?? source,
        message: code === 'unrecognized_keys' ? 'Unexpected fields.' : message,
      })),
    ),
) {
  return (request, response, next) => {
    const result = schema.safeParse(request[source]);
    if (!result.success) return next(invalid(result.error.issues));
    response.locals[source] = result.data;
    next();
  };
}

export function handleError(error, _request, response, next) {
  if (response.headersSent)
    return next(new Error('API response could not be completed.'));

  if (error.type === 'entity.parse.failed') {
    error = new ApiError(
      400,
      'INVALID_BODY',
      'Request body must contain valid JSON.',
    );
  } else if (error.type === 'entity.too.large') {
    error = new ApiError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
  } else if (error.status === 415) {
    error = new ApiError(
      415,
      'UNSUPPORTED_BODY',
      'Request body encoding is unsupported.',
    );
  }

  if (!(error instanceof ApiError)) {
    console.error('Unexpected API request error.');
    error = new ApiError(
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred.',
    );
  }

  const { status, code, message, details } = error;
  response.status(status).json({ error: { code, message, details } });
}

export function restrictOrigin(frontendOrigin) {
  return (request, response, next) => {
    response.vary('Origin');
    const allowed = request.get('Origin') === frontendOrigin;

    if (allowed) {
      response.set({
        'Access-Control-Allow-Origin': frontendOrigin,
        'Access-Control-Allow-Credentials': 'true',
      });
    }

    if (request.method === 'OPTIONS') {
      if (!allowed)
        return next(
          new ApiError(
            403,
            'ORIGIN_FORBIDDEN',
            'Request origin is not allowed.',
          ),
        );
      return response
        .set({
          'Access-Control-Allow-Methods':
            'GET, HEAD, POST, PUT, PATCH, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        })
        .sendStatus(204);
    }

    next();
  };
}

export function requireTrustedOrigin(frontendOrigin) {
  return (request, _response, next) => {
    if (
      !['GET', 'HEAD'].includes(request.method) &&
      request.get('Origin') !== frontendOrigin
    ) {
      return next(
        new ApiError(403, 'ORIGIN_FORBIDDEN', 'Request origin is not allowed.'),
      );
    }

    next();
  };
}

export function rateLimit(maxAttempts, windowMs) {
  const clients = new Map();
  let nextSweep = 0;

  return (request, response, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, entry] of clients) {
        if (entry.expiresAt <= now) clients.delete(key);
      }
      nextSweep = now + windowMs;
    }

    const key = request.ip;
    let entry = clients.get(key);
    if (!entry || entry.expiresAt <= now) {
      if (!entry && clients.size >= 10_000) {
        response.set(
          'Retry-After',
          String(Math.ceil((nextSweep - now) / 1000)),
        );
        return next(
          new ApiError(
            429,
            'RATE_LIMITED',
            'Too many attempts. Try again later.',
          ),
        );
      }
      entry = { count: 0, expiresAt: now + windowMs };
      clients.set(key, entry);
    }

    if (entry.count >= maxAttempts) {
      response.set(
        'Retry-After',
        String(Math.ceil((entry.expiresAt - now) / 1000)),
      );
      return next(
        new ApiError(
          429,
          'RATE_LIMITED',
          'Too many attempts. Try again later.',
        ),
      );
    }

    entry.count++;
    next();
  };
}
