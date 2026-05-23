import { Command, Flags } from '@oclif/core';
import * as path from 'path';
import * as fs from 'fs-extra';
import chalk from 'chalk';
import ora from 'ora';
import { Preparer } from '../services/preparer';
import { IPFSConfig } from '../services/ipfs';
import { Database } from '../utils/db';

export default class PrepareCommand extends Command {
  static description = '本地资源准备器：读取图片、生成元数据 JSON、上传到 IPFS';

  static examples = [
    `$ nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection of MyNFT"`,
    `$ nft-cli prepare --input ./images --ipfs-provider pinata`,
    `$ nft-cli prepare --input ./images --ipfs-provider local`,
  ];

  static flags = {
    input: Flags.string({
      char: 'i',
      description: '图片目录路径',
      required: true,
    }),
    'name-prefix': Flags.string({
      char: 'n',
      description: 'NFT 名称前缀',
      required: true,
    }),
    description: Flags.string({
      char: 'd',
      description: 'NFT 描述',
      required: true,
    }),
    'external-url': Flags.string({
      description: '外部链接 URL',
      required: false,
    }),
    'background-color': Flags.string({
      description: '背景色（十六进制，不含 #）',
      required: false,
    }),
    'ipfs-provider': Flags.string({
      description: 'IPFS 提供商 (pinata / nft.storage / local)',
      options: ['pinata', 'nft.storage', 'local'],
      default: 'pinata',
    }),
    'ipfs-node-url': Flags.string({
      description: '自建 IPFS 节点 URL',
      required: false,
    }),
    'db-path': Flags.string({
      description: '状态数据库路径',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(PrepareCommand);

    const inputDir = path.resolve(flags.input);
    if (!fs.existsSync(inputDir)) {
      this.error(chalk.red(`图片目录不存在: ${inputDir}`));
    }

    const db = new Database(flags['db-path']);

    const spinner = ora('初始化本地资源准备器...').start();

    try {
      const ipfsConfig: IPFSConfig = this.buildIpfsConfig(flags);

      const preparer = new Preparer({
        inputDir,
        namePrefix: flags['name-prefix'],
        description: flags.description,
        externalUrl: flags['external-url'],
        backgroundColor: flags['background-color'],
        ipfsConfig,
        db,
      });

      spinner.text = chalk.blue('开始处理图片...');
      const records = await preparer.prepareAll();

      spinner.stop();

      const successCount = records.filter(r => r.status === 'completed').length;
      const failCount = records.filter(r => r.status === 'failed').length;

      this.log(chalk.green(`\n✓ 处理完成!`));
      this.log(chalk.green(`  成功: ${successCount}`));
      if (failCount > 0) {
        this.log(chalk.red(`  失败: ${failCount}`));
      }
      this.log(chalk.cyan(`  总计: ${records.length}`));

      for (const record of records) {
        if (record.status === 'completed') {
          this.log(chalk.green(`\n  ${record.imageFileName}`));
          this.log(chalk.gray(`    图片: ${record.imageIpfsUrl}`));
          this.log(chalk.gray(`    元数据: ${record.metadataIpfsUrl}`));
        } else {
          this.log(chalk.red(`\n  ${record.imageFileName} - 失败`));
          this.log(chalk.gray(`    错误: ${record.error}`));
        }
      }
    } catch (error: unknown) {
      spinner.fail(chalk.red('处理失败'));
      this.error(chalk.red((error as Error).message));
    }
  }

  private buildIpfsConfig(flags: Record<string, unknown>): IPFSConfig {
    const provider = flags['ipfs-provider'] as string;

    const config: IPFSConfig = { provider: provider as IPFSConfig['provider'] };

    if (provider === 'pinata') {
      const apiKey = process.env.PINATA_API_KEY;
      const secretKey = process.env.PINATA_SECRET_API_KEY;

      if (!apiKey || !secretKey) {
        throw new Error('请设置环境变量 PINATA_API_KEY 和 PINATA_SECRET_API_KEY');
      }

      config.pinataApiKey = apiKey;
      config.pinataSecretApiKey = secretKey;
    } else if (provider === 'nft.storage') {
      const apiKey = process.env.NFT_STORAGE_API_KEY;
      if (!apiKey) {
        throw new Error('请设置环境变量 NFT_STORAGE_API_KEY');
      }
      config.nftStorageApiKey = apiKey;
    } else if (provider === 'local') {
      config.localNodeUrl = (flags['ipfs-node-url'] as string) || process.env.IPFS_NODE_URL || 'http://localhost:5001';
    }

    return config;
  }
}
