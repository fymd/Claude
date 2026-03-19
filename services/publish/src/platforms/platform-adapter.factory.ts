import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { PlatformType } from '@media-platform/shared';
import { PlatformAdapter } from './interfaces/platform-adapter.interface';
import { XiaohongshuAdapter } from './adapters/xiaohongshu.adapter';
import { WechatAdapter } from './adapters/wechat.adapter';
import { DouyinAdapter } from './adapters/douyin.adapter';
import { ToutiaoAdapter } from './adapters/toutiao.adapter';

@Injectable()
export class PlatformAdapterFactory {
  private readonly logger = new Logger(PlatformAdapterFactory.name);
  private adapters = new Map<PlatformType, PlatformAdapter>();

  constructor(private httpService: HttpService) {
    this.initializeAdapters();
  }

  private initializeAdapters() {
    try {
      this.adapters.set(PlatformType.XIAOHONGSHU, new XiaohongshuAdapter(this.httpService));
      this.adapters.set(PlatformType.WECHAT, new WechatAdapter(this.httpService));
      this.adapters.set(PlatformType.DOUYIN, new DouyinAdapter(this.httpService));
      this.adapters.set(PlatformType.TOUTIAO, new ToutiaoAdapter(this.httpService));
      this.logger.log('Platform adapters initialized successfully');
    } catch (error) {
      this.logger.error('Failed to initialize platform adapters:', error);
    }
  }

  getAdapter(platformType: PlatformType): PlatformAdapter {
    const adapter = this.adapters.get(platformType);
    if (!adapter) {
      throw new Error(`Platform ${platformType} is not supported`);
    }
    return adapter;
  }

  registerAdapter(platformType: PlatformType, adapter: PlatformAdapter): void {
    this.adapters.set(platformType, adapter);
    this.logger.log(`Registered adapter for platform: ${platformType}`);
  }

  getSupportedPlatforms(): PlatformType[] {
    return Array.from(this.adapters.keys());
  }
}