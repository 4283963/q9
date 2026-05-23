"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@oclif/core");
const chalk_1 = __importDefault(require("chalk"));
const ora_1 = __importDefault(require("ora"));
const minter_1 = require("../services/minter");
const db_1 = require("../utils/db");
class MintCommand extends core_1.Command {
    async run() {
        const { flags } = await this.parse(MintCommand);
        const db = new db_1.Database(flags['db-path']);
        if (flags.status) {
            await this.showStatus(db);
            return;
        }
        const rpcUrl = process.env.RPC_URL;
        const privateKey = process.env.PRIVATE_KEY;
        const contractAddress = process.env.NFT_CONTRACT_ADDRESS;
        if (!rpcUrl || !privateKey || !contractAddress) {
            this.error(chalk_1.default.red('请设置环境变量 RPC_URL, PRIVATE_KEY, NFT_CONTRACT_ADDRESS'));
        }
        if (flags.retry) {
            await this.retryFailed(db, rpcUrl, privateKey, contractAddress);
            return;
        }
        if (!flags.to) {
            this.error(chalk_1.default.red('请指定接收地址 --to'));
        }
        const minter = new minter_1.Minter({
            rpcUrl: rpcUrl,
            privateKey: privateKey,
            contractAddress: contractAddress,
        }, db);
        const spinner = (0, ora_1.default)('初始化区块链交互器...').start();
        try {
            this.log(chalk_1.default.cyan(`\n钱包地址: ${minter.getWalletAddress()}`));
            if (flags['preparation-id']) {
                spinner.text = chalk_1.default.blue('铸造单个 NFT...');
                const result = await minter.mintSingle(flags.to, flags['preparation-id']);
                spinner.stop();
                if (result) {
                    this.printMintResult(result);
                }
                else {
                    this.log(chalk_1.default.red('铸造失败'));
                }
            }
            else {
                spinner.text = chalk_1.default.blue('批量铸造 NFT...');
                const results = await minter.mintAll(flags.to);
                spinner.stop();
                if (results.length === 0) {
                    this.log(chalk_1.default.yellow('没有需要铸造的 NFT'));
                }
                else {
                    this.log(chalk_1.default.green(`\n✓ 铸造完成!`));
                    this.log(chalk_1.default.cyan(`  总计: ${results.length}`));
                    for (const result of results) {
                        this.printMintResult(result);
                    }
                }
            }
        }
        catch (error) {
            spinner.fail(chalk_1.default.red('铸造失败'));
            this.error(chalk_1.default.red(error.message));
        }
    }
    async retryFailed(db, rpcUrl, privateKey, contractAddress) {
        const spinner = (0, ora_1.default)('重试失败的铸造...').start();
        try {
            const minter = new minter_1.Minter({ rpcUrl, privateKey, contractAddress }, db);
            const results = await minter.retryFailed();
            spinner.stop();
            if (results.length === 0) {
                this.log(chalk_1.default.yellow('没有可重试的失败铸造'));
            }
            else {
                this.log(chalk_1.default.green(`\n✓ 重试完成!`));
                this.log(chalk_1.default.cyan(`  处理: ${results.length}`));
                for (const result of results) {
                    this.printMintResult(result);
                }
            }
        }
        catch (error) {
            spinner.fail(chalk_1.default.red('重试失败'));
            this.error(chalk_1.default.red(error.message));
        }
    }
    async showStatus(db) {
        const stats = db.getStats();
        this.log(chalk_1.default.cyan('\n┌──────────────────────────────┐'));
        this.log(chalk_1.default.cyan('│     NFT CLI 状态统计         │'));
        this.log(chalk_1.default.cyan('├──────────────────────────────┤'));
        this.log(chalk_1.default.white(`  准备记录总数: ${stats.totalPreparations}`));
        this.log(chalk_1.default.white(`  铸造总数:     ${stats.totalMints}`));
        this.log(chalk_1.default.green(`  ✓ 已确认:     ${stats.confirmedMints}`));
        this.log(chalk_1.default.yellow(`  ⏳ 待处理:     ${stats.pendingMints}`));
        this.log(chalk_1.default.red(`  ✗ 失败:       ${stats.failedMints}`));
        this.log(chalk_1.default.cyan('└──────────────────────────────┘'));
        const failedMints = db.getFailedMints();
        if (failedMints.length > 0) {
            this.log(chalk_1.default.red(`\n失败列表:`));
            for (const failed of failedMints) {
                this.log(chalk_1.default.red(`  - ${failed.metadataIpfsUrl}`));
                this.log(chalk_1.default.gray(`    原因: ${failed.reason}`));
                this.log(chalk_1.default.gray(`    重试次数: ${failed.retryCount}`));
            }
        }
    }
    printMintResult(result) {
        const statusIcon = result.status === 'confirmed' ? chalk_1.default.green('✓') : chalk_1.default.red('✗');
        this.log(`\n  ${statusIcon} ${result.metadataIpfsUrl}`);
        if (result.txHash) {
            this.log(chalk_1.default.gray(`    交易哈希: ${result.txHash}`));
        }
        if (result.tokenId) {
            this.log(chalk_1.default.gray(`    Token ID: ${result.tokenId}`));
        }
        if (result.status === 'failed') {
            this.log(chalk_1.default.red(`    状态: 失败`));
        }
    }
}
MintCommand.description = '区块链交互器：调用智能合约 Mint 接口铸造 NFT';
MintCommand.examples = [
    `$ nft-cli mint --to 0x1234...abcd`,
    `$ nft-cli mint --to 0x1234...abcd --preparation-id prep_xxx`,
    `$ nft-cli mint --retry`,
    `$ nft-cli mint --status`,
];
MintCommand.flags = {
    to: core_1.Flags.string({
        char: 't',
        description: '接收 NFT 的钱包地址',
        required: false,
    }),
    'preparation-id': core_1.Flags.string({
        char: 'p',
        description: '指定要铸造的准备记录 ID（不指定则铸造所有已完成的）',
        required: false,
    }),
    retry: core_1.Flags.boolean({
        description: '重试失败的铸造',
        default: false,
    }),
    status: core_1.Flags.boolean({
        description: '查看当前状态统计',
        default: false,
    }),
    'db-path': core_1.Flags.string({
        description: '状态数据库路径',
        required: false,
    }),
};
exports.default = MintCommand;
