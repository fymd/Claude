import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { PublishService } from './publish.service';
import { PlatformAdapterFactory } from './platforms/platform-adapter.factory';
import { PublishProcessor } from './processors/publish.processor';
import { XiaohongshuAdapter } from './platforms/adapters/xiaohongshu.adapter';
import { WechatAdapter } from './platforms/adapters/wechat.adapter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    HttpModule.register({
      timeout: 30000,
      maxRedirects: 5,
    }),
    BullModule.forRoot({
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD,
      },
    }),
    BullModule.registerQueue({
      name: 'publish-queue',
    }),
    ScheduleModule.forRoot(),
  ],
  providers: [
    PublishService,
    PlatformAdapterFactory,
    PublishProcessor,
    XiaohongshuAdapter,
    WechatAdapter,
  ],
  exports: [
    PublishService,
    PlatformAdapterFactory,
  ],
})
export class AppModule {}
