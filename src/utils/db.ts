import * as fs from 'fs-extra';
import * as path from 'path';
import type { StateDB, LogEntry, PreparationRecord, MintRecord, FailedMint } from './types';

const CORRUPTED_BACKUP_SUFFIX = '.corrupted_backup';
const TEMP_SUFFIX = '.tmp';

export class Database {
  private dbPath: string;
  private tempPath: string;
  private db: StateDB;
  private lock: boolean = false;
  private writeQueue: Array<() => Promise<void>> = [];

  constructor(dbPath?: string) {
    this.dbPath = dbPath || process.env.STATE_DB_PATH || path.join(process.cwd(), 'data', 'state.json');
    this.tempPath = this.dbPath + TEMP_SUFFIX;
    this.ensureDBFile();
    this.db = this.load();
  }

  private ensureDBFile(): void {
    const dir = path.dirname(this.dbPath);
    fs.ensureDirSync(dir);
    if (!fs.existsSync(this.dbPath)) {
      const initial: StateDB = { preparations: [], mints: [], failedMints: [], logs: [] };
      this.atomicWriteSync(initial);
    }
  }

  private atomicWriteSync(data: StateDB): void {
    const json = JSON.stringify(data, null, 2);
    fs.writeFileSync(this.tempPath, json, 'utf-8');
    fs.renameSync(this.tempPath, this.dbPath);
  }

  private load(): StateDB {
    let recovered = false;

    if (fs.existsSync(this.tempPath)) {
      try {
        const tempData = fs.readJsonSync(this.tempPath) as StateDB;
        if (this.isValidStateDB(tempData)) {
          fs.renameSync(this.tempPath, this.dbPath);
          recovered = true;
          console.warn('[Database] 检测到上次中断的临时文件，已自动恢复');
          return tempData;
        }
      } catch {
        // temp file is corrupted, remove it
        fs.removeSync(this.tempPath);
      }
    }

    try {
      const data = fs.readJsonSync(this.dbPath) as StateDB;
      if (this.isValidStateDB(data)) {
        return data;
      }
      throw new Error('JSON 结构不完整');
    } catch (error) {
      const backupPath = this.dbPath + '.bak_' + Date.now();
      try {
        fs.copySync(this.dbPath, backupPath);
        console.warn(`[Database] 状态文件损坏，已备份到 ${backupPath}，使用空数据库`);
      } catch {
        console.warn('[Database] 状态文件损坏且备份失败，使用空数据库');
      }

      const corruptedBackup = this.dbPath + CORRUPTED_BACKUP_SUFFIX;
      try {
        fs.copySync(this.dbPath, corruptedBackup);
      } catch {
        // ignore
      }

      const initial: StateDB = { preparations: [], mints: [], failedMints: [], logs: [] };
      this.atomicWriteSync(initial);
      return initial;
    }
  }

  private isValidStateDB(data: unknown): data is StateDB {
    if (!data || typeof data !== 'object') return false;
    const obj = data as Record<string, unknown>;
    return (
      Array.isArray(obj.preparations) &&
      Array.isArray(obj.mints) &&
      Array.isArray(obj.failedMints) &&
      Array.isArray(obj.logs)
    );
  }

  private async save(): Promise<void> {
    const writeTask = async () => {
      while (this.lock) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      this.lock = true;
      try {
        const json = JSON.stringify(this.db, null, 2);
        await fs.writeFile(this.tempPath, json, 'utf-8');
        await fs.rename(this.tempPath, this.dbPath);
      } catch (error) {
        console.error('[Database] 写入失败:', error);
        try {
          await fs.remove(this.tempPath);
        } catch {
          // ignore cleanup error
        }
      } finally {
        this.lock = false;
      }
    };

    this.writeQueue.push(writeTask);

    if (this.writeQueue.length === 1) {
      await this.drainWriteQueue();
    }
  }

  private async drainWriteQueue(): Promise<void> {
    while (this.writeQueue.length > 0) {
      const task = this.writeQueue[0];
      try {
        await task();
      } finally {
        this.writeQueue.shift();
      }
    }
  }

  private log(level: LogEntry['level'], module: string, message: string, data?: Record<string, unknown>): void {
    const entry: LogEntry = {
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

  async logInfo(module: string, message: string, data?: Record<string, unknown>): Promise<void> {
    this.log('info', module, message, data);
    await this.save();
  }

  async logWarn(module: string, message: string, data?: Record<string, unknown>): Promise<void> {
    this.log('warn', module, message, data);
    await this.save();
  }

  async logError(module: string, message: string, data?: Record<string, unknown>): Promise<void> {
    this.log('error', module, message, data);
    await this.save();
  }

  async logSuccess(module: string, message: string, data?: Record<string, unknown>): Promise<void> {
    this.log('success', module, message, data);
    await this.save();
  }

  async addPreparation(record: PreparationRecord): Promise<void> {
    this.db.preparations.push(record);
    await this.save();
  }

  async updatePreparation(id: string, updates: Partial<PreparationRecord>): Promise<void> {
    const idx = this.db.preparations.findIndex(p => p.id === id);
    if (idx !== -1) {
      this.db.preparations[idx] = { ...this.db.preparations[idx], ...updates, updatedAt: Date.now() };
      await this.save();
    }
  }

  getPreparation(id: string): PreparationRecord | undefined {
    return this.db.preparations.find(p => p.id === id);
  }

  getPreparationsByStatus(status: PreparationRecord['status']): PreparationRecord[] {
    return this.db.preparations.filter(p => p.status === status);
  }

  getAllPreparations(): PreparationRecord[] {
    return [...this.db.preparations];
  }

  async addMint(record: MintRecord): Promise<void> {
    this.db.mints.push(record);
    await this.save();
  }

  async updateMint(id: string, updates: Partial<MintRecord>): Promise<void> {
    const idx = this.db.mints.findIndex(m => m.id === id);
    if (idx !== -1) {
      this.db.mints[idx] = { ...this.db.mints[idx], ...updates, updatedAt: Date.now() };
      await this.save();
    }
  }

  getMint(id: string): MintRecord | undefined {
    return this.db.mints.find(m => m.id === id);
  }

  getMintByTxHash(txHash: string): MintRecord | undefined {
    return this.db.mints.find(m => m.txHash === txHash);
  }

  getAllMints(): MintRecord[] {
    return [...this.db.mints];
  }

  async addFailedMint(record: FailedMint): Promise<void> {
    this.db.failedMints.push(record);
    await this.save();
  }

  async removeFailedMint(id: string): Promise<void> {
    this.db.failedMints = this.db.failedMints.filter(f => f.id !== id);
    await this.save();
  }

  async incrementFailedMintRetry(id: string): Promise<void> {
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

  getFailedMints(): FailedMint[] {
    return [...this.db.failedMints];
  }

  getLogs(limit?: number): LogEntry[] {
    const logs = [...this.db.logs];
    return limit ? logs.slice(-limit) : logs;
  }

  async clearLogs(): Promise<void> {
    this.db.logs = [];
    await this.save();
  }

  getStats(): { totalPreparations: number; totalMints: number; confirmedMints: number; failedMints: number; pendingMints: number } {
    return {
      totalPreparations: this.db.preparations.length,
      totalMints: this.db.mints.length,
      confirmedMints: this.db.mints.filter(m => m.status === 'confirmed').length,
      failedMints: this.db.failedMints.length,
      pendingMints: this.db.mints.filter(m => m.status === 'pending' || m.status === 'minting').length,
    };
  }
}
