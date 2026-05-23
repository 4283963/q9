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
exports.IPFSService = void 0;
const axios_1 = __importDefault(require("axios"));
const form_data_1 = __importDefault(require("form-data"));
const fs = __importStar(require("fs-extra"));
const path = __importStar(require("path"));
const retry_1 = require("../utils/retry");
class IPFSService {
    constructor(config) {
        this.config = config;
        this.retryConfig = {
            maxRetries: config.maxRetries ?? 3,
            initialDelayMs: 2000,
            maxDelayMs: 30000,
            backoffFactor: 2,
            retryableErrors: retry_1.NETWORK_RETRYABLE_PATTERNS,
            onRetry: (attempt, error, delay) => {
                console.warn(`[IPFS] 第 ${attempt} 次重试 (${Math.round(delay / 1000)}s 后): ${error.message}`);
            },
        };
    }
    async uploadFile(filePath) {
        const fileName = path.basename(filePath);
        const fileBuffer = await fs.readFile(filePath);
        return (0, retry_1.withRetry)(async () => {
            switch (this.config.provider) {
                case 'pinata':
                    return this.uploadToPinata(fileBuffer, fileName);
                case 'nft.storage':
                    return this.uploadToNFTStorage(fileBuffer, fileName);
                case 'local':
                    return this.uploadToLocalNode(fileBuffer, fileName);
                default:
                    throw new Error(`不支持的 IPFS 提供商: ${this.config.provider}`);
            }
        }, this.retryConfig);
    }
    async uploadJSON(jsonData, fileName = 'metadata.json') {
        const jsonBuffer = Buffer.from(JSON.stringify(jsonData));
        return (0, retry_1.withRetry)(async () => {
            switch (this.config.provider) {
                case 'pinata':
                    return this.uploadToPinata(jsonBuffer, fileName, 'application/json');
                case 'nft.storage':
                    return this.uploadToNFTStorage(jsonBuffer, fileName);
                case 'local':
                    return this.uploadToLocalNode(jsonBuffer, fileName);
                default:
                    throw new Error(`不支持的 IPFS 提供商: ${this.config.provider}`);
            }
        }, this.retryConfig);
    }
    async uploadToPinata(buffer, fileName, mimeType = 'application/octet-stream') {
        if (!this.config.pinataApiKey || !this.config.pinataSecretApiKey) {
            throw new Error('Pinata API Key 或 Secret Key 未配置');
        }
        const formData = new form_data_1.default();
        formData.append('file', buffer, { filename: fileName, contentType: mimeType });
        const response = await axios_1.default.post('https://api.pinata.cloud/pinning/pinFileToIPFS', formData, {
            headers: {
                'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
                pinata_api_key: this.config.pinataApiKey,
                pinata_secret_api_key: this.config.pinataSecretApiKey,
            },
            maxBodyLength: Infinity,
            timeout: 120000,
        });
        const ipfsHash = response.data.IpfsHash;
        return {
            ipfsHash,
            ipfsUrl: `ipfs://${ipfsHash}`,
            pinSize: response.data.PinSize,
            timestamp: Date.now(),
        };
    }
    async uploadToNFTStorage(buffer, fileName) {
        if (!this.config.nftStorageApiKey) {
            throw new Error('NFT.Storage API Key 未配置');
        }
        const formData = new form_data_1.default();
        formData.append('file', buffer, { filename: fileName });
        const response = await axios_1.default.post('https://api.nft.storage/upload', formData, {
            headers: {
                'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
                Authorization: `Bearer ${this.config.nftStorageApiKey}`,
            },
            maxBodyLength: Infinity,
            timeout: 120000,
        });
        const ipfsHash = response.data.value.cid;
        return {
            ipfsHash,
            ipfsUrl: `ipfs://${ipfsHash}`,
            timestamp: Date.now(),
        };
    }
    async uploadToLocalNode(buffer, fileName) {
        const nodeUrl = this.config.localNodeUrl || 'http://localhost:5001';
        const formData = new form_data_1.default();
        formData.append('file', buffer, { filename: fileName });
        const response = await axios_1.default.post(`${nodeUrl}/api/v0/add`, formData, {
            headers: {
                'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
            },
            maxBodyLength: Infinity,
            timeout: 60000,
        });
        const lines = response.data.split('\n').filter((l) => l.trim());
        const lastLine = JSON.parse(lines[lines.length - 1]);
        const ipfsHash = lastLine.Hash;
        return {
            ipfsHash,
            ipfsUrl: `ipfs://${ipfsHash}`,
            timestamp: Date.now(),
        };
    }
    static getGatewayUrl(ipfsUrl, gateway = 'https://ipfs.io/ipfs/') {
        if (ipfsUrl.startsWith('ipfs://')) {
            return ipfsUrl.replace('ipfs://', gateway);
        }
        return ipfsUrl;
    }
}
exports.IPFSService = IPFSService;
