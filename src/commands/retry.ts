import { Command, Flags } from '@oclif/core';
import chalk from 'chalk';
import inquirer from 'inquirer';
import ora from 'ora';
import { Minter } from '../services/minter';
import { Database } from '../utils/db';
import type { FailedMint, MintRecord } from '../utils/types';

export default class RetryCommand extends Command {
  static description = '重试因网络或 Gas 费不足而失败的铸币任务（不重复上传 IPFS，直接从链上失败步骤继续）';

  static examples = [
    `$ nft-cli retry --task-id failed_xxx`,
    `$ nft-cli retry --all`,
    `$ nft-cli retry --task-id failed_xxx --to 0x1234...abcd`,
    `$ nft-cli retry`,
  ];

  static flags = {
    'task-id': Flags.string({
      char: 'i',
      description: '指定要重试的失败任务 ID',
      required: false,
    }),
    all: Flags.boolean({
      char: 'a',
      description: '重试所有可重试的失败任务',
      default: false,
    }),
    to: Flags.string({
      char: 't',
      description: 'NFT 接收地址（不指定则使用原始地址或钱包地址）',
      required: false,
    }),
    'db-path': Flags.string({
      description: '状态数据库路径',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(RetryCommand);
    const db = new Database(flags['db-path']);

    const rpcUrl = process.env.RPC_URL;
    const privateKey = process.env.PRIVATE_KEY;
    const contractAddress = process.env.NFT_CONTRACT_ADDRESS;

    if (!rpcUrl || !privateKey || !contractAddress) {
      this.error(chalk.red('请设置环境变量 RPC_URL, PRIVATE_KEY, NFT_CONTRACT_ADDRESS'));
    }

    const minter = new Minter(
      { rpcUrl: rpcUrl!, privateKey: privateKey!, contractAddress: contractAddress! },
      db,
    );

    const retryable = minter.getRetryableFailedMints();
    if (retryable.length === 0) {
      this.log(chalk.yellow('没有可重试的失败任务。'));
      this.log(chalk.gray('使用 nft-cli status --failed 查看所有失败记录'));
      return;
    }

    this.log(chalk.cyan(`\n当前钱包地址: ${minter.getWalletAddress()}`));
    this.log(chalk.cyan(`可重试的失败任务: ${retryable.length}\n`));

    if (flags['task-id']) {
      await this.retryById(minter, flags['task-id'], flags.to);
    } else if (flags.all) {
      await this.retryAll(minter);
    } else {
      await this.interactiveSelect(minter, retryable, flags.to);
    }
  }

  private async retryById(
    minter: Minter,
    taskId: string,
    to?: string,
  ): Promise<void> {
    const spinner = ora(`重试任务: ${taskId}`).start();

    try {
      const result = await minter.retryFailedMintById(taskId, to);

      spinner.stop();

      if (!result) {
        this.log(chalk.red(`\n✗ 任务 ${taskId} 不存在或已超过最大重试次数`));
        return;
      }

      this.printResult(result);
    } catch (error: unknown) {
      spinner.fail(chalk.red('重试失败'));
      this.error(chalk.red((error as Error).message));
    }
  }

  private async retryAll(minter: Minter): Promise<void> {
    const retryable = minter.getRetryableFailedMints();
    if (retryable.length === 0) {
      this.log(chalk.yellow('没有可重试的失败任务。'));
      return;
    }

    this.log(chalk.cyan(`将重试 ${retryable.length} 个失败任务...\n`));

    for (let i = 0; i < retryable.length; i++) {
      const failed = retryable[i];
      const spinner = ora(`[${i + 1}/${retryable.length}] 重试: ${failed.id}`).start();

      try {
        const result = await minter.retryFailedMintById(failed.id);
        spinner.stop();
        this.printResult(result!, failed.id);
      } catch (error: unknown) {
        spinner.fail(chalk.red(`任务 ${failed.id} 重试失败`));
        this.log(chalk.red(`  错误: ${(error as Error).message}`));
      }

      if (i < retryable.length - 1) {
        this.log(chalk.gray('  ---'));
      }
    }
  }

  private async interactiveSelect(
    minter: Minter,
    retryable: FailedMint[],
    to?: string,
  ): Promise<void> {
    const choices = retryable.map((f, idx) => ({
      name: `${chalk.gray(`[${idx + 1}]`)} ${chalk.cyan(f.id)} - ${chalk.gray(f.metadataIpfsUrl)}
    ${chalk.red('  原因:')} ${f.reason}
    ${chalk.yellow('  重试次数:')} ${f.retryCount}/5`,
      value: f.id,
      short: f.id,
    }));

    choices.unshift({
      name: chalk.green('全部重试'),
      value: '__all__',
      short: '全部重试',
    });
    choices.push({
      name: chalk.gray('取消'),
      value: '__cancel__',
      short: '取消',
    });

    try {
      const answer = await inquirer.prompt([
        {
          type: 'list',
          name: 'selected',
          message: '选择要重试的失败任务:',
          choices,
          pageSize: 15,
        },
      ]);

      if (answer.selected === '__cancel__') {
        this.log(chalk.gray('已取消'));
        return;
      }

      if (answer.selected === '__all__') {
        await this.retryAll(minter);
        return;
      }

      await this.retryById(minter, answer.selected, to);
    } catch {
      this.log(chalk.gray('已取消'));
    }
  }

  private printResult(result: MintRecord, taskId?: string): void {
    const statusIcon = result.status === 'confirmed' ? chalk.green('✓') : chalk.red('✗');
    const label = taskId ? `任务 ${taskId}` : '任务';

    if (result.status === 'confirmed') {
      this.log(chalk.green(`\n${statusIcon} ${label} 重试成功!`));
      this.log(chalk.gray(`  元数据: ${result.metadataIpfsUrl}`));
      if (result.txHash) {
        this.log(chalk.gray(`  交易哈希: ${result.txHash}`));
      }
      if (result.tokenId) {
        this.log(chalk.gray(`  Token ID: ${result.tokenId}`));
      }
    } else {
      this.log(chalk.red(`\n${statusIcon} ${label} 重试失败`));
      this.log(chalk.gray(`  元数据: ${result.metadataIpfsUrl}`));
      if (result.error) {
        this.log(chalk.red(`  错误: ${result.error}`));
      }
    }
  }
}
