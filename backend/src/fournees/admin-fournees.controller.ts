import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateFourneeDto, UpdateFourneeDto } from './dto/save-fournee.dto';
import { FourneesService } from './fournees.service';

@Controller('admin/fournees')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminFourneesController {
  constructor(private readonly fournees: FourneesService) {}

  @Get()
  list() {
    return this.fournees.list();
  }

  @Post()
  create(@Body() dto: CreateFourneeDto) {
    return this.fournees.create(dto);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.fournees.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateFourneeDto) {
    return this.fournees.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.fournees.remove(id);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  publish(@Param('id') id: string) {
    return this.fournees.publish(id);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Param('id') id: string) {
    return this.fournees.pause(id);
  }
}
