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
Object.defineProperty(exports, "__esModule", { value: true });
exports.Preparer = void 0;
const path = __importStar(require("path"));
const glob_1 = require("glob");
const ipfs_1 = require("../services/ipfs");
class Preparer {
    constructor(config) {
        this.config = config;
        this.ipfs = new ipfs_1.IPFSService(config.ipfsConfig);
        this.db = config.db;
    }
    async prepareAll() {
        const imageFiles = await this.findImageFiles(this.config.inputDir);
        const records = [];
        this.db.logInfo('Preparer', `找到 ${imageFiles.length} 个图片文件`, { count: imageFiles.length });
        for (let i = 0; i < imageFiles.length; i++) {
            const imageFile = imageFiles[i];
            const record = await this.prepareSingle(imageFile, i + 1);
            records.push(record);
        }
        return records;
    }
    async findImageFiles(dir) {
        const patterns = ['**/*.{png,jpg,jpeg,gif,webp,svg,mp4,glb,gltf}'];
        const files = [];
        for (const pattern of patterns) {
            const matches = await (0, glob_1.glob)(path.join(dir, pattern), { nodir: true });
            files.push(...matches);
        }
        return [...new Set(files)].sort();
    }
    async prepareSingle(imagePath, index) {
        const imageFileName = path.basename(imagePath);
        const baseName = path.parse(imageFileName).name;
        const record = {
            id: `prep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            imageFileName,
            imagePath,
            imageCid: '',
            imageIpfsUrl: '',
            metadataCid: '',
            metadataIpfsUrl: '',
            metadata: this.generateMetadata(baseName, index),
            status: 'pending',
            createdAt: Date.now(),
            updatedAt: Date.now(),
        };
        await this.db.addPreparation(record);
        await this.db.logInfo('Preparer', `处理: ${imageFileName}`, { file: imageFileName });
        try {
            await this.db.updatePreparation(record.id, { status: 'uploading_image' });
            await this.db.logInfo('Preparer', `上传图片到 IPFS: ${imageFileName}`);
            const imageResult = await this.ipfs.uploadFile(imagePath);
            record.imageCid = imageResult.ipfsHash;
            record.imageIpfsUrl = imageResult.ipfsUrl;
            record.metadata.image = imageResult.ipfsUrl;
            await this.db.updatePreparation(record.id, {
                imageCid: record.imageCid,
                imageIpfsUrl: record.imageIpfsUrl,
                status: 'uploading_metadata',
            });
            await this.db.logSuccess('Preparer', `图片上传成功: ${imageResult.ipfsUrl}`, {
                imageCid: imageResult.ipfsHash,
            });
            await this.db.logInfo('Preparer', `上传元数据到 IPFS: ${imageFileName}`);
            const metadataResult = await this.ipfs.uploadJSON(record.metadata, `${baseName}.json`);
            record.metadataCid = metadataResult.ipfsHash;
            record.metadataIpfsUrl = metadataResult.ipfsUrl;
            record.status = 'completed';
            await this.db.updatePreparation(record.id, {
                metadataCid: record.metadataCid,
                metadataIpfsUrl: record.metadataIpfsUrl,
                status: 'completed',
            });
            await this.db.logSuccess('Preparer', `元数据上传成功: ${metadataResult.ipfsUrl}`, {
                metadataCid: metadataResult.ipfsHash,
            });
        }
        catch (error) {
            const err = error;
            record.status = 'failed';
            record.error = err.message;
            await this.db.updatePreparation(record.id, {
                status: 'failed',
                error: err.message,
            });
            await this.db.logError('Preparer', `处理失败: ${imageFileName} - ${err.message}`, {
                file: imageFileName,
                error: err.message,
            });
        }
        return record;
    }
    generateMetadata(baseName, index) {
        const metadata = {
            name: `${this.config.namePrefix} #${index}`,
            description: this.config.description,
            image: '',
            attributes: this.config.attributes || [],
        };
        if (this.config.externalUrl) {
            metadata.external_url = this.config.externalUrl;
        }
        if (this.config.backgroundColor) {
            metadata.background_color = this.config.backgroundColor;
        }
        return metadata;
    }
}
exports.Preparer = Preparer;
