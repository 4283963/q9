"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Database = void 0;
const fs = __importStar(require("fs-extra"));
const path = __importStar(require("path"));
const CORRUPTED_BACKUP_SUFFIX = '.corrupted_backup';
const TEMP_SUFFIX = '.tmp';
class Database {
    constructor(dbPath) {
        this.lock = false;
        this.writeQueue = [];
        this.dbPath = dbPath || process.env.STATE_DB_PATH || path.join(process.cwd(), 'data', 'state.json');
        this.tempPath = this.dbPath + TEMP_SUFFIX;
        this.ensureDBFile();
        this.db = this.load();
    }
    ensureDBFile() {
        const dir = path.dirname(this.dbPath);
        fs.ensureDirSync(dir);
        if (!fs.existsSync(this.dbPath)) {
            const initial = { preparations: [], mints: [], failedMints: [], logs: [] };
            this.atomicWriteSync(initial);
        }
    }
    atomicWriteSync(data) {
        const json = JSON.stringify(data, null, 2);
        fs.writeFileSync(this.tempPath, json, 'utf-8');
        fs.renameSync(this.tempPath, this.dbPath);
    }
    load() {
        let recovered = false;
        if (fs.existsSync(this.tempPath)) {
            try {
                const tempData = fs.readJsonSync(this.tempPath);
                if (this.isValidStateDB(tempData)) {
                    fs.renameSync(this.tempPath, this.dbPath);
                    recovered = true;
                    console.warn('[Database] 检测到上次中断的临时文件，已自动恢复');
                    return tempData;
                }
            }
            catch {
                // temp file is corrupted, remove it
                fs.removeSync(this.tempPath);
            }
        }
        try {
            const data = fs.readJsonSync(this.dbPath);
            if (this.isValidStateDB(data)) {
                return data;
            }
            throw new Error('JSON 结构不完整');
        }
        catch (error) {
            const backupPath = this.dbPath + '.bak_' + Date.now();
            try {
                fs.copySync(this.dbPath, backupPath);
                console.warn(`[Database] 状态文件损坏，已备份到 ${backupPath}，使用空数据库`);
            }
            catch {
                console.warn('[Database] 状态文件损坏且备份失败，使用空数据库');
            }
            const corruptedBackup = this.dbPath + CORRUPTED_BACKUP_SUFFIX;
            try {
                fs.copySync(this.dbPath, corruptedBackup);
            }
            catch {
                // ignore
            }
            const initial = { preparations: [], mints: [], failedMints: [], logs: [] };
            this.atomicWriteSync(initial);
            return initial;
        }
    }
    isValidStateDB(data) {
        if (!data || typeof data !== 'object')
            return false;
        const obj = data;
        return (Array.isArray(obj.preparations) &&
            Array.isArray(obj.mints) &&
            Array.isArray(obj.failedMints) &&
            Array.isArray(obj.logs));
    }
    async save() {
        const writeTask = async () => {
            while (this.lock) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            this.lock = true;
            try {
                const json = JSON.stringify(this.db, null, 2);
                await fs.writeFile(this.tempPath, json, 'utf-8');
                await fs.rename(this.tempPath, this.dbPath);
            }
            catch (error) {
                console.error('[Database] 写入失败:', error);
                try {
                    await fs.remove(this.tempPath);
                }
                catch {
                    // ignore cleanup error
                }
            }
            finally {
                this.lock = false;
            }
        };
        this.writeQueue.push(writeTask);
        if (this.writeQueue.length === 1) {
            await this.drainWriteQueue();
        }
    }
    async drainWriteQueue() {
        while (this.writeQueue.length > 0) {
            const task = this.writeQueue[0];
            try {
                await task();
            }
            finally {
                this.writeQueue.shift();
            }
        }
    }
    log(level, module, message, data) {
        const entry = {
            timestamp: Date.now(),
            level,
            module,
            message,
            data,
        };
        this.db.logs.push(entry);
        if (this.db.logs.length > 5000) {
            this.db.logs = this.db.logs.slice(-5000);
        }
    }
    async logInfo(module, message, data) {
        this.log('info', module, message, data);
        await this.save();
    }
    async logWarn(module, message, data) {
        this.log('warn', module, message, data);
        await this.save();
    }
    async logError(module, message, data) {
        this.log('error', module, message, data);
        await this.save();
    }
    async logSuccess(module, message, data) {
        this.log('success', module, message, data);
        await this.save();
    }
    async addPreparation(record) {
        this.db.preparations.push(record);
        await this.save();
    }
    async updatePreparation(id, updates) {
        const idx = this.db.preparations.findIndex(p => p.id === id);
        if (idx !== -1) {
            this.db.preparations[idx] = { ...this.db.preparations[idx], ...updates, updatedAt: Date.now() };
            await this.save();
        }
    }
    getPreparation(id) {
        return this.db.preparations.find(p => p.id === id);
    }
    getPreparationsByStatus(status) {
        return this.db.preparations.filter(p => p.status === status);
    }
    getAllPreparations() {
        return [...this.db.preparations];
    }
    async addMint(record) {
        this.db.mints.push(record);
        await this.save();
    }
    async updateMint(id, updates) {
        const idx = this.db.mints.findIndex(m => m.id === id);
        if (idx !== -1) {
            this.db.mints[idx] = { ...this.db.mints[idx], ...updates, updatedAt: Date.now() };
            await this.save();
        }
    }
    getMint(id) {
        return this.db.mints.find(m => m.id === id);
    }
    getMintByTxHash(txHash) {
        return this.db.mints.find(m => m.txHash === txHash);
    }
    getAllMints() {
        return [...this.db.mints];
    }
    async addFailedMint(record) {
        this.db.failedMints.push(record);
        await this.save();
    }
    async removeFailedMint(id) {
        this.db.failedMints = this.db.failedMints.filter(f => f.id !== id);
        await this.save();
    }
    async incrementFailedMintRetry(id) {
        const idx = this.db.failedMints.findIndex(f => f.id === id);
        if (idx !== -1) {
            this.db.failedMints[idx] = {
                ...this.db.failedMints[idx],
                retryCount: this.db.failedMints[idx].retryCount + 1,
                lastRetryAt: Date.now(),
            };
            await this.save();
        }
    }
    getFailedMints() {
        return [...this.db.failedMints];
    }
    getLogs(limit) {
        const logs = [...this.db.logs];
        return limit ? logs.slice(-limit) : logs;
    }
    async clearLogs() {
        this.db.logs = [];
        await this.save();
    }
    getStats() {
        return {
            totalPreparations: this.db.preparations.length,
            totalMints: this.db.mints.length,
            confirmedMints: this.db.mints.filter(m => m.status === 'confirmed').length,
            failedMints: this.db.failedMints.length,
            pendingMints: this.db.mints.filter(m => m.status === 'pending' || m.status === 'minting').length,
        };
    }
}
exports.Database = Database;
