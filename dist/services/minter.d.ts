import type { MintRecord } from '../utils/types';
import { BlockchainConfig } from './blockchain';
import { Database } from '../utils/db';
export declare class Minter {
    private blockchain;
    private db;
    constructor(config: BlockchainConfig, db: Database);
    mintAll(to: string): Promise<MintRecord[]>;
    mintSingle(to: string, preparationId: string): Promise<MintRecord | null>;
    retryFailed(): Promise<MintRecord[]>;
    getWalletAddress(): string;
    getStats(): Promise<ReturnType<Database['getStats']>>;
}
