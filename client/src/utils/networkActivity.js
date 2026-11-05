import api from '../services/api';

// Pages own their data fetching, so the layout cannot tell when a remounted page has
// finished loading. Every page goes through the shared axios instance, so tracking its
// in-flight requests gives the indicator an accurate "page is still loading" signal
// without changing page code.
const MIN_VISIBLE_MS = 600;
const GRACE_MS = 500;
const TIMEOUT_MS = 10000;

const activeRequests = new Set();
let nextRequestId = 0;
let instrumented = false;

const instrument = () => {
  if (instrumented) return;
  instrumented = true;

  api.interceptors.request.use((config) => {
    config.famsRequestId = ++nextRequestId;
    activeRequests.add(config.famsRequestId);
    return config;
  });

  api.interceptors.response.use(
    (response) => {
      if (response.config?.famsRequestId) activeRequests.delete(response.config.famsRequestId);
      return response;
    },
    (error) => {
      if (error.config?.famsRequestId) activeRequests.delete(error.config.famsRequestId);
      return Promise.reject(error);
    },
  );
};

const hasPendingSince = (baseline) => {
  for (const id of activeRequests) {
    if (id > baseline) return true;
  }

  return false;
};

// Resolves once the remounted page's requests have settled, never before `minMs` (so the
// spinner does not flash), and never later than `timeoutMs` (so a hung request cannot
// strand the indicator). Requests that were already in flight before the refresh are
// ignored via the request-id baseline.
export const waitForPageSettled = ({
  minMs = MIN_VISIBLE_MS,
  graceMs = GRACE_MS,
  timeoutMs = TIMEOUT_MS,
} = {}) => {
  instrument();

  const baseline = nextRequestId;
  const startedAt = performance.now();
  let sawRequest = false;

  return new Promise((resolve) => {
    const check = () => {
      const elapsed = performance.now() - startedAt;
      const pending = hasPendingSince(baseline);
      if (pending) sawRequest = true;

      if (elapsed >= timeoutMs) {
        resolve();
        return;
      }

      if (elapsed >= minMs && !pending && (sawRequest || elapsed >= graceMs)) {
        resolve();
        return;
      }

      setTimeout(check, 16);
    };

    check();
  });
};
