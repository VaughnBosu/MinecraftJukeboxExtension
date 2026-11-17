"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  Moderok: () => Moderok,
  buildUninstallUrl: () => buildUninstallUrl,
  normalizeConfig: () => normalizeConfig,
  sanitizeProperties: () => sanitizeProperties,
  utcDateStamp: () => utcDateStamp
});
module.exports = __toCommonJS(src_exports);

// src/version.ts
var SDK_VERSION = "1.0.1";

// src/context.ts
var cachedContext = null;
function parseBrowser(ua) {
  const firefox = /Firefox\/([\d.]+)/.exec(ua);
  if (firefox) return { browser: "firefox", browserVersion: firefox[1] };
  const edge = /Edg\/([\d.]+)/.exec(ua);
  if (edge) return { browser: "edge", browserVersion: edge[1] };
  const chromeMatch = /Chrome\/([\d.]+)/.exec(ua);
  if (!chromeMatch) return { browser: "unknown", browserVersion: "unknown" };
  const browser = /OPR\/|Brave\/|Vivaldi\//.test(ua) ? "other_chromium" : "chrome";
  return { browser, browserVersion: chromeMatch[1] };
}
function parseOs(platform, ua) {
  const source = `${platform} ${ua}`;
  if (/Android/i.test(source)) return "Android";
  if (/CrOS/i.test(source)) return "ChromeOS";
  if (/Win/i.test(source)) return "Windows";
  if (/Mac/i.test(source)) return "MacOS";
  if (/Linux/i.test(source)) return "Linux";
  return "unknown";
}
function detectSource() {
  if (typeof ServiceWorkerGlobalScope !== "undefined" && globalThis instanceof ServiceWorkerGlobalScope) {
    return "background";
  }
  const href = typeof location === "undefined" ? "" : location.href;
  const protocol = typeof location === "undefined" ? "" : location.protocol;
  if (protocol !== "chrome-extension:" && protocol !== "moz-extension:" && protocol !== "extension:") {
    return typeof chrome !== "undefined" && chrome.runtime?.id ? "content_script" : "unknown";
  }
  if (/side[_-]?panel/i.test(href)) return "side_panel";
  if (/options/i.test(href)) return "options";
  if (/popup/i.test(href)) return "popup";
  return "extension_page";
}
function collectContext() {
  if (cachedContext) return cachedContext;
  const nav = typeof navigator === "undefined" ? void 0 : navigator;
  const ua = nav?.userAgent ?? "";
  const browser = parseBrowser(ua);
  const extensionId = typeof chrome !== "undefined" && chrome.runtime?.id ? chrome.runtime.id : "unknown";
  const extensionVersion = typeof chrome !== "undefined" && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : "unknown";
  cachedContext = {
    sdkVersion: SDK_VERSION,
    extensionId,
    extensionVersion,
    browser: browser.browser,
    browserVersion: browser.browserVersion,
    os: parseOs(nav?.userAgentData?.platform ?? nav?.platform ?? "", ua),
    locale: nav?.language ?? "unknown",
    source: detectSource()
  };
  return cachedContext;
}

// src/properties.ts
function debugLog(enabled, level, message) {
  if (!enabled) return;
  console[level](`[moderok] ${message}`);
}
function sanitizeProperties(input, debug = false) {
  if (!input) return void 0;
  const clean = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
      continue;
    }
    debugLog(debug, "warn", `Dropped unsupported event property "${key}".`);
  }
  return Object.keys(clean).length ? clean : void 0;
}

// src/errors.ts
function isEventTargetLike(value) {
  return !!value && typeof value === "object" && typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}
