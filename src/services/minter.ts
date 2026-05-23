import type { PreparationRecord, MintRecord, FailedMint } from '../utils/types';
import { BlockchainService, BlockchainConfig } from './blockchain';
import { Database } from '../utils/db';

export class Minter {
  private blockchain: BlockchainService;
  private db: Database;

  constructor(config: BlockchainConfig, db: Database) {
    this.blockchain = new BlockchainService(config, db);
    this.db = db;
  }

  async mintAll(to: string): Promise<MintRecord[]> {
    const completedPreparations = this.db.getPreparationsByStatus('completed');
    const alreadyMintedMetadataUrls = new Set(
      this.db.getAllMints()
        .filter(m => m.status !== 'failed')
        .map(m => m.metadataIpfsUrl),
    );

    const toMint = completedPreparations.filter(
      p => !alreadyMintedMetadataUrls.has(p.metadataIpfsUrl),
    );

    if (toMint.length === 0) {
      await this.db.logInfo('Minter', '没有需要铸造的 NFT');
      return [];
    }

    await this.db.logInfo('Minter', `准备铸造 ${toMint.length} 个 NFT`, { count: toMint.length });

    const results: MintRecord[] = [];

    for (const prep of toMint) {
      const result = await this.blockchain.mint(to, prep.metadataIpfsUrl, prep.id);
      results.push(result);
    }

    return results;
  }

  async mintSingle(to: string, preparationId: string): Promise<MintRecord | null> {
    const prep = this.db.getPreparation(preparationId);
    if (!prep) {
      await this.db.logError('Minter', `找不到准备记录: ${preparationId}`);
      return null;
    }

    if (prep.status !== 'completed') {
      await this.db.logError('Minter', `准备记录未完成: ${prep.status}`);
      return null;
    }

    return this.blockchain.mint(to, prep.metadataIpfsUrl, prep.id);
  }

  async retryFailed(): Promise<MintRecord[]> {
    const failedMints = this.db.getFailedMints();
    if (failedMints.length === 0) {
      await this.db.logInfo('Minter', '没有失败的铸造记录');
      return [];
    }

    await this.db.logInfo('Minter', `重试 ${failedMints.length} 个失败的铸造`, { count: failedMints.length });

    const results: MintRecord[] = [];
    const toRemove: string[] = [];

    for (const failed of failedMints) {
      if (failed.retryCount >= 3) {
        await this.db.logWarn('Minter', `跳过重试次数过多的记录: ${failed.id}`, {
          retryCount: failed.retryCount,
        });
        continue;
      }

      const result = await this.retryFailedMint(failed);
      if (result.status === 'confirmed') {
        toRemove.push(failed.id);
      }
      results.push(result);
    }

    for (const id of toRemove) {
      await this.db.removeFailedMint(id);
    }

    return results;
  }

  async retryFailedMintById(
    failedMintId: string,
    to?: string,
  ): Promise<MintRecord | null> {
    const failedMints = this.db.getFailedMints();
    const failed = failedMints.find(f => f.id === failedMintId);

    if (!failed) {
      await this.db.logError('Minter', `找不到失败记录: ${failedMintId}`);
      return null;
    }

    if (failed.retryCount >= 5) {
      await this.db.logError('Minter', `该记录已超过最大重试次数 (5次): ${failedMintId}`);
      return null;
    }

    const result = await this.retryFailedMint(failed, to);

    if (result.status === 'confirmed') {
      await this.db.removeFailedMint(failedMintId);
    }

    return result;
  }

  private async retryFailedMint(
    failed: FailedMint,
    to?: string,
  ): Promise<MintRecord> {
    await this.db.incrementFailedMintRetry(failed.id);
    await this.db.logInfo('Minter', `重试失败记录: ${failed.id}`, {
      reason: failed.reason,
      retryCount: failed.retryCount + 1,
    });

    const prep = this.db.getPreparation(failed.preparationId);
    const existingMint = this.db.getAllMints().find(
      m => m.metadataIpfsUrl === failed.metadataIpfsUrl && m.status === 'confirmed',
    );

    if (existingMint) {
      await this.db.logWarn('Minter', `该 NFT 已成功铸造，跳过: ${failed.metadataIpfsUrl}`);
      await this.db.removeFailedMint(failed.id);
      return existingMint;
    }

    if (!prep) {
      await this.db.logWarn('Minter', `准备记录已丢失，使用 IPFS URL 直接铸造: ${failed.metadataIpfsUrl}`);
    }

    const recipient = to || failed.to || this.blockchain.getWalletAddress();

    return this.blockchain.mint(
      recipient,
      failed.metadataIpfsUrl,
      failed.preparationId,
    );
  }

  getRetryableFailedMints(): FailedMint[] {
    return this.db.getFailedMints().filter(f => f.retryCount < 5);
  }

  getWalletAddress(): string {
    return this.blockchain.getWalletAddress();
  }

  async getStats(): Promise<ReturnType<Database['getStats']>> {
    return this.db.getStats();
  }
}
