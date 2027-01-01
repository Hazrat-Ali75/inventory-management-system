import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import {
  CategoriesService,
  type CategoryRecord,
} from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('Categories')
@ApiCookieAuth('access_token')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List all product categories (all roles)' })
  async findAll(): Promise<{ data: CategoryRecord[] }> {
    return this.categoriesService.findAll();
  }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Create a product category (Admin, Manager)' })
  async create(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<CategoryRecord> {
    return this.categoriesService.create(dto, actor, extractClientIp(req));
  }

  @Patch(':id')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Rename a product category (Admin, Manager)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<CategoryRecord> {
    return this.categoriesService.update(id, dto, actor, extractClientIp(req));
  }

  @Delete(':id')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Delete an unused product category (Admin, Manager; blocked if assigned to any product)',
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<{ success: true }> {
    return this.categoriesService.remove(id, actor, extractClientIp(req));
  }
}
