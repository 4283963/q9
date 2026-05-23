import { Command, Flags } from '@oclif/core';
import chalk from 'chalk';
import { Database } from '../utils/db';

export default class StatusCommand extends Command {
  static description = '查看状态统计和日志';

  static examples = [
    `$ nft-cli status`,
    `$ nft-cli status --logs --limit 50`,
    `$ nft-cli status --preparations`,
    `$ nft-cli status --mints`,
    `$ nft-cli status --failed`,
  ];

  static flags = {
    logs: Flags.boolean({
      char: 'l',
      description: '显示日志',
      default: false,
    }),
    limit: Flags.integer({
      description: '日志条数限制',
      default: 20,
    }),
    preparations: Flags.boolean({
      description: '显示所有准备记录',
      default: false,
    }),
    mints: Flags.boolean({
      description: '显示所有铸造记录',
      default: false,
    }),
    failed: Flags.boolean({
      description: '显示失败记录',
      default: false,
    }),
    'db-path': Flags.string({
      description: '状态数据库路径',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(StatusCommand);
    const db = new Database(flags['db-path']);

    const stats = db.getStats();

    this.log(chalk.cyan('\n┌───────────────────────────────────┐'));
    this.log(chalk.cyan('│       NFT CLI 状态统计             │'));
    this.log(chalk.cyan('├───────────────────────────────────┤'));
    this.log(chalk.white(`  准备记录总数: ${stats.totalPreparations}`));
    this.log(chalk.white(`  铸造总数:     ${stats.totalMints}`));
    this.log(chalk.green(`  ✓ 已确认:     ${stats.confirmedMints}`));
    this.log(chalk.yellow(`  ⏳ 待处理:     ${stats.pendingMints}`));
    this.log(chalk.red(`  ✗ 失败:       ${stats.failedMints}`));
    this.log(chalk.cyan('└───────────────────────────────────┘'));

    if (flags.preparations) {
      const preps = db.getAllPreparations();
      if (preps.length === 0) {
        this.log(chalk.yellow('\n暂无准备记录'));
      } else {
        this.log(chalk.cyan('\n准备记录:'));
        for (const p of preps) {
          const statusColor = p.status === 'completed' ? chalk.green : p.status === 'failed' ? chalk.red : chalk.yellow;
          this.log(`  ${statusColor(p.status)} - ${p.imageFileName}`);
          if (p.metadataIpfsUrl) {
            this.log(chalk.gray(`    ${p.metadataIpfsUrl}`));
          }
          if (p.error) {
            this.log(chalk.red(`    错误: ${p.error}`));
          }
        }
      }
    }

    if (flags.mints) {
      const mints = db.getAllMints();
      if (mints.length === 0) {
        this.log(chalk.yellow('\n暂无铸造记录'));
      } else {
        this.log(chalk.cyan('\n铸造记录:'));
        for (const m of mints) {
          const statusColor = m.status === 'confirmed' ? chalk.green : m.status === 'failed' ? chalk.red : chalk.yellow;
          this.log(`  ${statusColor(m.status)} - ${m.metadataIpfsUrl}`);
          if (m.txHash) {
            this.log(chalk.gray(`    TX: ${m.txHash}`));
          }
          if (m.tokenId) {
            this.log(chalk.gray(`    TokenID: ${m.tokenId}`));
          }
          if (m.error) {
            this.log(chalk.red(`    错误: ${m.error}`));
          }
        }
      }
    }

    if (flags.failed) {
      const failed = db.getFailedMints();
      if (failed.length === 0) {
        this.log(chalk.yellow('\n暂无失败记录'));
      } else {
        this.log(chalk.red('\n失败记录:'));
        for (const f of failed) {
          this.log(`  ${chalk.red(f.metadataIpfsUrl)}`);
          this.log(chalk.gray(`    原因: ${f.reason}`));
          this.log(chalk.gray(`    重试次数: ${f.retryCount}`));
        }
      }
    }

    if (flags.logs) {
      const logs = db.getLogs(flags.limit);
      if (logs.length === 0) {
        this.log(chalk.yellow('\n暂无日志'));
      } else {
        this.log(chalk.cyan(`\n最近 ${logs.length} 条日志:`));
        for (const log of logs) {
          const time = new Date(log.timestamp).toLocaleTimeString();
          const levelColors: Record<string, (str: string) => string> = {
            info: chalk.blue,
            warn: chalk.yellow,
            error: chalk.red,
            success: chalk.green,
          };
          const colorFn = levelColors[log.level] || chalk.white;
          this.log(`  ${chalk.gray(time)} ${colorFn(`[${log.level.toUpperCase()}]`)} ${log.module}: ${log.message}`);
        }
      }
    }
  }
}
