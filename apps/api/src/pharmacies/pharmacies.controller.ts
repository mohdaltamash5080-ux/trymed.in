import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import { PharmaciesService } from './pharmacies.service';

@Controller('pharmacies')
export class PharmaciesController {
  constructor(private readonly svc: PharmaciesService) {}

  @Get('nearby')
  nearby(@Query('lat') lat: string, @Query('lng') lng: string) {
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
      throw new BadRequestException('lat and lng must be valid coordinates');
    }
    return this.svc.nearby(la, ln);
  }

  @Get('pincode/:pincode')
  async pincode(@Param('pincode') pincode: string) {
    if (!/^[1-9][0-9]{5}$/.test(pincode)) throw new BadRequestException('Invalid PIN code');
    const row = await this.svc.byPincode(pincode);
    if (!row || !row.is_active) return { serviceable: false, message: 'We do not deliver to this PIN code yet.' };
    if (row.lat == null) return { serviceable: false, message: 'No pharmacy is available in this PIN code right now.' };
    return { serviceable: true, pincode: row.pincode, locality: row.locality, lat: row.lat, lng: row.lng };
  }
}
