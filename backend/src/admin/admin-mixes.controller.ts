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
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/decorators/current-user.decorator';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { UploadedFile as R2File } from '../common/upload.utils';
import { CoverImportService } from '../mixes/cover-import.service';
import { UpdateMixDto } from '../mixes/dto/update-mix.dto';
import { MixSourceService } from '../mixes/mix-source.service';
import { MixesService } from '../mixes/mixes.service';
import {
  CoverUploadInterceptor,
  saveWithCover,
} from '../mixes/save-with-cover';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { AdminMixesService } from './admin-mixes.service';
import { QueryAdminMixesDto } from './dto/admin-lists.dto';

@Controller('admin/mixes')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminMixesController {
  constructor(
    private readonly adminMixes: AdminMixesService,
    private readonly mixes: MixesService,
    private readonly mixSource: MixSourceService,
    private readonly coverImport: CoverImportService,
    private readonly storedFiles: StoredFilesService,
  ) {}

  @Get()
  list(@Query() query: QueryAdminMixesDto) {
    return this.adminMixes.list(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUserId() adminId: string) {
    return this.adminMixes.findOne(id, adminId);
  }

  // Les gardes passent avant l'intercepteur : un appel refusé ne range rien.
  @Patch(':id')
  @UseInterceptors(CoverUploadInterceptor)
  async update(
    @Param('id') id: string,
    @CurrentUserId() adminId: string,
    @Body() dto: UpdateMixDto,
    @UploadedFile() file?: R2File,
  ) {
    // Le mix d'abord, la pochette ensuite : rien à télécharger pour un 404.
    await this.mixes.assertExists(id);
    const mix = await saveWithCover(
      { coverImport: this.coverImport, storedFiles: this.storedFiles },
      dto,
      file,
      (coverUrl) => this.mixes.updateAsAdmin(id, adminId, dto, coverUrl),
    );
    return this.adminMixes.withFournees(mix);
  }

  @Post(':id/source')
  @HttpCode(HttpStatus.OK)
  refetchSource(@Param('id') id: string) {
    return this.mixSource.refetchAsAdmin(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @CurrentUserId() adminId: string) {
    return this.adminMixes.remove(id, adminId);
  }
}
