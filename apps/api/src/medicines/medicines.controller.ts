import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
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

  /** ?items=<uuid>:<qty>,<uuid>:<qty>&lat&lng: the stores that can supply the whole basket, nearest first. */
  @Get('medicines/consolidate')
  consolidate(@Query('items') items = '', @Query('lat') lat?: string, @Query('lng') lng?: string) {
    const la = num(lat), ln = num(lng);
    if (la === undefined || ln === undefined) throw new BadRequestException('Location is required');
    const parsed = items.split(',').filter(Boolean).slice(0, 30).map((s) => s.split(':'));
    if (parsed.length === 0 || parsed.some(([id, q]) => !/^[0-9a-f-]{36}$/i.test(id ?? '') || !/^\d{1,2}$/.test(q ?? '') || Number(q) < 1)) throw new BadRequestException('Invalid items');
    return this.svc.consolidate(parsed.map(([id, q]) => ({ id, qty: Number(q) })), la, ln);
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
