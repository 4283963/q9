import type { NFTAttribute, PreparationRecord } from '../utils/types';
import { IPFSConfig } from '../services/ipfs';
import { Database } from '../utils/db';
export interface PreparerConfig {
    inputDir: string;
    namePrefix: string;
    description: string;
    externalUrl?: string;
    backgroundColor?: string;
    attributes?: NFTAttribute[];
    ipfsConfig: IPFSConfig;
    db: Database;
}
export declare class Preparer {
    private config;
    private ipfs;
    private db;
    constructor(config: PreparerConfig);
    prepareAll(): Promise<PreparationRecord[]>;
    private findImageFiles;
    private prepareSingle;
    private generateMetadata;
}
