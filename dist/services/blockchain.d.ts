import type { MintRecord } from '../utils/types';
import { Database } from '../utils/db';
export interface BlockchainConfig {
    rpcUrl: string;
    privateKey: string;
    contractAddress: string;
    contractAbi?: string;
    maxRetries?: number;
}
export declare class BlockchainService {
    private provider;
    private wallet;
    private contract;
    private db;
    private retryConfig;
    constructor(config: BlockchainConfig, db: Database);
    mint(to: string, tokenURI: string, preparationId: string): Promise<MintRecord>;
    private waitForReceipt;
    mintBatch(to: string, tokenURIs: string[], preparationIds: string[]): Promise<MintRecord[]>;
    private extractTokenId;
    getTokenURI(tokenId: string): Promise<string>;
    getTotalSupply(): Promise<string>;
    getBalanceOf(address: string): Promise<string>;
    getWalletAddress(): string;
}
