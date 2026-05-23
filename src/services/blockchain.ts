import { ethers } from 'ethers';
import type { MintRecord } from '../utils/types';
import { Database } from '../utils/db';
import { withRetry, RPC_RETRYABLE_PATTERNS, RetryConfig } from '../utils/retry';

export interface BlockchainConfig {
  rpcUrl: string;
  privateKey: string;
  contractAddress: string;
  contractAbi?: string;
  maxRetries?: number;
}

const DEFAULT_ERC721_ABI = [
  'function mint(address to, string memory tokenURI) returns (uint256)',
  'function mintBatch(address to, string[] memory tokenURIs) returns (uint256[])',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
];

export class BlockchainService {
  private provider: ethers.JsonRpcProvider;
  private wallet: ethers.Wallet;
  private contract: ethers.Contract;
  private db: Database;
  private retryConfig: RetryConfig;

  constructor(config: BlockchainConfig, db: Database) {
    this.provider = new ethers.JsonRpcProvider(config.rpcUrl);
    this.wallet = new ethers.Wallet(config.privateKey, this.provider);
    const abi = config.contractAbi ? JSON.parse(config.contractAbi) : DEFAULT_ERC721_ABI;
    this.contract = new ethers.Contract(config.contractAddress, abi, this.wallet);
    this.db = db;
    this.retryConfig = {
      maxRetries: config.maxRetries ?? 3,
      initialDelayMs: 2000,
      maxDelayMs: 30000,
      backoffFactor: 2,
      retryableErrors: RPC_RETRYABLE_PATTERNS,
      onRetry: (attempt, error, delay) => {
        console.warn(`[Blockchain] 第 ${attempt} 次重试 (${Math.round(delay / 1000)}s 后): ${error.message}`);
        this.db.logWarn('BlockchainService', `交易重试 ${attempt}/${this.retryConfig.maxRetries}`, {
          error: error.message,
          delayMs: delay,
        }).catch(() => {});
      },
    };
  }

  async mint(
    to: string,
    tokenURI: string,
    preparationId: string,
  ): Promise<MintRecord> {
    const record: MintRecord = {
      id: `mint_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      preparationId,
      metadataIpfsUrl: tokenURI,
      txHash: '',
      from: this.wallet.address,
      to,
      status: 'minting',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await this.db.addMint(record);
    await this.db.logInfo('BlockchainService', `开始铸造 NFT: ${tokenURI}`, { to, preparationId });

    let tx: ethers.ContractTransactionResponse | null = null;

    try {
      tx = await withRetry(
        async () => {
          await this.db.logInfo('BlockchainService', `提交交易到 RPC 节点...`);
          const result = await this.contract.mint(to, tokenURI);
          return result;
        },
        this.retryConfig,
      );

      record.txHash = tx.hash;
      record.status = 'minting';
      await this.db.updateMint(record.id, { txHash: tx.hash });
      await this.db.logInfo('BlockchainService', `交易已提交: ${tx.hash}`, { txHash: tx.hash });

      const receipt = await this.waitForReceipt(tx);

      if (receipt && receipt.status === 1) {
        const tokenId = this.extractTokenId(receipt);
        record.status = 'confirmed';
        record.tokenId = tokenId;
        record.blockNumber = receipt.blockNumber;
        record.gasUsed = receipt.gasUsed.toString();

        await this.db.updateMint(record.id, {
          status: 'confirmed',
          tokenId,
          blockNumber: receipt.blockNumber,
          gasUsed: receipt.gasUsed.toString(),
        });
        await this.db.logSuccess('BlockchainService', `NFT 铸造成功! TokenID: ${tokenId}`, {
          txHash: tx.hash,
          tokenId,
          blockNumber: receipt.blockNumber,
        });
      } else {
        record.status = 'failed';
        record.error = '交易回滚';
        await this.db.updateMint(record.id, { status: 'failed', error: '交易回滚' });
        await this.db.logError('BlockchainService', '交易回滚', { txHash: tx.hash });

        await this.db.addFailedMint({
          id: `failed_${Date.now()}`,
          preparationId,
          metadataIpfsUrl: tokenURI,
          to,
          reason: '交易回滚',
          retryCount: 0,
          createdAt: Date.now(),
        });
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      record.status = 'failed';
      record.error = err.message;

      if (tx) {
        record.txHash = tx.hash;
      }

      await this.db.updateMint(record.id, {
        status: 'failed',
        error: err.message,
        txHash: record.txHash || undefined,
      });
      await this.db.logError('BlockchainService', `铸造失败: ${err.message}`, {
        tokenURI,
        error: err.message,
      });

      await this.db.addFailedMint({
        id: `failed_${Date.now()}`,
        preparationId,
        metadataIpfsUrl: tokenURI,
        to,
        reason: err.message,
        retryCount: 0,
        createdAt: Date.now(),
      });
    }

    return record;
  }

  private async waitForReceipt(
    tx: ethers.ContractTransactionResponse,
  ): Promise<ethers.TransactionReceipt | null> {
    return withRetry(
      async () => {
        const receipt = await tx.wait(1, 120000);
        if (!receipt) {
          throw new Error('交易回执为空，可能交易未确认');
        }
        return receipt;
      },
      {
        maxRetries: 2,
        initialDelayMs: 5000,
        maxDelayMs: 15000,
        backoffFactor: 1.5,
        retryableErrors: [/timeout/i, /receipt/i, /null/i],
        onRetry: (attempt, error, delay) => {
          console.warn(`[Blockchain] 等待回执重试 ${attempt} (${Math.round(delay / 1000)}s 后): ${error.message}`);
        },
      },
    );
  }

  async mintBatch(
    to: string,
    tokenURIs: string[],
    preparationIds: string[],
  ): Promise<MintRecord[]> {
    const results: MintRecord[] = [];

    for (let i = 0; i < tokenURIs.length; i++) {
      const result = await this.mint(to, tokenURIs[i], preparationIds[i]);
      results.push(result);
    }

    return results;
  }

  private extractTokenId(receipt: ethers.TransactionReceipt): string {
    for (const log of receipt.logs) {
      try {
        const iface = new ethers.Interface([
          'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
        ]);
        const parsed = iface.parseLog(log);
        if (parsed && parsed.name === 'Transfer') {
          return parsed.args.tokenId.toString();
        }
      } catch {
        // 尝试解析其他日志
      }
    }
    return '';
  }

  async getTokenURI(tokenId: string): Promise<string> {
    return this.contract.tokenURI(tokenId);
  }

  async getTotalSupply(): Promise<string> {
    const supply = await this.contract.totalSupply();
    return supply.toString();
  }

  async getBalanceOf(address: string): Promise<string> {
    const balance = await this.contract.balanceOf(address);
    return balance.toString();
  }

  getWalletAddress(): string {
    return this.wallet.address;
  }
}
