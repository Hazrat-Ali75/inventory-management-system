import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  extractClientIp,
  type AuthenticatedUser,
  type RequestWithUser,
} from '../common/auth/auth.types';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService, type SafeUser } from './users.service';

@ApiTags('Users')
@ApiCookieAuth('access_token')
@Roles('admin')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List users with search, role, and status filters (Admin only)' })
  async findAll(
    @Query() query: QueryUsersDto,
  ): Promise<PaginatedResponse<SafeUser>> {
    return this.usersService.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new user account (Admin only)' })
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SafeUser> {
    return this.usersService.create(dto, actor, extractClientIp(req));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update user name, role, active status, or password (Admin only)',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SafeUser> {
    return this.usersService.update(id, dto, actor, extractClientIp(req));
  }
}
