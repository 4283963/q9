"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RPC_RETRYABLE_PATTERNS = exports.NETWORK_RETRYABLE_PATTERNS = void 0;
exports.withRetry = withRetry;
const DEFAULT_CONFIG = {
    maxRetries: 3,
    initialDelayMs: 1000,
    maxDelayMs: 30000,
    backoffFactor: 2,
};
function isRetryable(error, retryableErrors) {
    if (!retryableErrors || retryableErrors.length === 0) {
        return true;
    }
    const msg = error.message || '';
    return retryableErrors.some(pattern => {
        if (pattern instanceof RegExp) {
            return pattern.test(msg);
        }
        return msg.includes(pattern);
    });
}
async function withRetry(fn, config = {}) {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    let lastError = null;
    for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
        try {
            if (attempt > 0 && cfg.onRetry) {
                cfg.onRetry(attempt, lastError, Math.min(cfg.initialDelayMs * Math.pow(cfg.backoffFactor, attempt - 1), cfg.maxDelayMs));
            }
            const result = await fn();
            return result;
        }
        catch (error) {
            const err = error instanceof Error ? error : new Error(String(error));
            lastError = err;
            if (attempt >= cfg.maxRetries) {
                throw err;
            }
            if (!isRetryable(err, config.retryableErrors)) {
                throw err;
            }
            const delay = Math.min(cfg.initialDelayMs * Math.pow(cfg.backoffFactor, attempt), cfg.maxDelayMs);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    throw lastError || new Error('未知错误');
}
exports.NETWORK_RETRYABLE_PATTERNS = [
    'ECONNRESET',
    'ECONNREFUSED',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EAI_AGAIN',
    'socket hang up',
    'network timeout',
    'rate limit',
    '429',
    '502',
    '503',
    '504',
    'timeout',
    'aborted',
    /timeout/i,
    /rate limit/i,
    /too many requests/i,
    /temporarily unavailable/i,
];
exports.RPC_RETRYABLE_PATTERNS = [
    ...exports.NETWORK_RETRYABLE_PATTERNS,
    'nonce too low',
    'replacement transaction underpriced',
    'already known',
    'transaction underpriced',
    /insufficient funds/i,
    /gas.*too low/i,
];
