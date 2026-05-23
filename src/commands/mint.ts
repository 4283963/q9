import { Command, Flags } from '@oclif/core';
import chalk from 'chalk';
import ora from 'ora';
import { Minter } from '../services/minter';
import { Database } from '../utils/db';

export default class MintCommand extends Command {
  static description = '区块链交互器：调用智能合约 Mint 接口铸造 NFT';

  static examples = [
    `$ nft-cli mint --to 0x1234...abcd`,
    `$ nft-cli mint --to 0x1234...abcd --preparation-id prep_xxx`,
    `$ nft-cli mint --retry`,
    `$ nft-cli mint --status`,
  ];

  static flags = {
    to: Flags.string({
      char: 't',
      description: '接收 NFT 的钱包地址',
      required: false,
    }),
    'preparation-id': Flags.string({
      char: 'p',
      description: '指定要铸造的准备记录 ID（不指定则铸造所有已完成的）',
      required: false,
    }),
    retry: Flags.boolean({
      description: '重试失败的铸造',
      default: false,
    }),
    status: Flags.boolean({
      description: '查看当前状态统计',
      default: false,
    }),
    'db-path': Flags.string({
      description: '状态数据库路径',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MintCommand);
    const db = new Database(flags['db-path']);

    if (flags.status) {
      await this.showStatus(db);
      return;
    }

    const rpcUrl = process.env.RPC_URL;
    const privateKey = process.env.PRIVATE_KEY;
    const contractAddress = process.env.NFT_CONTRACT_ADDRESS;

    if (!rpcUrl || !privateKey || !contractAddress) {
      this.error(chalk.red('请设置环境变量 RPC_URL, PRIVATE_KEY, NFT_CONTRACT_ADDRESS'));
    }

    if (flags.retry) {
      await this.retryFailed(db, rpcUrl!, privateKey!, contractAddress!);
      return;
    }

    if (!flags.to) {
      this.error(chalk.red('请指定接收地址 --to'));
    }

    const minter = new Minter(
      {
        rpcUrl: rpcUrl!,
        privateKey: privateKey!,
        contractAddress: contractAddress!,
      },
      db,
    );

    const spinner = ora('初始化区块链交互器...').start();

    try {
      this.log(chalk.cyan(`\n钱包地址: ${minter.getWalletAddress()}`));

      if (flags['preparation-id']) {
        spinner.text = chalk.blue('铸造单个 NFT...');
        const result = await minter.mintSingle(flags.to!, flags['preparation-id']);

        spinner.stop();

        if (result) {
          this.printMintResult(result);
        } else {
          this.log(chalk.red('铸造失败'));
        }
      } else {
        spinner.text = chalk.blue('批量铸造 NFT...');
        const results = await minter.mintAll(flags.to!);

        spinner.stop();

        if (results.length === 0) {
          this.log(chalk.yellow('没有需要铸造的 NFT'));
        } else {
          this.log(chalk.green(`\n✓ 铸造完成!`));
          this.log(chalk.cyan(`  总计: ${results.length}`));

          for (const result of results) {
            this.printMintResult(result);
          }
        }
      }
    } catch (error: unknown) {
      spinner.fail(chalk.red('铸造失败'));
      this.error(chalk.red((error as Error).message));
    }
  }

  private async retryFailed(db: Database, rpcUrl: string, privateKey: string, contractAddress: string): Promise<void> {
    const spinner = ora('重试失败的铸造...').start();

    try {
      const minter = new Minter({ rpcUrl, privateKey, contractAddress }, db);
      const results = await minter.retryFailed();

      spinner.stop();

      if (results.length === 0) {
        this.log(chalk.yellow('没有可重试的失败铸造'));
      } else {
        this.log(chalk.green(`\n✓ 重试完成!`));
        this.log(chalk.cyan(`  处理: ${results.length}`));

        for (const result of results) {
          this.printMintResult(result);
        }
      }
    } catch (error: unknown) {
      spinner.fail(chalk.red('重试失败'));
      this.error(chalk.red((error as Error).message));
    }
  }

  private async showStatus(db: Database): Promise<void> {
    const stats = db.getStats();

    this.log(chalk.cyan('\n┌──────────────────────────────┐'));
    this.log(chalk.cyan('│     NFT CLI 状态统计         │'));
    this.log(chalk.cyan('├──────────────────────────────┤'));
    this.log(chalk.white(`  准备记录总数: ${stats.totalPreparations}`));
    this.log(chalk.white(`  铸造总数:     ${stats.totalMints}`));
    this.log(chalk.green(`  ✓ 已确认:     ${stats.confirmedMints}`));
    this.log(chalk.yellow(`  ⏳ 待处理:     ${stats.pendingMints}`));
    this.log(chalk.red(`  ✗ 失败:       ${stats.failedMints}`));
    this.log(chalk.cyan('└──────────────────────────────┘'));

    const failedMints = db.getFailedMints();
    if (failedMints.length > 0) {
      this.log(chalk.red(`\n失败列表:`));
      for (const failed of failedMints) {
        this.log(chalk.red(`  - ${failed.metadataIpfsUrl}`));
        this.log(chalk.gray(`    原因: ${failed.reason}`));
        this.log(chalk.gray(`    重试次数: ${failed.retryCount}`));
      }
    }
  }

  private printMintResult(result: { txHash: string; status: string; tokenId?: string; metadataIpfsUrl: string }): void {
    const statusIcon = result.status === 'confirmed' ? chalk.green('✓') : chalk.red('✗');
    this.log(`\n  ${statusIcon} ${result.metadataIpfsUrl}`);
    if (result.txHash) {
      this.log(chalk.gray(`    交易哈希: ${result.txHash}`));
    }
    if (result.tokenId) {
      this.log(chalk.gray(`    Token ID: ${result.tokenId}`));
    }
    if (result.status === 'failed') {
      this.log(chalk.red(`    状态: 失败`));
    }
  }
}
