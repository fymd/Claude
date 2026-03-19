import { Processor, Process, OnQueueActive, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Job } from 'bull';
import { Logger } from '@nestjs/common';
import * as sharp from 'sharp';
import * as ffmpeg from 'fluent-ffmpeg';
import { promises as fs } from 'fs';
import { join, extname, basename } from 'path';
import { MediaTask } from '../interfaces/media-task.interface';
import { MediaService } from '../media.service';

@Processor('media-processing')
export class MediaProcessor {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(private mediaService: MediaService) {}

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.log(`Processing job ${job.id} of type ${job.name}`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job, result: any) {
    this.logger.log(`Completed job ${job.id} with result:`, result);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(`Failed job ${job.id}: ${err.message}`);
  }

  @Process('image-processing')
  async processImage(job: Job<MediaTask>) {
    const { filePath, options } = job.data;
    const outputDir = join(options.uploadDir, 'processed', basename(filePath, extname(filePath)));

    try {
      // Ensure output directory exists
      await fs.mkdir(outputDir, { recursive: true });

      // Load image
      const image = sharp(filePath);

      // Get metadata
      const metadata = await image.metadata();

      // Generate multiple sizes
      const sizes = [
        { width: 200, height: 200, suffix: 'thumbnail' },
        { width: 400, height: 400, suffix: 'small' },
        { width: 800, height: 600, suffix: 'medium' },
        { width: 1920, height: 1080, suffix: 'large' },
      ];

      const processedFiles = [];

      for (const size of sizes) {
        const outputPath = join(outputDir, `${size.suffix}.jpg`);

        // Process image
        await image
          .clone()
          .resize(size.width, size.height, {
            fit: 'inside',
            withoutEnlargement: true
          })
          .jpeg({ quality: 80 })
          .toFile(outputPath);

        // Add watermark if requested
        if (options.addWatermark) {
          await this.addImageWatermark(outputPath, outputPath);
        }

        processedFiles.push({
          size: size.suffix,
          path: outputPath,
          width: size.width,
          height: size.height,
        });
      }

      // Generate original optimized version
      const optimizedPath = join(outputDir, `original.jpg`);
      await image
        .jpeg({ quality: 85, progressive: true })
        .toFile(optimizedPath);

      processedFiles.push({
        size: 'original',
        path: optimizedPath,
        width: metadata.width,
        height: metadata.height,
      });

      return {
        success: true,
        files: processedFiles,
        metadata,
      };
    } catch (error) {
      this.logger.error('Image processing failed:', error);
      throw error;
    }
  }

  @Process('video-processing')
  async processVideo(job: Job<MediaTask>) {
    const { filePath, options } = job.data;
    const outputDir = join(options.uploadDir, 'processed', basename(filePath, extname(filePath)));

    try {
      // Ensure output directory exists
      await fs.mkdir(outputDir, { recursive: true });

      const processedFiles = [];

      // Get video information
      const videoInfo = await this.getVideoInfo(filePath);

      // Generate thumbnail
      const thumbnailPath = join(outputDir, 'thumbnail.jpg');
      await this.generateVideoThumbnail(filePath, thumbnailPath);
      processedFiles.push({
        type: 'thumbnail',
        path: thumbnailPath,
        format: 'jpg',
      });

      // Process different qualities
      const qualities = [
        { name: 'low', videoBitrate: '500k', audioBitrate: '64k' },
        { name: 'medium', videoBitrate: '1000k', audioBitrate: '128k' },
        { name: 'high', videoBitrate: '2000k', audioBitrate: '192k' },
      ];

      for (const quality of qualities) {
        const outputPath = join(outputDir, `${quality.name}.mp4`);

        await this.transcodeVideo(filePath, outputPath, quality);

        processedFiles.push({
          type: 'video',
          quality: quality.name,
          path: outputPath,
          format: 'mp4',
          videoBitrate: quality.videoBitrate,
          audioBitrate: quality.audioBitrate,
        });
      }

      // Extract audio
      const audioPath = join(outputDir, 'audio.mp3');
      await this.extractAudio(filePath, audioPath);
      processedFiles.push({
        type: 'audio',
        path: audioPath,
        format: 'mp3',
      });

      // Add watermark if requested
      if (options.addWatermark) {
        for (const file of processedFiles.filter(f => f.type === 'video')) {
          const watermarkedPath = file.path.replace('.mp4', '_watermarked.mp4');
          await this.addVideoWatermark(file.path, watermarkedPath);
          processedFiles.push({
            ...file,
            path: watermarkedPath,
            watermarked: true,
          });
        }
      }

      return {
        success: true,
        files: processedFiles,
        metadata: videoInfo,
      };
    } catch (error) {
      this.logger.error('Video processing failed:', error);
      throw error;
    }
  }

  private async addImageWatermark(inputPath: string, outputPath: string): Promise<void> {
    // Load watermark image (should be uploaded separately)
    const watermarkPath = './assets/watermark.png';

    try {
      const image = sharp(inputPath);
      const watermark = sharp(watermarkPath).resize(100, 100);

      const { width } = await image.metadata();

      await image
        .composite([{
          input: await watermark.png().toBuffer(),
          gravity: 'southeast',
        }])
        .toFile(outputPath);
    } catch (error) {
      this.logger.warn('Watermark not found, skipping watermark addition');
      await image.toFile(outputPath);
    }
  }

  private async addVideoWatermark(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const watermarkPath = './assets/watermark.png';

      ffmpeg(inputPath)
        .input(watermarkPath)
        .complexFilter([
          '[1:v]scale=100:100[wm]',
          '[0:v][wm]overlay=10:10:format=auto,format=yuv420p[v]',
          '[0:a]acodec=libmp3lame,ab=192k[a]',
        ])
        .outputOptions(['-map', '[v]', '-map', '[a]'])
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });
  }

  private async generateVideoThumbnail(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .seekInput('00:00:01')
        .frames(1)
        .size('640x480')
        .format('jpg')
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });
  }

  private async transcodeVideo(
    inputPath: string,
    outputPath: string,
    quality: { videoBitrate: string; audioBitrate: string }
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .videoCodec('libx264')
        .audioCodec('aac')
        .videoBitrate(quality.videoBitrate)
        .audioBitrate(quality.audioBitrate)
        .size('?x1080')
        .format('mp4')
        .outputOptions([
          '-preset', 'medium',
          '-movflags', '+faststart',
          '-crf', '23',
        ])
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });
  }

  private async extractAudio(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .noVideo()
        .audioCodec('mp3')
        .audioBitrate('192k')
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });
  }

  private async getVideoInfo(filePath: string): Promise<any> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) reject(err);
        else resolve(metadata);
      });
    });
  }
}