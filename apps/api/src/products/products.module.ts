import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { UploadsController } from './uploads.controller';

@Module({
  controllers: [ProductsController, UploadsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
