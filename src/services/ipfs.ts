import axios from 'axios';
import FormData from 'form-data';
import * as fs from 'fs-extra';
import * as path from 'path';
import type { IPFSUploadResult } from '../utils/types';
import { withRetry, NETWORK_RETRYABLE_PATTERNS, RetryConfig } from '../utils/retry';

export interface IPFSConfig {
  provider: 'pinata' | 'nft.storage' | 'local';
  pinataApiKey?: string;
  pinataSecretApiKey?: string;
  nftStorageApiKey?: string;
  localNodeUrl?: string;
  maxRetries?: number;
}

export class IPFSService {
  private config: IPFSConfig;
  private retryConfig: RetryConfig;

  constructor(config: IPFSConfig) {
    this.config = config;
    this.retryConfig = {
      maxRetries: config.maxRetries ?? 3,
      initialDelayMs: 2000,
      maxDelayMs: 30000,
      backoffFactor: 2,
      retryableErrors: NETWORK_RETRYABLE_PATTERNS,
      onRetry: (attempt, error, delay) => {
        console.warn(`[IPFS] 第 ${attempt} 次重试 (${Math.round(delay / 1000)}s 后): ${error.message}`);
      },
    };
  }

  async uploadFile(filePath: string): Promise<IPFSUploadResult> {
    const fileName = path.basename(filePath);
    const fileBuffer = await fs.readFile(filePath);

    return withRetry(async () => {
      switch (this.config.provider) {
        case 'pinata':
          return this.uploadToPinata(fileBuffer, fileName);
        case 'nft.storage':
          return this.uploadToNFTStorage(fileBuffer, fileName);
        case 'local':
          return this.uploadToLocalNode(fileBuffer, fileName);
        default:
          throw new Error(`不支持的 IPFS 提供商: ${this.config.provider}`);
      }
    }, this.retryConfig);
  }

  async uploadJSON(jsonData: Record<string, unknown>, fileName: string = 'metadata.json'): Promise<IPFSUploadResult> {
    const jsonBuffer = Buffer.from(JSON.stringify(jsonData));

    return withRetry(async () => {
      switch (this.config.provider) {
        case 'pinata':
          return this.uploadToPinata(jsonBuffer, fileName, 'application/json');
        case 'nft.storage':
          return this.uploadToNFTStorage(jsonBuffer, fileName);
        case 'local':
          return this.uploadToLocalNode(jsonBuffer, fileName);
        default:
          throw new Error(`不支持的 IPFS 提供商: ${this.config.provider}`);
      }
    }, this.retryConfig);
  }

  private async uploadToPinata(
    buffer: Buffer,
    fileName: string,
    mimeType: string = 'application/octet-stream',
  ): Promise<IPFSUploadResult> {
    if (!this.config.pinataApiKey || !this.config.pinataSecretApiKey) {
      throw new Error('Pinata API Key 或 Secret Key 未配置');
    }

    const formData = new FormData();
    formData.append('file', buffer, { filename: fileName, contentType: mimeType });

    const response = await axios.post(
      'https://api.pinata.cloud/pinning/pinFileToIPFS',
      formData,
      {
        headers: {
          'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
          pinata_api_key: this.config.pinataApiKey,
          pinata_secret_api_key: this.config.pinataSecretApiKey,
        },
        maxBodyLength: Infinity,
        timeout: 120000,
      },
    );

    const ipfsHash = response.data.IpfsHash;
    return {
      ipfsHash,
      ipfsUrl: `ipfs://${ipfsHash}`,
      pinSize: response.data.PinSize,
      timestamp: Date.now(),
    };
  }

  private async uploadToNFTStorage(
    buffer: Buffer,
    fileName: string,
  ): Promise<IPFSUploadResult> {
    if (!this.config.nftStorageApiKey) {
      throw new Error('NFT.Storage API Key 未配置');
    }

    const formData = new FormData();
    formData.append('file', buffer, { filename: fileName });

    const response = await axios.post(
      'https://api.nft.storage/upload',
      formData,
      {
        headers: {
          'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
          Authorization: `Bearer ${this.config.nftStorageApiKey}`,
        },
        maxBodyLength: Infinity,
        timeout: 120000,
      },
    );

    const ipfsHash = response.data.value.cid;
    return {
      ipfsHash,
      ipfsUrl: `ipfs://${ipfsHash}`,
      timestamp: Date.now(),
    };
  }

  private async uploadToLocalNode(
    buffer: Buffer,
    fileName: string,
  ): Promise<IPFSUploadResult> {
    const nodeUrl = this.config.localNodeUrl || 'http://localhost:5001';

    const formData = new FormData();
    formData.append('file', buffer, { filename: fileName });

    const response = await axios.post(
      `${nodeUrl}/api/v0/add`,
      formData,
      {
        headers: {
          'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
        },
        maxBodyLength: Infinity,
        timeout: 60000,
      },
    );

    const lines = response.data.split('\n').filter((l: string) => l.trim());
    const lastLine = JSON.parse(lines[lines.length - 1]);
    const ipfsHash = lastLine.Hash;

    return {
      ipfsHash,
      ipfsUrl: `ipfs://${ipfsHash}`,
      timestamp: Date.now(),
    };
  }

  static getGatewayUrl(ipfsUrl: string, gateway: string = 'https://ipfs.io/ipfs/'): string {
    if (ipfsUrl.startsWith('ipfs://')) {
      return ipfsUrl.replace('ipfs://', gateway);
    }
    return ipfsUrl;
  }
}
