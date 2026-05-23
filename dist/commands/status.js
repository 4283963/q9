"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@oclif/core");
const chalk_1 = __importDefault(require("chalk"));
const db_1 = require("../utils/db");
class StatusCommand extends core_1.Command {
    async run() {
        const { flags } = await this.parse(StatusCommand);
        const db = new db_1.Database(flags['db-path']);
        const stats = db.getStats();
        this.log(chalk_1.default.cyan('\n┌───────────────────────────────────┐'));
        this.log(chalk_1.default.cyan('│       NFT CLI 状态统计             │'));
        this.log(chalk_1.default.cyan('├───────────────────────────────────┤'));
        this.log(chalk_1.default.white(`  准备记录总数: ${stats.totalPreparations}`));
        this.log(chalk_1.default.white(`  铸造总数:     ${stats.totalMints}`));
        this.log(chalk_1.default.green(`  ✓ 已确认:     ${stats.confirmedMints}`));
        this.log(chalk_1.default.yellow(`  ⏳ 待处理:     ${stats.pendingMints}`));
        this.log(chalk_1.default.red(`  ✗ 失败:       ${stats.failedMints}`));
        this.log(chalk_1.default.cyan('└───────────────────────────────────┘'));
        if (flags.preparations) {
            const preps = db.getAllPreparations();
            if (preps.length === 0) {
                this.log(chalk_1.default.yellow('\n暂无准备记录'));
            }
            else {
                this.log(chalk_1.default.cyan('\n准备记录:'));
                for (const p of preps) {
                    const statusColor = p.status === 'completed' ? chalk_1.default.green : p.status === 'failed' ? chalk_1.default.red : chalk_1.default.yellow;
                    this.log(`  ${statusColor(p.status)} - ${p.imageFileName}`);
                    if (p.metadataIpfsUrl) {
                        this.log(chalk_1.default.gray(`    ${p.metadataIpfsUrl}`));
                    }
                    if (p.error) {
                        this.log(chalk_1.default.red(`    错误: ${p.error}`));
                    }
                }
            }
        }
        if (flags.mints) {
            const mints = db.getAllMints();
            if (mints.length === 0) {
                this.log(chalk_1.default.yellow('\n暂无铸造记录'));
            }
            else {
                this.log(chalk_1.default.cyan('\n铸造记录:'));
                for (const m of mints) {
                    const statusColor = m.status === 'confirmed' ? chalk_1.default.green : m.status === 'failed' ? chalk_1.default.red : chalk_1.default.yellow;
                    this.log(`  ${statusColor(m.status)} - ${m.metadataIpfsUrl}`);
                    if (m.txHash) {
                        this.log(chalk_1.default.gray(`    TX: ${m.txHash}`));
                    }
                    if (m.tokenId) {
                        this.log(chalk_1.default.gray(`    TokenID: ${m.tokenId}`));
                    }
                    if (m.error) {
                        this.log(chalk_1.default.red(`    错误: ${m.error}`));
                    }
                }
            }
        }
        if (flags.failed) {
            const failed = db.getFailedMints();
            if (failed.length === 0) {
                this.log(chalk_1.default.yellow('\n暂无失败记录'));
            }
            else {
                this.log(chalk_1.default.red('\n失败记录:'));
                for (const f of failed) {
                    this.log(`  ${chalk_1.default.red(f.metadataIpfsUrl)}`);
                    this.log(chalk_1.default.gray(`    原因: ${f.reason}`));
                    this.log(chalk_1.default.gray(`    重试次数: ${f.retryCount}`));
                }
            }
        }
        if (flags.logs) {
            const logs = db.getLogs(flags.limit);
            if (logs.length === 0) {
                this.log(chalk_1.default.yellow('\n暂无日志'));
            }
            else {
                this.log(chalk_1.default.cyan(`\n最近 ${logs.length} 条日志:`));
                for (const log of logs) {
                    const time = new Date(log.timestamp).toLocaleTimeString();
                    const levelColors = {
                        info: chalk_1.default.blue,
                        warn: chalk_1.default.yellow,
                        error: chalk_1.default.red,
                        success: chalk_1.default.green,
                    };
                    const colorFn = levelColors[log.level] || chalk_1.default.white;
                    this.log(`  ${chalk_1.default.gray(time)} ${colorFn(`[${log.level.toUpperCase()}]`)} ${log.module}: ${log.message}`);
                }
            }
        }
    }
}
StatusCommand.description = '查看状态统计和日志';
StatusCommand.examples = [
    `$ nft-cli status`,
    `$ nft-cli status --logs --limit 50`,
    `$ nft-cli status --preparations`,
    `$ nft-cli status --mints`,
    `$ nft-cli status --failed`,
];
StatusCommand.flags = {
    logs: core_1.Flags.boolean({
        char: 'l',
        description: '显示日志',
        default: false,
    }),
    limit: core_1.Flags.integer({
        description: '日志条数限制',
        default: 20,
    }),
    preparations: core_1.Flags.boolean({
        description: '显示所有准备记录',
        default: false,
    }),
    mints: core_1.Flags.boolean({
        description: '显示所有铸造记录',
        default: false,
    }),
    failed: core_1.Flags.boolean({
        description: '显示失败记录',
        default: false,
    }),
    'db-path': core_1.Flags.string({
        description: '状态数据库路径',
        required: false,
    }),
};
exports.default = StatusCommand;
