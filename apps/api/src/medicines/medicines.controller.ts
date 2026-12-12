import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { MedicinesService } from './medicines.service';

const num = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

@Controller()
export class MedicinesController {
  constructor(private readonly svc: MedicinesService) {}

  @Get('categories')
  categories() {
    return this.svc.categories();
  }

  @Get('medicines/search')
  search(
    @Query('q') q?: string, @Query('category') category?: string,
    @Query('lat') lat?: string, @Query('lng') lng?: string,
    @Query('rx') rx?: string, @Query('minPrice') minPrice?: string, @Query('maxPrice') maxPrice?: string,
    @Query('pharmacy') pharmacy?: string,
  ) {
    return this.svc.search({
      q, category, lat: num(lat), lng: num(lng),
      prescription: rx === 'required' || rx === 'not_required' ? rx : undefined,
      minPrice: num(minPrice), maxPrice: num(maxPrice),
      pharmacyId: pharmacy && /^[0-9a-f-]{36}$/i.test(pharmacy) ? pharmacy : undefined,
    });
  }

  @Get('medicines/suggest')
  suggest(@Query('q') q = '', @Query('lat') lat?: string, @Query('lng') lng?: string) {
    return this.svc.suggest(q, num(lat), num(lng));
  }

  @Get('medicines/:id')
  detail(@Param('id', new ParseUUIDPipe()) id: string, @Query('lat') lat?: string, @Query('lng') lng?: string) {
    return this.svc.detail(id, num(lat), num(lng));
  }
}
