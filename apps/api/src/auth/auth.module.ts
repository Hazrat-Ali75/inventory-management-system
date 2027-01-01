import { Module } from '@nestjs/common';
import { LoginRateLimitGuard } from '../common/guards/login-rate-limit.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, LoginRateLimitGuard],
  exports: [AuthService],
})
export class AuthModule {}
