"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Minter = void 0;
const blockchain_1 = require("./blockchain");
class Minter {
    constructor(config, db) {
        this.blockchain = new blockchain_1.BlockchainService(config, db);
        this.db = db;
    }
    async mintAll(to) {
        const completedPreparations = this.db.getPreparationsByStatus('completed');
        const alreadyMintedMetadataUrls = new Set(this.db.getAllMints()
            .filter(m => m.status !== 'failed')
            .map(m => m.metadataIpfsUrl));
        const toMint = completedPreparations.filter(p => !alreadyMintedMetadataUrls.has(p.metadataIpfsUrl));
        if (toMint.length === 0) {
            this.db.logInfo('Minter', '没有需要铸造的 NFT');
            return [];
        }
        this.db.logInfo('Minter', `准备铸造 ${toMint.length} 个 NFT`, { count: toMint.length });
        const results = [];
        for (const prep of toMint) {
            const result = await this.blockchain.mint(to, prep.metadataIpfsUrl, prep.id);
            results.push(result);
        }
        return results;
    }
    async mintSingle(to, preparationId) {
        const prep = this.db.getPreparation(preparationId);
        if (!prep) {
            this.db.logError('Minter', `找不到准备记录: ${preparationId}`);
            return null;
        }
        if (prep.status !== 'completed') {
            this.db.logError('Minter', `准备记录未完成: ${prep.status}`);
            return null;
        }
        return this.blockchain.mint(to, prep.metadataIpfsUrl, prep.id);
    }
    async retryFailed() {
        const failedMints = this.db.getFailedMints();
        if (failedMints.length === 0) {
            this.db.logInfo('Minter', '没有失败的铸造记录');
            return [];
        }
        this.db.logInfo('Minter', `重试 ${failedMints.length} 个失败的铸造`, { count: failedMints.length });
        const results = [];
        const toRemove = [];
        for (const failed of failedMints) {
            if (failed.retryCount >= 3) {
                this.db.logWarn('Minter', `跳过重试次数过多的记录: ${failed.id}`, {
                    retryCount: failed.retryCount,
                });
                continue;
            }
            await this.db.incrementFailedMintRetry(failed.id);
            const result = await this.blockchain.mint('0x0000000000000000000000000000000000000000', failed.metadataIpfsUrl, failed.preparationId);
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
    getWalletAddress() {
        return this.blockchain.getWalletAddress();
    }
    async getStats() {
        return this.db.getStats();
    }
}
exports.Minter = Minter;
