import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { canViewCost } from '../products/products.service';
import {
  QueryLowStockDto,
  QueryPurchasesReportDto,
  QuerySalesReportDto,
  QueryStockValueDto,
} from './dto/query-reports.dto';
import { ReportsService } from './reports.service';
import type { DashboardReportResponse } from './reports.types';

function sendCsvResponse(res: Response, filenamePrefix: string, csv: string) {
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filenamePrefix}-${dateStamp}.csv"`,
  );
  res.send(csv);
}

@ApiTags('Reports')
@ApiCookieAuth('access_token')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('low-stock')
  @ApiOperation({
    summary:
      'List active products at or below minimum stock level (All roles; cost omitted for Staff; supports format=csv)',
  })
  async getLowStock(
    @Query() query: QueryLowStockDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reportsService.getLowStock(actor);
    if (query.format === 'csv') {
      const csv = this.reportsService.buildLowStockCsv(
        report,
        canViewCost(actor.role),
      );
      sendCsvResponse(res, 'low-stock-report', csv);
      return;
    }
    res.json(report);
  }

  @Get('dashboard')
  @Roles('admin', 'manager')
  @ApiOperation({
    summary:
      'Get dashboard KPIs, low-stock alerts, recent movements, and 30-day summaries (Admin, Manager)',
  })
  async getDashboard(): Promise<DashboardReportResponse> {
    return this.reportsService.getDashboard();
  }

  @Get('stock-value')
  @Roles('admin', 'manager')
  @ApiOperation({
    summary:
      'Get stock valuation report (quantity × average cost) with optional CSV export (Admin, Manager)',
  })
  async getStockValue(
    @Query() query: QueryStockValueDto,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reportsService.getStockValue(query);
    if (query.format === 'csv') {
      const csv = this.reportsService.buildStockValueCsv(report);
      sendCsvResponse(res, 'stock-value-report', csv);
      return;
    }
    res.json(report);
  }

  @Get('sales')
  @Roles('admin', 'manager')
  @ApiOperation({
    summary:
      'Get sales report by date range with revenue, cost, gross profit, and optional CSV export (Admin, Manager)',
  })
  async getSalesReport(
    @Query() query: QuerySalesReportDto,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reportsService.getSalesReport(query);
    if (query.format === 'csv') {
      const csv = this.reportsService.buildSalesCsv(report);
      sendCsvResponse(res, 'sales-report', csv);
      return;
    }
    res.json(report);
  }

  @Get('purchases')
  @Roles('admin', 'manager')
  @ApiOperation({
    summary:
      'Get purchases report by date range with ordered/received totals and optional CSV export (Admin, Manager)',
  })
  async getPurchasesReport(
    @Query() query: QueryPurchasesReportDto,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reportsService.getPurchasesReport(query);
    if (query.format === 'csv') {
      const csv = this.reportsService.buildPurchasesCsv(report);
      sendCsvResponse(res, 'purchases-report', csv);
      return;
    }
    res.json(report);
  }
}
