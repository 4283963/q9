# NFT CLI - 数字藏品自动生成元数据、上传 IPFS 并上链铸币工具

基于 Node.js (oclif) 开发的终端命令行工具，用于自动化 NFT 元数据生成、IPFS 上传和区块链铸币流程。

## 功能模块

### 1. 本地资源准备器 (prepare)
- 读取用户指定目录下的图片文件
- 自动生成符合 ERC-721 标准的 JSON 元数据
- 批量上传图片和元数据到 IPFS 存储服务
- 支持 Pinata、nft.storage 和自建 IPFS 节点

### 2. 区块链交互器 (mint)
- 调用智能合约的 Mint 接口铸造 NFT
- 支持单个铸造和批量铸造
- 自动解析 Transfer 事件获取 Token ID
- 失败队列自动重试机制
- 交易确认后更新状态

### 3. 状态追踪 (status)
- 所有操作日志实时写入本地 JSON 文件数据库
- 记录上链交易哈希、Token ID、区块号
- 失败队列持久化，支持重试
- 统计信息一览

## 安装

```bash
npm install
npm run build
```

## 配置

复制 `.env.example` 为 `.env` 并填写配置：

```bash
cp .env.example .env
```

### 环境变量说明

| 变量 | 说明 | 必填 |
|------|------|------|
| `RPC_URL` | 区块链 RPC 节点 URL | 铸币时必填 |
| `PRIVATE_KEY` | 钱包私钥（不含 0x 前缀） | 铸币时必填 |
| `NFT_CONTRACT_ADDRESS` | NFT 智能合约地址 | 铸币时必填 |
| `PINATA_API_KEY` | Pinata API Key | 使用 Pinata 时必填 |
| `PINATA_SECRET_API_KEY` | Pinata Secret API Key | 使用 Pinata 时必填 |
| `NFT_STORAGE_API_KEY` | NFT.Storage API Key | 使用 nft.storage 时必填 |
| `IPFS_NODE_URL` | 自建 IPFS 节点 URL | 使用 local 时可选 |
| `STATE_DB_PATH` | 本地状态数据库路径 | 可选，默认 ./data/state.json |

## 使用

### 准备资源（上传到 IPFS）

```bash
# 使用 Pinata 上传
nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection of MyNFT"

# 使用 nft.storage 上传
nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection" --ipfs-provider nft.storage

# 使用自建 IPFS 节点
nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection" --ipfs-provider local --ipfs-node-url http://localhost:5001

# 添加自定义外部链接和背景色
nft-cli prepare --input ./images --name-prefix "MyNFT" --description "A collection" --external-url https://example.com --background-color 1a1a2e
```

### 铸造 NFT

```bash
# 铸造所有已完成准备的 NFT
nft-cli mint --to 0x1234567890123456789012345678901234567890

# 铸造指定的准备记录
nft-cli mint --to 0x1234567890123456789012345678901234567890 --preparation-id prep_xxx

# 重试失败的铸造
nft-cli mint --retry
```

### 查看状态

```bash
# 查看统计信息
nft-cli status

# 查看详细日志
nft-cli status --logs --limit 50

# 查看所有准备记录
nft-cli status --preparations

# 查看所有铸造记录
nft-cli status --mints

# 查看失败记录
nft-cli status --failed
```

## 智能合约要求

工具默认使用以下 ERC-721 ABI：

```solidity
function mint(address to, string memory tokenURI) returns (uint256)
function tokenURI(uint256 tokenId) view returns (string)
function totalSupply() view returns (uint256)
function balanceOf(address owner) view returns (uint256)
```

如果你的合约接口不同，可以通过 `NFT_CONTRACT_ABI` 环境变量设置自定义 ABI JSON。

## 项目结构

```
q9/
├── src/
│   ├── index.ts              # CLI 入口
│   ├── commands/
│   │   ├── prepare.ts        # 准备命令
│   │   ├── mint.ts           # 铸造命令
│   │   └── status.ts         # 状态命令
│   ├── services/
│   │   ├── preparer.ts       # 资源准备器核心逻辑
│   │   ├── minter.ts         # 铸造器核心逻辑
│   │   ├── ipfs.ts           # IPFS 上传服务
│   │   └── blockchain.ts     # 区块链交互服务
│   └── utils/
│       ├── db.ts             # 本地 JSON 数据库
│       └── types.ts          # 类型定义
├── data/
│   └── state.json            # 状态数据库
├── bin/
│   └── run                   # CLI 可执行文件
├── package.json
├── tsconfig.json
└── .env.example
```

## 状态数据库格式

```json
{
  "preparations": [
    {
      "id": "prep_xxx",
      "imageFileName": "image1.png",
      "imagePath": "/path/to/image1.png",
      "imageCid": "Qm...",
      "imageIpfsUrl": "ipfs://Qm...",
      "metadataCid": "Qm...",
      "metadataIpfsUrl": "ipfs://Qm...",
      "metadata": { ... },
      "status": "completed",
      "createdAt": 1234567890,
      "updatedAt": 1234567890
    }
  ],
  "mints": [
    {
      "id": "mint_xxx",
      "preparationId": "prep_xxx",
      "metadataIpfsUrl": "ipfs://Qm...",
      "tokenId": "1",
      "txHash": "0x...",
      "status": "confirmed",
      "blockNumber": 12345,
      "createdAt": 1234567890,
      "updatedAt": 1234567890
    }
  ],
  "failedMints": [
    {
      "id": "failed_xxx",
      "preparationId": "prep_xxx",
      "metadataIpfsUrl": "ipfs://Qm...",
      "reason": "交易回滚",
      "retryCount": 1,
      "createdAt": 1234567890
    }
  ],
  "logs": [
    {
      "timestamp": 1234567890,
      "level": "info",
      "module": "Preparer",
      "message": "处理: image1.png"
    }
  ]
}
```

## 许可证

MIT
