import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { promises as fs } from 'fs';
import { join, extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import * as sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { MediaTask } from './interfaces/media-task.interface';
import { ApiResponse } from '@media-platform/shared';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    @InjectQueue('media-processing') private mediaQueue: Queue,
  ) {}

  async uploadFile(
    file: Express.Multer.File,
    contentId?: string,
    options?: {
      addWatermark?: boolean;
      priority?: number;
    }
  ): Promise<ApiResponse<any>> {
    try {
      // Validate file size
      const maxSize = this.configService.get('MAX_FILE_SIZE') || 500 * 1024 * 1024; // 500MB
      if (file.size > maxSize) {
        throw new Error(`File size exceeds maximum allowed size of ${maxSize} bytes`);
      }

      // Validate file type
      const supportedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      const supportedVideoTypes = ['video/mp4', 'video/mov', 'video/avi'];
      const mimeType = file.mimetype;

      if (!supportedImageTypes.includes(mimeType) && !supportedVideoTypes.includes(mimeType)) {
        throw new Error('Unsupported file type');
      }

      // Generate unique filename
      const uniqueName = uuidv4();
      const extension = extname(file.originalname);
      const filename = uniqueName + extension;
      const uploadDir = this.configService.get('UPLOAD_DIR') || './uploads';
      const filePath = join(uploadDir, 'original', filename);

      // Ensure directory exists
      await fs.mkdir(join(uploadDir, 'original'), { recursive: true });

      // Save original file
      await fs.writeFile(filePath, file.buffer);

      // Create media asset record
      const mediaAsset = await this.prisma.mediaAsset.create({
        data: {
          type: mimeType.startsWith('image/') ? 'image' : 'video',
          url: `/uploads/original/${filename}`,
          size: file.size,
          mimeType,
          contentId,
          metadata: {
            originalName: file.originalname,
            filename,
            uploadedAt: new Date().toISOString(),
          },
        },
      });

      // Add processing job to queue
      const jobData: MediaTask = {
        filePath,
        options: {
          uploadDir,
          addWatermark: options?.addWatermark || false,
        },
        mediaAssetId: mediaAsset.id,
      };

      // Determine job priority
      let priority = 'normal';
      if (mimeType.startsWith('video/')) {
        priority = 'high';
      }
      if (options?.priority) {
        priority = options.priority > 5 ? 'high' : 'normal';
      }

      await this.mediaQueue.add(
        mimeType.startsWith('image/') ? 'image-processing' : 'video-processing',
        jobData,
        {
          priority: options?.priority || 1,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        }
      );

      this.logger.log(`File uploaded successfully: ${filename}`);

      return {
        success: true,
        data: {
          mediaAsset,
          jobStatus: 'processing',
        },
      };
    } catch (error) {
      this.logger.error('File upload failed:', error);
      throw error;
    }
  }

  async getMediaAsset(id: string): Promise<ApiResponse<any>> {
    try {
      const asset = await this.prisma.mediaAsset.findUnique({
        where: { id },
        include: {
          content: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      });

      if (!asset) {
        return {
          success: false,
          error: {
            code: 'MEDIA_NOT_FOUND',
            message: 'Media asset not found',
          },
        };
      }

      // Get processed files if they exist
      const uploadDir = this.configService.get('UPLOAD_DIR') || './uploads';
      const assetFilename = asset.metadata.filename;
      const processedDir = join(uploadDir, 'processed', assetFilename.replace(extname(assetFilename), ''));

      let processedFiles = [];
      try {
        const files = await fs.readdir(processedDir);
        for (const file of files) {
          const stats = await fs.stat(join(processedDir, file));
          processedFiles.push({
            name: file,
            path: `/uploads/processed/${assetFilename.replace(extname(assetFilename), '')}/${file}`,
            size: stats.size,
          });
        }
      } catch (error) {
        // Processed directory doesn't exist yet
      }

      return {
        success: true,
        data: {
          ...asset,
          processedFiles,
        },
      };
    } catch (error) {
      this.logger.error('Get media asset failed:', error);
      throw error;
    }
  }

  async deleteMediaAsset(id: string): Promise<ApiResponse<any>> {
    try {
      const asset = await this.prisma.mediaAsset.findUnique({
        where: { id },
      });

      if (!asset) {
        return {
          success: false,
          error: {
            code: 'MEDIA_NOT_FOUND',
            message: 'Media asset not found',
          },
        };
      }

      // Delete from database
      await this.prisma.mediaAsset.delete({
        where: { id },
      });

      // Delete physical files
      const uploadDir = this.configService.get('UPLOAD_DIR') || './uploads';
      const assetFilename = asset.metadata.filename;
      const originalPath = join(uploadDir, 'original', assetFilename);
      const processedDir = join(uploadDir, 'processed', assetFilename.replace(extname(assetFilename), ''));

      try {
        await fs.unlink(originalPath);
        await fs.rmdir(processedDir, { recursive: true });
      } catch (error) {
        this.logger.warn('Failed to delete physical files:', error);
      }

      return {
        success: true,
        data: { message: 'Media asset deleted successfully' },
      };
    } catch (error) {
      this.logger.error('Delete media asset failed:', error);
      throw error;
    }
  }

  async generateThumbnail(videoPath: string): Promise<string> {
    const thumbnailPath = videoPath.replace(extname(videoPath), '_thumbnail.jpg');

    return new Promise((resolve, reject) => {
      const ffmpeg = require('fluent-ffmpeg');
      ffmpeg(videoPath)
        .seekInput('00:00:01')
        .frames(1)
        .size('640x480')
        .format('jpg')
        .output(thumbnailPath)
        .on('end', () => resolve(thumbnailPath))
        .on('error', reject)
        .run();
    });
  }

  async generateImageMetadata(imagePath: string): Promise<any> {
    try {
      const metadata = await sharp(imagePath).metadata();
      return {
        width: metadata.width,
        height: metadata.height,
        format: metadata.format,
        size: metadata.size,
        hasAlpha: metadata.hasAlpha,
        channels: metadata.channels,
        density: metadata.density,
      };
    } catch (error) {
      this.logger.error('Failed to generate image metadata:', error);
      throw error;
    }
  }

  async getProcessingJobStatus(jobId: string): Promise<ApiResponse<any>> {
    try {
      const job = await this.mediaQueue.getJob(jobId);

      if (!job) {
        return {
          success: false,
          error: {
            code: 'JOB_NOT_FOUND',
            message: 'Processing job not found',
          },
        };
      }

      const state = await job.getState();
      const progress = job.progress();

      return {
        success: true,
        data: {
          id: job.id,
          name: job.name,
          state,
          progress,
          data: job.data,
          processedOn: job.processedOn,
          finishedOn: job.finishedOn,
          failedReason: job.failedReason,
        },
      };
    } catch (error) {
      this.logger.error('Get job status failed:', error);
      throw error;
    }
  }
}