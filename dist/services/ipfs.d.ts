import type { IPFSUploadResult } from '../utils/types';
export interface IPFSConfig {
    provider: 'pinata' | 'nft.storage' | 'local';
    pinataApiKey?: string;
    pinataSecretApiKey?: string;
    nftStorageApiKey?: string;
    localNodeUrl?: string;
    maxRetries?: number;
}
export declare class IPFSService {
    private config;
    private retryConfig;
    constructor(config: IPFSConfig);
    uploadFile(filePath: string): Promise<IPFSUploadResult>;
    uploadJSON(jsonData: Record<string, unknown>, fileName?: string): Promise<IPFSUploadResult>;
    private uploadToPinata;
    private uploadToNFTStorage;
    private uploadToLocalNode;
    static getGatewayUrl(ipfsUrl: string, gateway?: string): string;
}