var MAX_MESSAGE_LENGTH = 500;
var MAX_STACK_LENGTH = 1800;
var MAX_FILENAME_LENGTH = 300;
var DEDUPE_WINDOW_MS = 6e4;
var RATE_LIMIT_WINDOW_MS = 6e4;
var RATE_LIMIT_MAX_EVENTS = 20;
var MAX_DEDUPE_KEYS = 100;
function truncate(value, maxLength) {
  if (!value) return void 0;
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}\u2026` : value;
}
function normalizeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function stringifyUnknown(value) {
  if (value == null) return void 0;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Error) {
    return value.message || value.name;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
function hashString(input) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
function normalizeErrorLike(error) {
  if (error instanceof Error) {
    return {
      errorName: truncate(error.name || "Error", 100),
      message: truncate(error.message || error.name, MAX_MESSAGE_LENGTH),
      stack: truncate(error.stack, MAX_STACK_LENGTH)
    };
  }
  if (typeof error === "object" && error) {
    const maybeRecord = error;
    return {
      errorName: truncate(stringifyUnknown(maybeRecord.name), 100),
      message: truncate(stringifyUnknown(maybeRecord.message), MAX_MESSAGE_LENGTH),
      stack: truncate(stringifyUnknown(maybeRecord.stack), MAX_STACK_LENGTH)
    };
  }
  return {
    message: truncate(stringifyUnknown(error), MAX_MESSAGE_LENGTH)
  };
}
function buildFingerprintSeed(kind, errorName, message, stack, filename, line, column) {
  const stackHead = stack?.split("\n").slice(0, 2).join("\n");
  return [
    kind,
    errorName ?? "",
    message ?? "",
    stackHead ?? "",
    filename ?? "",
    line ?? "",
    column ?? ""
  ].join("|");
}
function buildCapturedProperties(kind, details, extra) {
  const extraProperties = sanitizeProperties(extra);
  const fingerprintSeed = buildFingerprintSeed(
    kind,
    details.errorName,
    details.message,
    details.stack,
    details.filename,
    details.line,
    details.column
  );
  if (!details.message && !details.stack && !details.filename && !details.errorName) {
    return null;
  }
  const properties = {
    ...extraProperties ?? {},
    kind,
    handled: details.handled,
    fingerprint: hashString(fingerprintSeed)
  };
  if (details.errorName) properties.error_name = details.errorName;
  if (details.message) properties.message = details.message;
  if (details.stack) properties.stack = details.stack;
  if (details.filename) properties.filename = details.filename;
  if (details.line !== void 0) properties.line = details.line;
  if (details.column !== void 0) properties.column = details.column;
  if (details.runtimeApi) properties.runtime_api = details.runtimeApi;
  return properties;
}
function buildManualErrorProperties(error, extra) {
  return buildCapturedProperties(
    "manual",
    {
      handled: true,
      ...normalizeErrorLike(error)
    },
    extra
  );
}
function buildLastErrorProperties(apiName, lastError, extra) {
  if (!lastError?.message) return null;
  return buildCapturedProperties(
    "runtime_last_error",
    {
      handled: true,
      message: truncate(lastError.message, MAX_MESSAGE_LENGTH),
      runtimeApi: truncate(apiName, 120)
    },
    extra
  );
}
function buildConsoleErrorProperties(args) {
  const message = truncate(
    args.map((value) => stringifyUnknown(value)).filter((value) => !!value).join(" "),
    MAX_MESSAGE_LENGTH
  );
  if (!message) return null;
  const firstError = args.find((value) => value instanceof Error);
  return buildCapturedProperties(
    "console_error",
    {
      handled: true,
      ...normalizeErrorLike(firstError ?? message)
    }
  );
}
function buildErrorEventProperties(event) {
  const normalized = normalizeErrorLike(event.error ?? event.message);
  return buildCapturedProperties("uncaught_exception", {
    handled: false,
    ...normalized,
    message: normalized.message ?? truncate(stringifyUnknown(event.message), MAX_MESSAGE_LENGTH),
    filename: truncate(stringifyUnknown(event.filename), MAX_FILENAME_LENGTH),
    line: normalizeNumber(event.lineno),
    column: normalizeNumber(event.colno)
  });
}
function buildUnhandledRejectionProperties(event) {
  return buildCapturedProperties(
    "unhandled_rejection",
    {
      handled: false,
      ...normalizeErrorLike(event.reason)
    }
  );
}
var ErrorTracker = class {
  constructor(options) {
    this.options = options;
    this.fingerprints = /* @__PURE__ */ new Map();
    this.rateLimitTimestamps = [];
    this.teardown = [];
    this.target = isEventTargetLike(options.target) ? options.target : isEventTargetLike(globalThis) ? globalThis : void 0;
    this.consoleRef = options.consoleRef ?? console;
  }
  start() {
    if (!this.options.autoCapture) return;
    if (!this.target) return;
    if (this.teardown.length) return;
    const onError = (event) => {
      this.emit(buildErrorEventProperties(event));
    };
    const onUnhandledRejection = (event) => {
      this.emit(buildUnhandledRejectionProperties(event));
    };
    this.target.addEventListener("error", onError);
    this.target.addEventListener("unhandledrejection", onUnhandledRejection);
    this.teardown.push(() => this.target?.removeEventListener("error", onError));
    this.teardown.push(() => this.target?.removeEventListener("unhandledrejection", onUnhandledRejection));
    if (this.options.captureConsoleErrors) {
      const originalError = this.consoleRef.error.bind(this.consoleRef);
      this.consoleRef.error = ((...args) => {
        this.emit(buildConsoleErrorProperties(args));
        originalError(...args);
      });
      this.teardown.push(() => {
        this.consoleRef.error = originalError;
      });
    }
  }
  dispose() {
    for (const cleanup of this.teardown.splice(0).reverse()) {
      cleanup();
    }
  }
  captureError(error, extra) {
    this.emit(buildManualErrorProperties(error, extra));
  }
  captureLastError(apiName, lastError, extra) {
    this.emit(buildLastErrorProperties(apiName, lastError, extra));
  }
  emit(properties) {
    if (!properties) return;
    const now = Date.now();
    const fingerprint = properties.fingerprint;
    if (typeof fingerprint === "string") {
      this.prune(now);
      const lastSeen = this.fingerprints.get(fingerprint);
      if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
        return;
      }
      if (this.rateLimitTimestamps.length >= RATE_LIMIT_MAX_EVENTS) {
        if (this.options.debug) {
          this.consoleRef.warn("[moderok] Dropped error event due to rate limiting.");
        }
        return;
      }
      this.fingerprints.set(fingerprint, now);
      this.rateLimitTimestamps.push(now);
      if (this.fingerprints.size > MAX_DEDUPE_KEYS) {
        const oldestKey = this.fingerprints.keys().next().value;
        if (oldestKey) this.fingerprints.delete(oldestKey);
      }
    }
    try {
      this.options.onEvent(properties);
    } catch {
    }
  }
  prune(now) {
    while (this.rateLimitTimestamps.length && now - this.rateLimitTimestamps[0] >= RATE_LIMIT_WINDOW_MS) {
      this.rateLimitTimestamps.shift();
    }
    for (const [fingerprint, timestamp] of this.fingerprints.entries()) {
      if (now - timestamp >= DEDUPE_WINDOW_MS) {
        this.fingerprints.delete(fingerprint);
      }
    }
  }
};

// src/identity.ts
function fallbackUuid() {
  let out = "";
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += "-";
      continue;
    }
    if (i === 14) {
      out += "4";
      continue;
    }
    const value = Math.random() * 16 | 0;
    out += (i === 19 ? value & 3 | 8 : value).toString(16);
  }
  return out;
}
function createUuid() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : fallbackUuid();
}
function ensureUserId(state) {
  if (state.userId) {
    return { userId: state.userId, isNew: false, state };
  }
  const userId = createUuid();
  return {
    userId,
    isNew: true,
    state: { ...state, userId }
  };
}

// src/lifecycle.ts
var registered = false;
function registerOnInstalled(handler) {
  if (registered) return false;
  if (typeof chrome === "undefined" || !chrome.runtime?.onInstalled) return false;
  chrome.runtime.onInstalled.addListener(handler);
  registered = true;
  return true;
}

// src/transport.ts
function parseRetryAfterMs(header) {
  if (!header) return void 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1e3;
  }
  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    return Math.max(0, date - Date.now());
  }
  return void 0;
}
async function sendPayload(endpoint, payload, debug) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },
      body: JSON.stringify(payload)
    });
    if (response.ok) {
      if (debug && typeof console !== "undefined") {
        console.debug(`[moderok] Transport accepted payload (${response.status}).`);
      }
      return { success: true };
    }
    if (response.status >= 500 || response.status === 429) {
      if (debug && typeof console !== "undefined") {
        console.warn(`[moderok] Transport failed with retryable status ${response.status}.`);
      }
      return {
        success: false,
        retryable: true,
        status: response.status,
        retryAfterMs: parseRetryAfterMs(response.headers.get("Retry-After"))
      };
    }
    if (debug && typeof console !== "undefined") {
      console.warn(`[moderok] Transport failed with non-retryable status ${response.status}.`);
    }
    return { success: false, retryable: false, status: response.status };
  } catch (error) {
    if (debug && typeof console !== "undefined") {
      console.warn("[moderok] Transport failed due to a network error.", error);
    }
    return { success: false, retryable: true };
  }
}

// src/queue.ts
var MAX_QUEUE_SIZE = 1e3;
var MAX_EVENT_BYTES = 8 * 1024;
var MAX_PERSISTED_EVENTS = 500;
var PERSIST_DEBOUNCE_MS = 5e3;
var BASE_RETRY_DELAY_MS = 3e4;
var MAX_RETRY_DELAY_MS = 60 * 6e4;
var MAX_RETRY_AFTER_MS = 6 * 60 * 6e4;
function capForPersistence(events) {
  if (events.length <= MAX_PERSISTED_EVENTS) return events;
  return events.slice(events.length - MAX_PERSISTED_EVENTS);
}
function capQueue(events, debug) {
  if (events.length <= MAX_QUEUE_SIZE) return;
  if (debug) {
    console.warn("[moderok] Queue full.");
  }
  events.splice(0, events.length - MAX_QUEUE_SIZE);
}
var EventQueue = class {
  constructor(appKey, endpoint, batchSize, flushInterval, debug, persistQueue, onDelivered) {
    this.appKey = appKey;
    this.endpoint = endpoint;
    this.batchSize = batchSize;
    this.flushInterval = flushInterval;
    this.debug = debug;
    this.persistQueue = persistQueue;
    this.onDelivered = onDelivered;
    this.queue = [];
    this.flushPromise = null;
    this.flushTimer = null;
    this.persistTimer = null;
    this.retryBlockedUntil = 0;
    this.consecutiveRetryableFailures = 0;
  }
  start() {
    if (this.flushInterval <= 0 || this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushInterval);
  }
  recover(events) {
    if (!events.length) return;
    this.queue = [...events, ...this.queue];
    capQueue(this.queue, this.debug);
  }
  get size() {
    return this.queue.length;
  }
  snapshot() {
    return capForPersistence(this.queue);
  }
  enqueue(event) {
    const json = JSON.stringify(event);
    if (new TextEncoder().encode(json).length > MAX_EVENT_BYTES) {
      if (this.debug) {
        console.warn("[moderok] Event too large.", event.name);
      }
      return;
    }
    this.queue.push(event);
    capQueue(this.queue, this.debug);
    if (this.debug) {
      console.debug(`[moderok] Enqueued "${event.name}" (queue size: ${this.queue.length})`);
    }
    this.schedulePersist();
    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }
  async flush() {
    if (this.flushPromise) return this.flushPromise;
    this.flushPromise = this.flushLoop().finally(() => {
      this.flushPromise = null;
    });
    return this.flushPromise;
  }
  async shutdown() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flushTimer = null;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    await this.flush();
    await this.persistQueue(capForPersistence(this.queue));
  }
  async flushLoop() {
    while (this.queue.length) {
      if (Date.now() < this.retryBlockedUntil) {
        if (this.debug) {
          console.debug("[moderok] Flush skipped (retry backoff active).");
        }
        return;
      }
      const batch = this.queue.slice(0, this.batchSize);
      if (this.debug) {
        console.debug(`[moderok] Flushing batch of ${batch.length} event(s)\u2026`);
      }
      const result = await sendPayload(
        this.endpoint,
        { appKey: this.appKey, events: batch, sentAt: Date.now() },
        this.debug
      );
      if (result.success) {
        if (this.debug) {
          console.debug(`[moderok] Flush succeeded. Remaining in queue: ${this.queue.length - batch.length}`);
        }
        this.retryBlockedUntil = 0;
        this.consecutiveRetryableFailures = 0;
        this.queue = this.queue.slice(batch.length);
        await this.persistQueue(capForPersistence(this.queue));
        if (this.onDelivered) {
          await this.onDelivered(batch);
        }
        continue;
      }
      if (result.retryable) {
        this.consecutiveRetryableFailures += 1;
        const backoff = Math.min(
          BASE_RETRY_DELAY_MS * 2 ** (this.consecutiveRetryableFailures - 1),
          MAX_RETRY_DELAY_MS
        );
        const delay = result.retryAfterMs !== void 0 ? Math.min(result.retryAfterMs, MAX_RETRY_AFTER_MS) : backoff;
        this.retryBlockedUntil = Date.now() + delay;
        await this.persistQueue(capForPersistence(this.queue));
        return;
      }
      this.queue = this.queue.slice(batch.length);
      if (this.debug) {
        console.warn("[moderok] Dropped batch.", result.status);
      }
      await this.persistQueue(capForPersistence(this.queue));
    }
  }
  schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.persistQueue(capForPersistence(this.queue));
    }, PERSIST_DEBOUNCE_MS);
  }
};

// src/storage.ts
var STORAGE_KEY = "__moderok__";
var IDENTITY_KEY = "__moderok_identity__";
var memoryState = {};
function hasStorageArea() {
  return typeof chrome !== "undefined" && !!chrome.storage?.local;
}
function hasSyncArea() {
  return typeof chrome !== "undefined" && !!chrome.storage?.sync;
}
async function loadState() {
  if (!hasStorageArea()) return memoryState;
  return new Promise((resolve) => {
    chrome.storage.local.get(STORAGE_KEY, (result) => {
      if (chrome.runtime?.lastError) {
        resolve(memoryState);
        return;
      }
      const raw = result?.[STORAGE_KEY];
      memoryState = raw && typeof raw === "object" ? raw : {};
      resolve(memoryState);
    });
  });
}
async function saveState(state) {
  memoryState = state;
  if (!hasStorageArea()) return;
  await new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: state }, () => {
      if (chrome.runtime?.lastError) {
        resolve();
        return;
      }
      resolve();
    });
  });
}
async function loadIdentityFromSync() {
  if (!hasSyncArea()) return {};
  return new Promise((resolve) => {
    chrome.storage.sync.get(IDENTITY_KEY, (result) => {
      if (chrome.runtime?.lastError) {
        resolve({});
        return;
      }
      const raw = result?.[IDENTITY_KEY];
      if (!raw || typeof raw !== "object") {
        resolve({});
        return;
      }
      const userId = typeof raw.userId === "string" ? raw.userId : void 0;
      const lastPingDate = typeof raw.lastPingDate === "string" ? raw.lastPingDate : void 0;
      resolve({ userId, lastPingDate });
    });
  });
}
async function saveIdentityToSync(identity) {
  if (!hasSyncArea()) return;
  const payload = {};
  if (identity.userId) payload.userId = identity.userId;
  if (identity.lastPingDate) payload.lastPingDate = identity.lastPingDate;
  await new Promise((resolve) => {
    chrome.storage.sync.set({ [IDENTITY_KEY]: payload }, () => {
      if (chrome.runtime?.lastError) {
        resolve();
        return;
      }
      resolve();
    });
  });
}

// src/index.ts
var DEFAULT_ENDPOINT = "https://api.moderok.dev/v1/events";
var DEFAULT_FLUSH_INTERVAL = 3e4;
var DEFAULT_BATCH_SIZE = 20;
function utcDateStamp(now) {
  return new Date(now).toISOString().slice(0, 10);
}
function debugLog2(enabled, level, message) {
  if (!enabled && level !== "error") return;
  console[level](`[moderok] ${message}`);
}
function normalizeConfig(config) {
  return {
    appKey: config.appKey,
    endpoint: config.endpoint ?? DEFAULT_ENDPOINT,
    flushInterval: Math.max(0, Math.floor(config.flushInterval ?? DEFAULT_FLUSH_INTERVAL)),
    batchSize: Math.max(1, Math.min(1e3, Math.floor(config.batchSize ?? DEFAULT_BATCH_SIZE))),
    debug: !!config.debug,
    trackUninstalls: !!config.trackUninstalls,
    trackErrors: config.trackErrors !== false,
    captureConsoleErrors: !!config.captureConsoleErrors,
    uninstallUrl: config.uninstallUrl
  };
}
function buildUninstallUrl(config, userId) {
  try {
    const url = new URL(config.endpoint);
    url.pathname = url.pathname.replace(/\/[^/]*$/, "/uninstall");
    url.searchParams.set("app", config.appKey);
    url.searchParams.set("uid", userId);
    if (config.uninstallUrl) {
      url.searchParams.set("redirect", config.uninstallUrl);
    }
    return url.toString();
  } catch {
    return null;
  }
}
var ModerokClient = class {
  constructor() {
    this.config = null;
    this.initStarted = false;
    this.bootstrapped = false;
    this.autoInitAttempted = false;
    this.context = collectContext();
    this.userId = "";
    this.pendingLifecycle = null;
    this.drafts = [];
    this.state = {};
    this.queue = null;
    this.errorTracker = null;
  }
  init(config) {
    const nextConfig = normalizeConfig(config);
    registerOnInstalled((details) => {
      if (!this.bootstrapped) {
        this.pendingLifecycle = details;
        return;
      }
      this.handleLifecycle(details);
    });
    if (!nextConfig.appKey) {
      debugLog2(nextConfig.debug, "error", "Missing appKey.");
      return;
    }
    if (this.initStarted) {
      debugLog2(nextConfig.debug, "debug", "init() called again \u2014 skipping.");
      return;
    }
    this.initStarted = true;
    this.config = nextConfig;
    debugLog2(nextConfig.debug, "debug", `Initializing with appKey="${nextConfig.appKey}".`);
    this.errorTracker = new ErrorTracker({
      autoCapture: nextConfig.trackErrors,
      captureConsoleErrors: nextConfig.trackErrors && nextConfig.captureConsoleErrors,
      debug: nextConfig.debug,
      onEvent: (properties) => {
        this.track("__error", properties);
      }
    });
    this.errorTracker.start();
    this.queue = new EventQueue(
      nextConfig.appKey,
      nextConfig.endpoint,
      nextConfig.batchSize,
      nextConfig.flushInterval,
      nextConfig.debug,
      async (pendingEvents) => {
        this.state = { ...this.state, pendingEvents: pendingEvents.length ? pendingEvents : void 0 };
        await saveState(this.state);
      },
      async (delivered) => {
        await this.commitDeliveredPings(delivered);
      }
    );
    this.queue.start();
    void this.bootstrap();
  }
  track(name, properties) {
    if (!this.initStarted || !this.config) {
      this.drafts.push({
        id: createUuid(),
        name,
        properties: sanitizeProperties(properties),
        timestamp: Date.now()
      });
      if (!this.autoInitAttempted) {
        this.autoInitAttempted = true;
        debugLog2(false, "debug", `track("${name}") called before init() \u2014 attempting auto-init from stored config.`);
        void this.autoInit();
      }
      return;
    }
    debugLog2(this.config.debug, "debug", `track("${name}")`);
    const draft = {
      id: createUuid(),
      name,
      properties: sanitizeProperties(properties, this.config.debug),
      timestamp: Date.now()
    };
    if (!this.bootstrapped || !this.queue) {
      debugLog2(this.config.debug, "debug", `  \u21B3 Buffered as draft (bootstrap not complete yet).`);
      this.drafts.push(draft);
      return;
    }
    this.queue.enqueue(this.makeEvent(draft.name, draft.timestamp, draft.properties, draft.id));
  }
  async autoInit() {
    try {
      const state = await loadState();
      if (state?.config?.appKey && !this.initStarted) {
        debugLog2(state.config.debug, "debug", "Auto-initializing from stored config.");
        this.init(state.config);
      }
    } catch {
    }
  }
  async flush() {
    if (!this.queue) return;
    if (this.bootstrapped && this.drafts.length) this.flushDrafts();
    await this.queue.flush();
  }
  async shutdown() {
    this.errorTracker?.dispose();
    if (!this.queue) return;
    if (this.bootstrapped && this.drafts.length) this.flushDrafts();
    await this.queue.shutdown();
  }
  isInitialized() {
    return this.initStarted;
  }
  captureError(error, properties) {
    if (this.errorTracker) {
      this.errorTracker.captureError(error, properties);
      return;
    }
    const normalized = buildManualErrorProperties(error, properties);
    if (normalized) {
      this.track("__error", normalized);
    }
  }
  captureLastError(apiName, lastError, properties) {
    if (this.errorTracker) {
      this.errorTracker.captureLastError(apiName, lastError, properties);
      return;
    }
    const normalized = buildLastErrorProperties(apiName, lastError, properties);
    if (normalized) {
      this.track("__error", normalized);
    }
  }
  async bootstrap() {
    if (!this.config || !this.queue) return;
    debugLog2(this.config.debug, "debug", "Bootstrap starting\u2026");
    this.state = await loadState();
    debugLog2(this.config.debug, "debug", `  \u21B3 Loaded state from chrome.storage.local.`);
    let recoveredFromSync = false;
    if (!this.state.userId) {
      const synced = await loadIdentityFromSync();
      if (synced.userId) {
        this.state = {
          ...this.state,
          userId: synced.userId,
          lastPingDate: this.state.lastPingDate ?? synced.lastPingDate
        };
        recoveredFromSync = true;
        debugLog2(this.config.debug, "debug", `  \u21B3 Recovered userId from chrome.storage.sync.`);
      }
    }
    const identity = ensureUserId(this.state);
    this.userId = identity.userId;
    this.state = identity.state;
    debugLog2(
      this.config.debug,
      "debug",
      `  \u21B3 User ID: ${this.userId} (${identity.isNew ? "new" : recoveredFromSync ? "recovered" : "existing"})`
    );
    this.context = collectContext();
    debugLog2(this.config.debug, "debug", `  \u21B3 Context: ${this.context.browser} ${this.context.browserVersion}, ${this.context.os}, source=${this.context.source}`);
    this.queue.recover(this.state.pendingEvents ?? []);
    if (identity.isNew) {
      this.queue.enqueue(this.makeEvent("__first_open", Date.now()));
    }
    const today = utcDateStamp(Date.now());
    const pingAlreadyQueued = (this.state.pendingEvents ?? []).some(
      (event) => event.name === "__daily_ping" && utcDateStamp(event.timestamp) === today
    );
    if (this.state.lastPingDate !== today && !pingAlreadyQueued) {
      this.queue.enqueue(this.makeEvent("__daily_ping", Date.now()));
    }
    this.bootstrapped = true;
    debugLog2(this.config.debug, "debug", "Bootstrap complete.");
    if (this.pendingLifecycle) {
      this.handleLifecycle(this.pendingLifecycle);
      this.pendingLifecycle = null;
    }
    this.flushDrafts();
    this.state.config = this.config;
    this.state.pendingEvents = this.queue.snapshot();
    await saveState(this.state);
    void saveIdentityToSync({
      userId: this.userId,
      lastPingDate: this.state.lastPingDate
    });
    if (this.config.trackUninstalls && typeof chrome !== "undefined" && chrome.runtime?.setUninstallURL) {
      const url = buildUninstallUrl(this.config, this.userId);
      if (!url) {
        debugLog2(this.config.debug, "warn", "Invalid endpoint; could not build uninstall URL.");
      } else if (url.length > 1023) {
        debugLog2(this.config.debug, "warn", "Uninstall URL too long.");
      } else {
        chrome.runtime.setUninstallURL(url);
      }
    }
    if (this.queue.size) {
      void this.queue.flush();
    }
  }
  flushDrafts() {
    if (!this.queue || !this.bootstrapped) return;
    for (const draft of this.drafts.splice(0)) {
      this.queue.enqueue(this.makeEvent(draft.name, draft.timestamp, draft.properties, draft.id));
    }
  }
  async commitDeliveredPings(delivered) {
    let latest = null;
    for (const event of delivered) {
      if (event.name !== "__daily_ping") continue;
      const stamp = utcDateStamp(event.timestamp);
      if (!latest || stamp > latest) latest = stamp;
    }
    if (!latest) return;
    if (this.state.lastPingDate && this.state.lastPingDate >= latest) return;
    this.state.lastPingDate = latest;
    await saveState(this.state);
    void saveIdentityToSync({
      userId: this.userId,
      lastPingDate: latest
    });
  }
  handleLifecycle(details) {
    if (!this.queue) return;
    if (details.reason === "install") {
      this.queue.enqueue(this.makeEvent("__install", Date.now()));
      return;
    }
    if (details.reason === "update") {
      const properties = details.previousVersion ? { previousVersion: details.previousVersion } : void 0;
      this.queue.enqueue(this.makeEvent("__update", Date.now(), properties));
    }
  }
  makeEvent(name, timestamp, properties, id) {
    return {
      id: id ?? createUuid(),
      name,
      properties,
      timestamp,
      userId: this.userId,
      context: this.context
    };
  }
};
var client = new ModerokClient();
var Moderok = {
  init: (config) => client.init(config),
  track: (name, properties) => client.track(name, properties),
  flush: () => client.flush(),
  shutdown: () => client.shutdown(),
  isInitialized: () => client.isInitialized(),
  captureError: (error, properties) => client.captureError(error, properties),
  captureLastError: (apiName, lastError, properties) => client.captureLastError(apiName, lastError, properties)
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Moderok,
  buildUninstallUrl,
  normalizeConfig,
  sanitizeProperties,
  utcDateStamp
});
