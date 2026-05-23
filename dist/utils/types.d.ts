export interface NFTMetadata {
    name: string;
    description: string;
    image: string;
    attributes: NFTAttribute[];
    external_url?: string;
    background_color?: string;
    animation_url?: string;
}
export interface NFTAttribute {
    trait_type: string;
    value: string | number;
    display_type?: 'number' | 'date' | 'boost_percentage' | 'boost_number';
}
export interface IPFSUploadResult {
    ipfsHash: string;
    ipfsUrl: string;
    pinSize?: number;
    timestamp: number;
}
export interface PreparationRecord {
    id: string;
    imageFileName: string;
    imagePath: string;
    imageCid: string;
    imageIpfsUrl: string;
    metadataCid: string;
    metadataIpfsUrl: string;
    metadata: NFTMetadata;
    status: 'pending' | 'uploading_image' | 'uploading_metadata' | 'completed' | 'failed';
    error?: string;
    createdAt: number;
    updatedAt: number;
}
export interface MintRecord {
    id: string;
    preparationId: string;
    metadataIpfsUrl: string;
    tokenId?: string;
    txHash: string;
    from: string;
    to: string;
    status: 'pending' | 'minting' | 'confirmed' | 'failed';
    blockNumber?: number;
    gasUsed?: string;
    error?: string;
    createdAt: number;
    updatedAt: number;
}
export interface FailedMint {
    id: string;
    preparationId: string;
    metadataIpfsUrl: string;
    reason: string;
    error?: string;
    retryCount: number;
    createdAt: number;
    lastRetryAt?: number;
}
export interface LogEntry {
    timestamp: number;
    level: 'info' | 'warn' | 'error' | 'success';
    module: string;
    message: string;
    data?: Record<string, unknown>;
}
export interface StateDB {
    preparations: PreparationRecord[];
    mints: MintRecord[];
    failedMints: FailedMint[];
    logs: LogEntry[];
}
