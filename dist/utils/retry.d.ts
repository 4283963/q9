export interface RetryConfig {
    maxRetries?: number;
    initialDelayMs?: number;
    maxDelayMs?: number;
    backoffFactor?: number;
    retryableErrors?: Array<string | RegExp>;
    onRetry?: (attempt: number, error: Error, delayMs: number) => void;
}
export declare function withRetry<T>(fn: () => Promise<T>, config?: RetryConfig): Promise<T>;
export declare const NETWORK_RETRYABLE_PATTERNS: Array<string | RegExp>;
export declare const RPC_RETRYABLE_PATTERNS: Array<string | RegExp>;
