import { Module } from '@nestjs/common';
import { GroupService } from './group.service';
import { GroupController } from './group.controller';
import { MessageModule } from './message.module';
import { FileModule } from './file.module';

@Module({
  imports: [MessageModule, FileModule],
  controllers: [GroupController],
  providers: [GroupService],
  exports: [GroupService],
})
export class GroupModule {}
