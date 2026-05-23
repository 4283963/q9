import * as path from 'path';
import * as fs from 'fs-extra';
import { glob } from 'glob';
import type { NFTMetadata, NFTAttribute, PreparationRecord, IPFSUploadResult } from '../utils/types';
import { IPFSService, IPFSConfig } from '../services/ipfs';
import { Database } from '../utils/db';

export interface PreparerConfig {
  inputDir: string;
  namePrefix: string;
  description: string;
  externalUrl?: string;
  backgroundColor?: string;
  attributes?: NFTAttribute[];
  ipfsConfig: IPFSConfig;
  db: Database;
}

export class Preparer {
  private config: PreparerConfig;
  private ipfs: IPFSService;
  private db: Database;

  constructor(config: PreparerConfig) {
    this.config = config;
    this.ipfs = new IPFSService(config.ipfsConfig);
    this.db = config.db;
  }

  async prepareAll(): Promise<PreparationRecord[]> {
    const imageFiles = await this.findImageFiles(this.config.inputDir);
    const records: PreparationRecord[] = [];

    this.db.logInfo('Preparer', `找到 ${imageFiles.length} 个图片文件`, { count: imageFiles.length });

    for (let i = 0; i < imageFiles.length; i++) {
      const imageFile = imageFiles[i];
      const record = await this.prepareSingle(imageFile, i + 1);
      records.push(record);
    }

    return records;
  }

  private async findImageFiles(dir: string): Promise<string[]> {
    const patterns = ['**/*.{png,jpg,jpeg,gif,webp,svg,mp4,glb,gltf}'];
    const files: string[] = [];

    for (const pattern of patterns) {
      const matches = await glob(path.join(dir, pattern), { nodir: true });
      files.push(...matches);
    }

    return [...new Set(files)].sort();
  }

  private async prepareSingle(imagePath: string, index: number): Promise<PreparationRecord> {
    const imageFileName = path.basename(imagePath);
    const baseName = path.parse(imageFileName).name;

    const record: PreparationRecord = {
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

      const imageResult: IPFSUploadResult = await this.ipfs.uploadFile(imagePath);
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
      const metadataResult: IPFSUploadResult = await this.ipfs.uploadJSON(
        record.metadata as unknown as Record<string, unknown>,
        `${baseName}.json`,
      );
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
    } catch (error: unknown) {
      const err = error as Error;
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

  private generateMetadata(baseName: string, index: number): NFTMetadata {
    const metadata: NFTMetadata = {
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
