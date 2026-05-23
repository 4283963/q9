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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@oclif/core");
const path = __importStar(require("path"));
const fs = __importStar(require("fs-extra"));
const chalk_1 = __importDefault(require("chalk"));
const ora_1 = __importDefault(require("ora"));
const preparer_1 = require("../services/preparer");
const db_1 = require("../utils/db");
class PrepareCommand extends core_1.Command {
    async run() {
        const { flags } = await this.parse(PrepareCommand);
        const inputDir = path.resolve(flags.input);
        if (!fs.existsSync(inputDir)) {
            this.error(chalk_1.default.red(`图片目录不存在: ${inputDir}`));
        }
        const db = new db_1.Database(flags['db-path']);
        const spinner = (0, ora_1.default)('初始化本地资源准备器...').start();
        try {
            const ipfsConfig = this.buildIpfsConfig(flags);
            const preparer = new preparer_1.Preparer({
                inputDir,
                namePrefix: flags['name-prefix'],
                description: flags.description,
                externalUrl: flags['external-url'],
                backgroundColor: flags['background-color'],
                ipfsConfig,
                db,
            });
            spinner.text = chalk_1.default.blue('开始处理图片...');
            const records = await preparer.prepareAll();
            spinner.stop();
            const successCount = records.filter(r => r.status === 'completed').length;
            const failCount = records.filter(r => r.status === 'failed').length;
            this.log(chalk_1.default.green(`\n✓ 处理完成!`));
            this.log(chalk_1.default.green(`  成功: ${successCount}`));
            if (failCount > 0) {
                this.log(chalk_1.default.red(`  失败: ${failCount}`));
            }
            this.log(chalk_1.default.cyan(`  总计: ${records.length}`));
            for (const record of records) {
                if (record.status === 'completed') {
                    this.log(chalk_1.default.green(`\n  ${record.imageFileName}`));
                    this.log(chalk_1.default.gray(`    图片: ${record.imageIpfsUrl}`));
                    this.log(chalk_1.default.gray(`    元数据: ${record.metadataIpfsUrl}`));
                }
                else {
                    this.log(chalk_1.default.red(`\n  ${record.imageFileName} - 失败`));
                    this.log(chalk_1.default.gray(`    错误: ${record.error}`));
                }
            }
        }
        catch (error) {
            spinner.fail(chalk_1.default.red('处理失败'));
            this.error(chalk_1.default.red(error.message));
        }
    }
    buildIpfsConfig(flags) {
        const provider = flags['ipfs-provider'];
        const config = { provider: provider };
        if (provider === 'pinata') {
            const apiKey = process.env.PINATA_API_KEY;
            const secretKey = process.env.PINATA_SECRET_API_KEY;
            if (!apiKey || !secretKey) {
                throw new Error('请设置环境变量 PINATA_API_KEY 和 PINATA_SECRET_API_KEY');
            }
            config.pinataApiKey = apiKey;
            config.pinataSecretApiKey = secretKey;
        }
        else if (provider === 'nft.storage') {
            const apiKey = process.env.NFT_STORAGE_API_KEY;
            if (!apiKey) {
                throw new Error('请设置环境变量 NFT_STORAGE_API_KEY');
            }
            config.nftStorageApiKey = apiKey;
        }
        else if (provider === 'local') {
            config.localNodeUrl = flags['ipfs-node-url'] || process.env.IPFS_NODE_URL || 'http://localhost:5001';
        }
        return config;
    }
}
PrepareCommand.description = '本地资源准备器：读取图片、生成元数据 JSON、上传到 IPFS';
PrepareCommand.examples = [
    `$ nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection of MyNFT"`,
    `$ nft-cli prepare --input ./images --ipfs-provider pinata`,
    `$ nft-cli prepare --input ./images --ipfs-provider local`,
];
PrepareCommand.flags = {
    input: core_1.Flags.string({
        char: 'i',
        description: '图片目录路径',
        required: true,
    }),
    'name-prefix': core_1.Flags.string({
        char: 'n',
        description: 'NFT 名称前缀',
        required: true,
    }),
    description: core_1.Flags.string({
        char: 'd',
        description: 'NFT 描述',
        required: true,
    }),
    'external-url': core_1.Flags.string({
        description: '外部链接 URL',
        required: false,
    }),
    'background-color': core_1.Flags.string({
        description: '背景色（十六进制，不含 #）',
        required: false,
    }),
    'ipfs-provider': core_1.Flags.string({
        description: 'IPFS 提供商 (pinata / nft.storage / local)',
        options: ['pinata', 'nft.storage', 'local'],
        default: 'pinata',
    }),
    'ipfs-node-url': core_1.Flags.string({
        description: '自建 IPFS 节点 URL',
        required: false,
    }),
    'db-path': core_1.Flags.string({
        description: '状态数据库路径',
        required: false,
    }),
};
exports.default = PrepareCommand;
